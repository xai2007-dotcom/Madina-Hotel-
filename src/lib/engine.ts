import { seedMenu } from './menu'
import { sampleState } from './sample'
import type { Action, Cart, Dish, Line, Order, Role, State, Status } from './types'

export const TABLES = 12
export const MAX_OPEN_ORDERS = 15
export const MAX_NOTE = 160
export const STATUS = ['Received', 'Preparing', 'Ready', 'Served'] as const

/** A rule was broken. The message is written for the person using the screen. */
export class RuleError extends Error {}

const ALLOWED: Record<Role, Action['type'][]> = {
  guest: ['place', 'call'],
  waiter: ['place', 'resolveCall', 'advance', 'cancel'],
  kitchen: ['advance', 'resolveCall'],
  owner: ['resolveCall', 'cancel', 'settle', 'soldOut', 'price', 'reset', 'sample'],
}

export const emptyState = (): State => ({
  menu: seedMenu(),
  orders: [],
  calls: [],
  bills: [],
  nextOrder: 101,
  nextBill: 1,
  sessions: {},
})

export const linesTotal = (lines: Line[]) => lines.reduce((n, l) => n + l.price * l.qty, 0)
export const ordersTotal = (orders: Order[]) => orders.reduce((n, o) => n + linesTotal(o.lines), 0)
export const lineCount = (lines: Line[]) => lines.reduce((n, l) => n + l.qty, 0)
export const cartLines = (menu: Dish[], cart: Cart): Line[] =>
  menu.filter((d) => cart[d.id]).map((d) => ({ dishId: d.id, name: d.name, price: d.price, qty: cart[d.id] }))
export const isTable = (t: number) => Number.isInteger(t) && t >= 1 && t <= TABLES
export const sessionOf = (s: State, table: number) => s.sessions[table] ?? 0

/** Merge the same dish at the same price across orders, for one clean bill. */
export function mergeLines(orders: Order[]): Line[] {
  const out = new Map<string, Line>()
  for (const l of orders.flatMap((o) => o.lines)) {
    const key = `${l.dishId}@${l.price}`
    const seen = out.get(key)
    out.set(key, seen ? { ...seen, qty: seen.qty + l.qty } : l)
  }
  return [...out.values()]
}

const fail = (message: string): never => {
  throw new RuleError(message)
}

/** The only place state changes. Pure: returns a new state or throws RuleError. */
export function apply(s: State, role: Role, a: Action, now: number): State {
  if (!ALLOWED[role].includes(a.type)) fail('This screen cannot do that.')
  const order = (id: string) => s.orders.find((o) => o.id === id) ?? fail('That order is no longer open.')

  switch (a.type) {
    case 'place': {
      if (!isTable(a.table)) fail('Unknown table. Scan the table QR again.')
      // A retry of an order that already went through is a success, not a second order.
      if (s.orders.some((o) => o.id === a.id) || s.bills.some((b) => b.orders.some((o) => o.id === a.id))) return s
      if (a.session !== sessionOf(s, a.table)) fail('This table’s bill was closed. Start a new order.')
      if (a.note.length > MAX_NOTE) fail(`Keep the note under ${MAX_NOTE} characters.`)
      const picked = Object.entries(a.cart)
      if (!picked.length) fail('Your cart is empty.')
      for (const [id, qty] of picked) {
        const dish = s.menu.find((d) => d.id === Number(id)) ?? fail('A dish is no longer on the menu.')
        if (dish.soldOut) fail(`${dish.name} just sold out. Remove it and try again.`)
        if (!Number.isInteger(qty) || qty < 1 || qty > 99) fail('Choose a quantity from 1 to 99.')
      }
      const lines = cartLines(s.menu, a.cart)
      if (linesTotal(lines) !== a.total) fail('A price just changed. Check the new total and send again.')
      if (s.orders.filter((o) => o.table === a.table).length >= MAX_OPEN_ORDERS)
        fail('This table has too many open orders. Please ask the counter.')
      const placed: Order = {
        id: a.id,
        no: s.nextOrder,
        table: a.table,
        lines,
        note: a.note.trim(),
        source: role === 'waiter' ? 'Waiter' : 'Customer',
        status: 0,
        placedAt: now,
      }
      return { ...s, orders: [...s.orders, placed], nextOrder: s.nextOrder + 1 }
    }
    case 'call': {
      if (!isTable(a.table)) fail('Unknown table. Scan the table QR again.')
      if (s.calls.some((c) => c.table === a.table && c.kind === a.kind)) return s
      return { ...s, calls: [...s.calls, { id: a.id, table: a.table, kind: a.kind, at: now }] }
    }
    case 'resolveCall':
      return { ...s, calls: s.calls.filter((c) => c.id !== a.id) }
    case 'advance': {
      const o = order(a.id)
      if (o.status !== a.from || o.status === 3) fail('Someone already updated this order.')
      if (role === 'waiter' && o.status !== 2) fail('The kitchen has not marked this ready yet.')
      const status = (o.status + 1) as Status
      return { ...s, orders: s.orders.map((x) => (x.id === a.id ? { ...x, status } : x)) }
    }
    case 'cancel': {
      if (order(a.id).status !== 0) fail('The kitchen has started this order, so it cannot be cancelled.')
      return { ...s, orders: s.orders.filter((o) => o.id !== a.id) }
    }
    case 'settle': {
      const group = s.orders.filter((o) => o.table === a.table)
      if (!group.length) fail('This table has no open bill.')
      if (group.some((o) => o.status !== 3)) fail('Some orders are not served yet.')
      if (group.map((o) => o.id).join() !== a.orderIds.join()) fail('The bill changed. Check the new total first.')
      const bill = {
        id: a.id,
        no: s.nextBill,
        table: a.table,
        orders: group,
        amount: ordersTotal(group),
        method: a.method,
        paidAt: now,
      }
      return {
        ...s,
        bills: [...s.bills, bill],
        nextBill: s.nextBill + 1,
        orders: s.orders.filter((o) => o.table !== a.table),
        calls: s.calls.filter((c) => c.table !== a.table),
        sessions: { ...s.sessions, [a.table]: sessionOf(s, a.table) + 1 },
      }
    }
    case 'soldOut':
      return { ...s, menu: s.menu.map((d) => (d.id === a.dishId ? { ...d, soldOut: a.value } : d)) }
    case 'price':
      if (!Number.isInteger(a.value) || a.value < 1 || a.value > 9999) fail('Enter a price from ₹1 to ₹9,999.')
      return { ...s, menu: s.menu.map((d) => (d.id === a.dishId ? { ...d, price: a.value } : d)) }
    case 'reset':
    case 'sample': {
      const next = a.type === 'reset' ? emptyState() : sampleState(emptyState(), now)
      // Carry sessions forward so carts left open in other tabs are refused.
      const sessions = Object.fromEntries(Array.from({ length: TABLES }, (_, i) => [i + 1, sessionOf(s, i + 1) + 1]))
      return { ...next, sessions }
    }
  }
}
