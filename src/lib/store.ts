import { useEffect, useState, useSyncExternalStore } from 'react'
import { brand } from '../brand.ts'
import { apply, emptyState, RuleError } from './engine.ts'
import { report } from './report.ts'
import { supabase } from './supabase.ts'
import type { Action, Bill, PayMethod, Role, State } from './types.ts'

export interface Me {
  role: 'guest' | 'waiter' | 'kitchen' | 'owner'
  name: string
}
export interface View extends State {
  me: Me
  /** loading: nothing yet. offline: showing the last known state. */
  status: 'loading' | 'live' | 'offline'
  /** Goes up when money changed: a bill, a correction or a catering payment. */
  moneyRev: number
}
export interface Report {
  /** Money that came in, catering advances included. */
  collected: number
  /** Total of the bills closed. */
  billed: number
  bills: number
  methods: Partial<Record<PayMethod, number>>
  top: { name: string; qty: number }[]
  waiters: { name: string; orders: number; amount: number }[]
  week: { day: number; count: number; amount: number }[]
}

const TOKEN = `${brand.id}:staff`
const guest: Me = { role: 'guest', name: '' }
const CACHE = `${brand.id}:view2`
/** What the server last said. */
let base: View = { ...emptyState(), menu: [], me: guest, status: 'loading', moneyRev: 0 }
/** Quick changes already shown on screen that the server has not confirmed yet. */
let pending: { as: Role; action: Action }[] = []
let rev: number | null = null
let menuRev: number | null = null

// Open with the last known screen. The server corrects it a moment later.
try {
  const saved = JSON.parse(localStorage.getItem(CACHE)!)
  base = { ...base, ...saved.view, status: 'live' }
  menuRev = saved.menuRev
} catch {
  localStorage.removeItem(CACHE)
}
let view = base
let table: number | null = null
/** Goes up when the person or table changes, so a reply meant for the old one is dropped. */
let asking = 0
const listeners = new Set<() => void>()

function update(next: Partial<View>) {
  base = { ...base, ...next }
  show()
}

function show() {
  view = pending.reduce((v, p) => {
    try {
      return { ...v, ...apply(v, p.as, p.action, Date.now()) }
    } catch {
      return v // The server has it already, or will refuse it.
    }
  }, base)
  listeners.forEach((l) => l())
}

function remember() {
  // A guest's phone keeps only the menu. Orders there belong to one table and one visit.
  const v = base.me.role === 'guest' ? { ...base, orders: [], calls: [], bookings: [], sessions: {} } : base
  try {
    localStorage.setItem(CACHE, JSON.stringify({ menuRev, view: v }))
  } catch {
    // Storage is full or blocked. The app only opens slower.
  }
}

async function rpc(name: string, args: object = {}) {
  const { data, error } = await supabase.rpc(name, args).abortSignal(AbortSignal.timeout(12_000))
  if (error) throw error
  return data
}

/* Reading. One request at a time; a call during a request runs once more after it. */
let running: Promise<void> | undefined
let again = false

export function refresh(): Promise<void> {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    do {
      again = false
      const mine = asking
      try {
        const v = await rpc('hotel_view', { p_token: localStorage.getItem(TOKEN), p_rev: rev, p_menu_rev: menuRev, p_table: table })
        if (mine !== asking) {
          again = true
          continue
        }
        // A login that ended elsewhere changes who we are but not the revision, so read everything again.
        if (v.same && (v.me.role !== base.me.role || v.me.name !== base.me.name)) {
          rev = null
          again = true
          continue
        }
        if (v.same) {
          if (base.status !== 'live') update({ status: 'live' })
          continue
        }
        const { rev: r, menuRev: m, menu, ...rest } = v
        rev = r
        menuRev = m
        const { plan, planRequest, daily, undoPrices, staff, nextBill, bookings } = { ...emptyState(), ...rest }
        update({ ...rest, plan, planRequest, daily, undoPrices, staff, nextBill, bookings, menu: menu ?? base.menu, status: 'live' })
        remember()
      } catch (e) {
        report(e)
        update({ status: base.status === 'loading' ? 'loading' : 'offline' })
      }
    } while (again)
    running = undefined
  })()
  return running
}

/** Read everything again as someone else, dropping what the last person could see. */
function changePerson() {
  asking++
  pending = []
  localStorage.removeItem(CACHE)
  rev = null
  update({ orders: [], calls: [], bookings: [], staff: [], me: guest, status: 'loading' })
  return refresh()
}

/** Which table a guest's phone is at. */
export function watchTable(t: number | null) {
  if (t === table) return
  table = t
  asking++
  rev = null
  void refresh()
}

