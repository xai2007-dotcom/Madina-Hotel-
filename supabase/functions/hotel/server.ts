import { brand } from '../../../src/brand.ts'
import { apply, isCounter, placeName, RuleError } from '../../../src/lib/engine.ts'
import type { Action, Role, State } from '../../../src/lib/types.ts'
import { isPushService, newKeys, push, type Keys, type Phone } from './push.ts'

export interface Env {
  url: string
  /** Secret key. Only ever used here, on the server. */
  secret: string
  /** Keeps the server alive for work that finishes after the answer. */
  later(work: Promise<unknown>): void
}
type Me = { role: Role; name: string }

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json',
}
const reply = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers })
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')

async function hashPin(staffId: string, pin: string) {
  const text = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', text.encode(pin), 'PBKDF2', false, ['deriveBits'])
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: text.encode(staffId), iterations: 100_000 }, key, 256))
}

/** Handles staff login and every change. The rules themselves are in src/lib/engine.ts, shared with the app. */
export async function handle(req: Request, env: Env): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { headers })
  if (req.method !== 'POST') return reply({ error: 'Not found.' }, 404)
  const rpc = async (name: string, args: object) => {
    // New secret keys go in apikey alone; the older kind is a JWT and is also needed as the bearer token.
    const auth: Record<string, string> = env.secret.startsWith('sb_') ? {} : { Authorization: `Bearer ${env.secret}` }
    const res = await fetch(`${env.url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: env.secret, 'Content-Type': 'application/json', ...auth },
      body: JSON.stringify(args),
    })
    if (!res.ok) throw Error(`${name} ${res.status} ${await res.text()}`)
    return res.status === 204 ? null : res.json()
  }
  const keys = async (): Promise<Keys> => (await rpc('hotel_push_keys', {})) ?? (await rpc('hotel_push_keys', { p_new: await newKeys() }))
  const notify = async (phones: Phone[], message: { title: string; body: string; tag: string }) => {
    if (!phones.length) return
    const pair = await keys()
    await Promise.all(
      phones.map(async (phone) => {
        const status = await push(JSON.stringify(message), phone, pair, env.url)
        if (status === 404 || status === 410) await rpc('hotel_push_drop', { p_endpoint: phone.endpoint })
      }).map((sent) => sent.catch(console.error)),
    )
  }
  try {
    const text = await req.text()
    if (text.length > 20_000) return reply({ error: 'Too much data.' }, 413)
    const body = JSON.parse(text)

    if (body.login) {
      const { name, pin } = body.login
      if (typeof name !== 'string' || typeof pin !== 'string') return reply({ error: 'Wrong name or PIN.' }, 400)
      const found = await rpc('hotel_staff_try', { p_name: name })
      if (found.locked) return reply({ error: 'Too many wrong tries. Wait 5 minutes.' }, 429)
      if (!found.id || (await hashPin(found.id, pin)) !== found.pin) return reply({ error: 'Wrong name or PIN.' }, 401)
      const token = hex(crypto.getRandomValues(new Uint8Array(32)))
      await rpc('hotel_staff_session', { p_staff: found.id, p_token: token })
      return reply({ token })
    }

    if (body.pushKey) return reply({ key: (await keys()).public })

    const action = body.action as Action
    if (!body.phone && (!action || typeof action.type !== 'string')) return reply({ error: 'Unknown request.' }, 400)
    if (action && 'id' in action && !/^[\w-]{1,64}$/.test(String(action.id))) return reply({ error: 'Unknown request.' }, 400)
    if (action?.type === 'place' && (typeof action.note !== 'string' || !action.cart || typeof action.cart !== 'object'))
      return reply({ error: 'Unknown request.' }, 400)

    let user: string | null = null
    const bearer = req.headers.get('authorization')
    if (bearer?.startsWith('Bearer ey')) {
      const res = await fetch(`${env.url}/auth/v1/user`, { headers: { apikey: env.secret, Authorization: bearer } })
      if (res.ok) user = (await res.json()).id
    }

    if (body.phone) {
      const { endpoint, p256dh, auth } = body.phone
      if (![endpoint, p256dh, auth].every((x) => typeof x === 'string') || !isPushService(endpoint)) return reply({ error: 'This browser cannot get notifications.' }, 400)
      const saved = await rpc('hotel_push_save', {
        p_user: user, p_token: typeof body.token === 'string' ? body.token : null, p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth,
      })
      if (!saved) return reply({ error: 'Please log in again.' }, 401)
      if (body.test)
        env.later(
          new Promise((done) => setTimeout(done, 8000)).then(() =>
            notify([{ endpoint, p256dh, auth }], { title: 'Test bell', body: 'Notifications work on this phone.', tag: 'test' }),
          ),
        )
      return reply({ ok: true })
    }

    if (action.type === 'place' && action.online && !brand.onlineOrders) return reply({ error: 'Unknown request.' }, 400)

    for (let tries = 0; tries < 8; tries++) {
      const { me, rev, state } = (await rpc('hotel_load', {
        p_user: user,
        p_token: typeof body.token === 'string' ? body.token : null,
        // The order or bill this makes, to notice a retry, and the bill it changes.
        p_order: 'id' in action ? action.id : null,
        ...(action.type === 'billFix' && { p_bill: String(action.old) }),
      })) as { me: Me; rev: number; state: State }
      const as = body.as as Role
      // The owner may use every section. Everyone else only their own, and anyone may order as a guest.
      if (as !== 'guest' && as !== me.role && me.role !== 'owner') return reply({ error: 'Please log in again.' }, 401)
      if (action.type === 'place') action.by = as === 'waiter' ? me.name : undefined
      const checked = action.type === 'staffSave' ? { ...action, staff: await withPin(state, action.staff) } : action
      const next = apply(state, as, checked, Date.now())
      if (next === state || (await rpc('hotel_commit', { p_rev: rev, p: changes(state, next, action.type) }))) {
        const order = next !== state && 'id' in action && next.orders.find((o) => o.id === action.id)
        const placed = action.type === 'place'
        if (order && (placed || (action.type === 'advance' && order.status === 2)))
          env.later(
            // A new order goes to every kitchen phone, a finished one back to whoever took it, at the counter the owner.
            rpc('hotel_push_phones', placed ? { p_by: null, p_role: 'kitchen' } : { p_by: isCounter(order) ? 'Owner' : (order.by ?? null) })
              .then((phones) =>
                notify(phones, {
                  title: placed ? `New order: ${placeName(order)}` : `${placeName(order)} is ready`,
                  body: order.lines.map((l) => `${l.qty} × ${l.name}`).join(', ').slice(0, 300),
                  tag: `${placed ? 'new' : 'ready'}-${order.id}`,
                }),
              )
              .catch(console.error),
          )
        return reply({ ok: true })
      }
      // Someone else saved first. Wait a moment, then check the rules again on the new state.
      await new Promise((done) => setTimeout(done, 20 + Math.random() * 60 * (tries + 1)))
    }
    return reply({ error: 'Very busy right now. Please try again.' }, 503)
  } catch (e) {
    if (e instanceof RuleError) return reply({ error: e.message }, 409)
    console.error(e)
    return reply({ error: 'That did not go through. Please try again.' }, 500)
  }
}

async function withPin(state: State, staff: State['staff'][number]) {
  const id = String(staff.id)
  if (!/^[\w-]{1,64}$/.test(id)) throw new RuleError('Unknown request.')
  if (staff.pin && !/^\d{4,6}$/.test(staff.pin)) throw new RuleError('Use a PIN of 4 to 6 digits.')
  const pin = staff.pin ? await hashPin(id, staff.pin) : (state.staff.find((x) => x.id === id)?.pin ?? '')
  return { id, name: String(staff.name), role: staff.role, active: staff.active === true, pin }
}

/** Only what differs, so saving stays small however long the history gets. */
export function changes(a: State, b: State, type: Action['type']) {
  const wipe = type === 'reset' || type === 'sample'
  const diff = <T extends { id: string | number }>(from: T[], to: T[]) => {
    const old = new Map(from.map((x) => [x.id, JSON.stringify(x)]))
    const kept = new Set(to.map((x) => x.id))
    return { set: to.filter((x) => old.get(x.id) !== JSON.stringify(x)), gone: from.filter((x) => !kept.has(x.id)).map((x) => x.id) }
  }
  const dishes = diff(a.menu, b.menu)
  const staff = diff(a.staff, b.staff)
  const orders = diff(wipe ? [] : a.orders, b.orders)
  const calls = diff(wipe ? [] : a.calls, b.calls)
  const known = new Set(wipe ? [] : a.bills.map((x) => x.id))
  const bills = b.bills.filter((x) => !known.has(x.id))
  const cancelled = b.bills.filter((x) => x.cancelled && a.bills.some((old) => old.id === x.id && !old.cancelled))
  const settled = bills.flatMap((x) => x.orders.map((o) => ({ ...o, billId: x.id })))
  const paid = new Set<string | number>(settled.map((o) => o.id))
  return {
    wipe,
    menuChanged: dishes.set.length + dishes.gone.length > 0,
    hotel: {
      nextOrder: b.nextOrder, nextBill: b.nextBill, nextDish: b.nextDish, sessions: b.sessions, settings: b.settings,
      planRequest: b.planRequest ?? null, daily: b.daily, undoPrices: b.undoPrices ?? null, demo: b.demo,
    },
    dishes: dishes.set, dishesGone: dishes.gone,
    bills: bills.map(({ orders: _, ...x }) => x),
    billsCancelled: cancelled.map(({ id, cancelled }) => ({ id, cancelled })),
    bookings: diff(wipe ? [] : a.bookings, b.bookings).set,
    orders: [...orders.set, ...settled], ordersGone: orders.gone.filter((id) => !paid.has(id)),
    calls: calls.set, callsGone: calls.gone,
    staff: staff.set, staffGone: staff.gone,
  }
}
