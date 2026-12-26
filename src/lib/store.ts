import { useEffect, useState, useSyncExternalStore } from 'react'
import { emptyState, RuleError } from './engine.ts'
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
}
export interface Report {
  collected: number
  bills: number
  methods: Partial<Record<PayMethod, number>>
  top: { name: string; qty: number }[]
  waiters: { name: string; orders: number; amount: number }[]
  week: { day: number; count: number; amount: number }[]
}

const TOKEN = 'madina-hotel:staff'
const guest: Me = { role: 'guest', name: '' }
let view: View = { ...emptyState(), menu: [], me: guest, status: 'loading' }
let rev: number | null = null
let menuRev: number | null = null
let table: number | null = null
/** Goes up when the person or table changes, so a reply meant for the old one is dropped. */
let asking = 0
const listeners = new Set<() => void>()

function update(next: Partial<View>) {
  view = { ...view, ...next }
  listeners.forEach((l) => l())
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
        if (v.same && (v.me.role !== view.me.role || v.me.name !== view.me.name)) {
          rev = null
          again = true
          continue
        }
        if (v.same) {
          if (view.status !== 'live') update({ status: 'live' })
          continue
        }
        const { rev: r, menuRev: m, menu, ...rest } = v
        rev = r
        menuRev = m
        const { plan, planRequest, daily, undoPrices, staff, nextBill } = { ...emptyState(), ...rest }
        update({ ...rest, plan, planRequest, daily, undoPrices, staff, nextBill, menu: menu ?? view.menu, status: 'live' })
      } catch {
        update({ status: view.status === 'loading' ? 'loading' : 'offline' })
      }
    } while (again)
    running = undefined
  })()
  return running
}

/** Read everything again as someone else, dropping what the last person could see. */
function changePerson() {
  asking++
  rev = null
  update({ orders: [], calls: [], staff: [], me: guest, status: 'loading' })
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
    }, 150)
  }
  supabase
    .channel('hotel')
    .on('broadcast', { event: 'change' }, soon)
    // Also after a reconnect, for anything missed in between.
    .subscribe((status) => status === 'SUBSCRIBED' && soon())
  setInterval(() => document.visibilityState === 'visible' && soon(), 20_000)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && soon())
  addEventListener('online', soon)
  addEventListener('offline', () => update({ status: view.status === 'loading' ? 'loading' : 'offline' }))
}

/* Writing */
async function call(body: object) {
  const { data, error } = await supabase.functions.invoke('hotel', { body: { token: localStorage.getItem(TOKEN), ...body } })
  if (!error) return data
  const reply = 'context' in error && error.context instanceof Response ? await error.context.json().catch(() => null) : null
  throw new RuleError(reply?.error ?? 'No connection. Check the internet and try again.')
}

export async function send(as: Role, action: Action) {
  try {
    await call({ as, action })
  } finally {
    await refresh()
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

/** Sales numbers, read again whenever a bill is closed. Null days means all time. */
export function useReport(days: number | null) {
  const { nextBill, demo } = useHotel()
  const [report, setReport] = useState<Report>()
  useEffect(() => {
    let current = true
    rpc('hotel_report', { p_days: days }).then((r) => current && setReport(r), () => {})
    return () => void (current = false)
  }, [days, nextBill, demo])
  return report
}

export const useHotel = () => useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), () => view)