/** Call once at start. */
export function connect() {
  void refresh()
  let queued = false
  const soon = () => {
    if (queued) return
    queued = true
    setTimeout(() => {
      queued = false
      void refresh()
    }, 30)
  }
  supabase
    .channel('hotel')
    .on('broadcast', { event: 'change' }, soon)
    // Also after a reconnect, for anything missed in between.
    .subscribe((status) => status === 'SUBSCRIBED' && soon())
  setInterval(() => document.visibilityState === 'visible' && soon(), 20_000)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && soon())
  addEventListener('online', soon)
  addEventListener('offline', () => update({ status: base.status === 'loading' ? 'loading' : 'offline' }))
}

/* Writing */
async function call(body: object) {
  // The function must run next to the database, or each of its steps crosses the world.
  const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/hotel?forceFunctionRegion=eu-west-2`
  const { data } = await supabase.auth.getSession()
  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      // Without extra headers the browser skips its permission check, which saves a round trip.
      headers: { 'Content-Type': 'text/plain', ...(data.session && { Authorization: `Bearer ${data.session.access_token}` }) },
      body: JSON.stringify({ token: localStorage.getItem(TOKEN), ...body }),
      signal: AbortSignal.timeout(15_000),
    })
  } catch {
    throw new RuleError('No connection. Check the internet and try again.')
  }
  const reply = await res.json().catch(() => null)
  if (!res.ok) throw new RuleError(reply?.error ?? 'That did not go through. Please try again.')
  return reply
}

/** Shown at once and sent behind. Orders and payments are not here: those wait until they are saved. */
export const isQuick = (a: Action) => a.type === 'advance' || a.type === 'resolveCall' || a.type === 'cancel' || a.type === 'soldOut'

let queue: Promise<unknown> = Promise.resolve()

export async function send(as: Role, action: Action) {
  if (!isQuick(action)) {
    try {
      await call({ as, action })
    } finally {
      await refresh()
    }
    return
  }
  apply(view, as, action, Date.now()) // Throws here if the rules do not allow it.
  const entry = { as, action }
  pending = [...pending, entry]
  show()
  // One at a time, so "preparing" always reaches the server before "ready".
  const sent = queue.then(() => call({ as, action }))
  queue = sent.catch(() => {})
  try {
    await sent
  } finally {
    await refresh()
    pending = pending.filter((p) => p !== entry)
    show()
  }
}

/* Login */
export async function loginStaff(name: string, pin: string) {
  const { token } = await call({ login: { name, pin } })
  localStorage.setItem(TOKEN, token)
  await changePerson()
}
export async function loginOwner(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw new RuleError(error.status === 400 ? 'Wrong email or password.' : 'Could not log in. Try again in a minute.')
  await changePerson()
  if (view.me.role !== 'owner') {
    await logout()
    throw new RuleError('This account is not the owner of the hotel.')
  }
}
export async function logout() {
  await forgetPhone()
  const token = localStorage.getItem(TOKEN)
  localStorage.removeItem(TOKEN)
  if (token) await rpc('hotel_staff_logout', { p_token: token }).catch(() => {})
  await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
  await changePerson()
}
export async function changePassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw new RuleError(error.message)
}

/* Notifications while the phone is locked */
const phoneBody = (sub: PushSubscription) => {
  const { endpoint, keys } = sub.toJSON()
  return { endpoint, p256dh: keys?.p256dh, auth: keys?.auth }
}
/** Registers this phone for the person logged in. With test, a notification comes about 8 seconds later. */
export async function savePhone(test = false) {
  const worker = await navigator.serviceWorker.ready
  let sub = await worker.pushManager.getSubscription()
  if (!sub) {
    const { key } = await call({ pushKey: true })
    sub = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  }
  await call({ phone: phoneBody(sub), test })
}
async function forgetPhone() {
  const worker = await navigator.serviceWorker?.getRegistration()
  const gone = (await worker?.pushManager?.getSubscription())?.unsubscribe().catch(() => {})
  // Without internet this can hang. Logging out must not.
  await Promise.race([gone, new Promise((done) => setTimeout(done, 1500))])
}

/* Owner reports */
export const getBills = (before: number | null, limit = 30): Promise<Bill[]> => rpc('hotel_bills', { p_before: before, p_limit: limit })

export async function getAllBills() {
  const all: Bill[] = []
  for (;;) {
    const page = await getBills(all.at(-1)?.no ?? null, 500)
    all.push(...page)
    if (page.length < 500) return all
  }
}

/** Sales numbers, read again whenever money changed. Null days means all time. */
export function useReport(days: number | null) {
  const { moneyRev, demo } = useHotel()
  const [report, setReport] = useState<Report>()
  useEffect(() => {
    let current = true
    rpc('hotel_report', { p_days: days }).then((r) => current && setReport(r), () => {})
    return () => void (current = false)
  }, [days, moneyRev, demo])
  return report
}

export const useHotel = () => useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), () => view)
