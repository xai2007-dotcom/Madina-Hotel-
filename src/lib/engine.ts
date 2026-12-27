import { brand } from '../brand.ts'
import { CATEGORIES, isCatering, seedMenu } from './menu.ts'
import { sampleState } from './sample.ts'
import { dayOf, money } from './format.ts'
import type { Action, Bill, Cart, Dish, DishInput, Line, Online, OnlineApp, Order, PayMethod, PlanId, PriceChange, Role, State, Status } from './types.ts'

export const MAX_OPEN_ORDERS = 15
export const MAX_NOTE = 160
export const MAX_TABLES = 60
export const MAX_PRICE = 9999
export const PLANS: { id: PlanId; name: string; limit: number; price: number }[] = [
  { id: 'starter', name: 'Starter', limit: 1000, price: 0 },
  { id: 'growth', name: 'Growth', limit: 2000, price: 3000 },
  { id: 'unlimited', name: 'Unlimited', limit: Infinity, price: 5000 },
]
export const ONLINE_APPS: OnlineApp[] = ['Swiggy', 'Zomato']
export const STATUS = ['Received', 'Preparing', 'Ready', 'Served'] as const

/** A rule was broken. The message is written for the person using the screen. */
export class RuleError extends Error {}

const ALLOWED: Record<Role, Action['type'][]> = {
  guest: ['place', 'call'],
  waiter: ['place', 'resolveCall', 'advance', 'cancel'],
  kitchen: ['advance', 'resolveCall'],
  owner: [
    'counter', 'resolveCall', 'cancel', 'settle', 'soldOut', 'dishAdd', 'dishEdit', 'dishRemove', 'bulkPrice', 'undoPrices',
    'settings', 'staffSave', 'staffRemove', 'planRequest', 'reset', 'sample',
  ],
}


export const emptyState = (): State => ({
  menu: seedMenu(),
  orders: [],
  calls: [],
  bills: [],
  nextOrder: 101,
  nextBill: 1,
  nextDish: seedMenu().length,
  sessions: {},
  settings: {
    qrOrdering: false,
    tables: 12,
    taxPercent: 0,
    address: brand.address,
    phone: '',
    gstin: '',
    upiId: '',
    receiptNote: 'Thank you. Please visit again.',
  },
  staff: [],
  plan: 'starter',
  daily: { day: 0, count: 0 },
  demo: false,
})

export const linesTotal = (lines: Line[]) => lines.reduce((n, l) => n + l.price * l.qty, 0)
export const ordersTotal = (orders: Order[]) => orders.reduce((n, o) => n + linesTotal(o.lines), 0)
export const lineCount = (lines: Line[]) => lines.reduce((n, l) => n + l.qty, 0)
export const cartKey = (l: Pick<Line, 'dishId' | 'half'>) => (l.half ? `${l.dishId}h` : `${l.dishId}`)
/** What can be ordered of a dish: half and full, or the one size it has. */
export const portions = (d: Dish): Omit<Line, 'qty'>[] =>
  d.half
    ? [
        { dishId: d.id, half: true, name: `${d.name} (Half)`, price: d.half },
        { dishId: d.id, name: `${d.name} (Full)`, price: d.price },
      ]
    : [{ dishId: d.id, name: d.name, price: d.price }]
export const cartLines = (menu: Dish[], cart: Cart): Line[] =>
  menu.flatMap((d) => portions(d).filter((l) => cart[cartKey(l)]).map((l) => ({ ...l, qty: cart[cartKey(l)] })))
/** Where an order goes: a table, a rider, or over the counter. */
export const placeName = (o: Pick<Order, 'table' | 'online'>) => (o.online ? `${o.online.app} ${o.online.ref}` : o.table ? `Table ${o.table}` : 'Counter')
export const isTable = (s: State, t: number) => Number.isInteger(t) && t >= 1 && t <= s.settings.tables
export const tableList = (s: State) => Array.from({ length: s.settings.tables }, (_, i) => i + 1)
export const planOf = (s: State) => PLANS.find((p) => p.id === s.plan)!
export const ordersToday = (s: State, now: number) => (s.daily.day === dayOf(now) ? s.daily.count : 0)

export function billTotals(subtotal: number, discount: number, taxPercent: number) {
  const tax = Math.round(((subtotal - discount) * taxPercent) / 100)
  return { subtotal, discount, tax, amount: subtotal - discount + tax }
}

/** Dishes with new prices. The screen previews exactly what the action will save. */
export function changePrices(menu: Dish[], { direction, unit, value, category }: PriceChange): Dish[] {
  const sign = direction === 'less' ? -1 : 1
  const change = (price: number) => price + sign * (unit === 'percent' ? Math.round((price * value) / 100) : value)
  return menu.map((d) =>
    category !== 'All' && d.category !== category ? d : { ...d, price: change(d.price), ...(d.half && { half: change(d.half) }) },
  )
}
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

function checkOnline(role: Role, { app, ref, amount }: Online): Online {
  if (role !== 'waiter') fail('Only a waiter can add online orders.')
  if (!ONLINE_APPS.includes(app)) fail('Choose Swiggy or Zomato.')
  if (typeof ref !== 'string' || !/^[A-Za-z0-9-]{1,20}$/.test(ref)) fail(`Enter the ${app} order number, letters and digits only.`)
  if (!Number.isInteger(amount) || amount < 1 || amount > 99_999) fail(`Enter the ${app} bill amount in rupees.`)
  return { app, ref, amount }
}
function checkCart(s: State, role: Role, cart: Cart, note: string): Line[] {
  if (note.length > MAX_NOTE) fail(`Keep the note under ${MAX_NOTE} characters.`)
  const picked = Object.entries(cart)
  if (!picked.length) fail('Your cart is empty.')
  for (const [id, qty] of picked) {
    const dish = s.menu.find((d) => portions(d).some((l) => cartKey(l) === id)) ?? fail('A dish is no longer on the menu.')
    if (role === 'guest' && isCatering(dish.category)) fail('Please ask at the counter for catering.')
    if (dish.soldOut) fail(`${dish.name} just sold out. Remove it and try again.`)
    if (!Number.isInteger(qty) || qty < 1 || qty > 99) fail('Choose a quantity from 1 to 99.')
  }
  return cartLines(s.menu, cart)
}
function checkPayment(s: State, subtotal: number, a: { discount: number; method: PayMethod; total: number }) {
  if (!Number.isInteger(a.discount) || a.discount < 0 || a.discount > subtotal) fail('The discount cannot be more than the bill.')
  if (!['Cash', 'UPI', 'Card'].includes(a.method)) fail('Choose how they paid.')
  const totals = billTotals(subtotal, a.discount, s.settings.taxPercent)
  if (totals.amount !== a.total) fail('The bill changed. Check the new total first.')
  return totals
}
/** One more order today, unless the plan's limit is reached. */
function countOrder(s: State, role: Role, now: number) {
  const count = ordersToday(s, now) + 1
  if (count > planOf(s).limit)
    fail(
      role === 'guest'
        ? 'We cannot take more orders in the app today. Please ask the counter.'
        : 'Today’s order limit is reached. The owner can upgrade in Settings, Subscription.',
    )
  return { day: dayOf(now), count }
}
function checkDish(s: State, d: DishInput, id?: number): DishInput {
  const name = d.name.trim()
  if (!name || name.length > 60) fail('Enter a dish name of up to 60 characters.')
  if (s.menu.some((x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) fail(`${name} is already on the menu.`)
  if (!Number.isInteger(d.price) || d.price < 1 || d.price > MAX_PRICE) fail('Enter a price from ₹1 to ₹9,999, without paise.')
  if (!CATEGORIES.includes(d.category)) fail('Choose a section.')
  const half = d.half || undefined
  if (half && (!Number.isInteger(half) || half < 1 || half >= d.price)) fail('The half price must be less than the full price.')
  return { name, price: d.price, half, veg: d.veg === true, category: d.category }
}

/** The only place state changes. Pure: returns a new state or throws RuleError. */
export function apply(s: State, role: Role, a: Action, now: number): State {
  if (!ALLOWED[role].includes(a.type)) fail('This screen cannot do that.')
  const order = (id: string) => s.orders.find((o) => o.id === id) ?? fail('That order is no longer open.')

  switch (a.type) {
    case 'place': {
      const online = a.online && checkOnline(role, a.online)
      if (online ? a.table !== 0 : !isTable(s, a.table)) fail('Unknown table. Please ask a waiter.')
      if (role === 'guest' && !s.settings.qrOrdering) fail('Phone ordering is off. Please order with a waiter.')
      // A retry of an order that already went through is a success, not a second order.
      if (s.orders.some((o) => o.id === a.id) || s.bills.some((b) => b.orders.some((o) => o.id === a.id))) return s
      if (a.session !== sessionOf(s, a.table)) fail('This table’s bill was closed. Start a new order.')
      if (online && s.orders.some((o) => o.online?.app === online.app && o.online.ref === online.ref)) fail(`${online.app} order ${online.ref} is already added.`)
      const lines = checkCart(s, role, a.cart, a.note)
      if (linesTotal(lines) !== a.total) fail('A price just changed. Check the new total and send again.')
      if (!online && s.orders.filter((o) => o.table === a.table).length >= MAX_OPEN_ORDERS)
        fail('This table has too many open orders. Please ask the counter.')
      const daily = countOrder(s, role, now)
      const placed: Order = {
        id: a.id,
        no: s.nextOrder,
        table: a.table,
        ...(online && { online }),
        lines,
        note: a.note.trim(),
        source: role === 'waiter' ? 'Waiter' : 'Customer',
        ...(role === 'waiter' && a.by ? { by: a.by } : {}),
        status: 0,
        placedAt: now,
      }
      return { ...s, orders: [...s.orders, placed], nextOrder: s.nextOrder + 1, daily }
    }
    case 'counter': {
      // A retry of a sale that already went through is a success, not a second sale.
      if (s.bills.some((b) => b.id === a.id)) return s
      const lines = checkCart(s, role, a.cart, a.note)
      const totals = checkPayment(s, linesTotal(lines), a)
      const daily = countOrder(s, role, now)
      const order: Order = {
        id: a.id, no: s.nextOrder, table: 0, lines, note: a.note.trim(), source: 'Waiter', by: 'Counter', status: 3, placedAt: now,
      }
      const bill: Bill = { id: a.id, no: s.nextBill, table: 0, orders: [order], ...totals, method: a.method, paidAt: now }
      return { ...s, bills: [...s.bills, bill], nextBill: s.nextBill + 1, nextOrder: s.nextOrder + 1, daily }
    }
    case 'call': {
      if (!isTable(s, a.table)) fail('Unknown table. Please ask a waiter.')
      if (role === 'guest' && !s.settings.qrOrdering) fail('Phone ordering is off. Please order with a waiter.')
      if (a.kind !== 'Waiter' && a.kind !== 'Bill') fail('Unknown request.')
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
      // Handing an online order to the rider closes it. The app has already taken the money.
      if (o.online && status === 3) {
        const { app, amount } = o.online
        const bill: Bill = {
          id: o.id, no: s.nextBill, table: 0, orders: [{ ...o, status }], ...billTotals(amount, 0, 0), method: app, paidAt: now,
        }
        return { ...s, bills: [...s.bills, bill], nextBill: s.nextBill + 1, orders: s.orders.filter((x) => x.id !== o.id) }
      }
      return { ...s, orders: s.orders.map((x) => (x.id === a.id ? { ...x, status } : x)) }
    }
    case 'cancel': {
      if (order(a.id).status !== 0) fail('The kitchen has started this order, so it cannot be cancelled.')
      return { ...s, orders: s.orders.filter((o) => o.id !== a.id) }
    }
    case 'settle': {
      const group = isTable(s, a.table) ? s.orders.filter((o) => o.table === a.table) : []
      if (!group.length) fail('This table has no open bill.')
      if (group.some((o) => o.status !== 3)) fail('Some orders are not served yet.')
      if (group.map((o) => o.id).join() !== a.orderIds.join()) fail('The bill changed. Check the new total first.')
      const totals = checkPayment(s, ordersTotal(group), a)
      const bill = {
        id: a.id,
        no: s.nextBill,
        table: a.table,
        orders: group,
        ...totals,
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
    case 'dishAdd':
      return {
        ...s,
        menu: [...s.menu, { ...checkDish(s, a.dish), id: s.nextDish, soldOut: false }],
        nextDish: s.nextDish + 1,
      }
    case 'dishEdit': {
      const dish = checkDish(s, a.dish, a.dishId)
      return { ...s, menu: s.menu.map((d) => (d.id === a.dishId ? { ...d, ...dish } : d)) }
    }
    case 'dishRemove':
      return { ...s, menu: s.menu.filter((d) => d.id !== a.dishId) }
    case 'bulkPrice': {
      const { value, unit } = a.change
      if (!Number.isInteger(value) || value < 1 || (unit === 'percent' && value > 90)) fail('Enter a whole number, up to 90%.')
      const menu = changePrices(s.menu, a.change)
      const bad = menu.flatMap(portions).find((l) => l.price < 1 || l.price > MAX_PRICE)
      if (bad) fail(`${bad.name} would become ${money(bad.price)}. Use a percentage or pick one category.`)
      return { ...s, menu, undoPrices: Object.fromEntries(s.menu.flatMap(portions).map((l) => [cartKey(l), l.price])) }
    }
    case 'undoPrices':
      return {
        ...s,
        menu: s.menu.map((d) => ({
          ...d,
          price: s.undoPrices?.[d.id] ?? d.price,
          ...(d.half && { half: s.undoPrices?.[`${d.id}h`] ?? d.half }),
        })),
        undoPrices: undefined,
      }
    case 'settings': {
      const next = { ...s.settings }
      for (const [key, value] of Object.entries(a.patch)) {
        const old = next[key as keyof typeof next]
        if (old === undefined || typeof value !== typeof old || String(value).length > 200) fail('That setting is not valid.')
        Object.assign(next, { [key]: value })
      }
      if (!Number.isInteger(next.tables) || next.tables < 1 || next.tables > MAX_TABLES) fail(`Choose 1 to ${MAX_TABLES} tables.`)
      const open = s.orders.find((o) => o.table > next.tables)
      if (open) fail(`Table ${open.table} still has an open bill.`)
      if (!(next.taxPercent >= 0 && next.taxPercent <= 28)) fail('Enter a tax rate from 0 to 28%.')
      if (next.upiId && !/^[\w.-]+@[\w.-]+$/.test(next.upiId)) fail('Enter a UPI ID like name@bank.')
      return { ...s, settings: next, calls: s.calls.filter((c) => c.table <= next.tables) }
    }
    case 'staffSave': {
      const name = a.staff.name.trim()
      if (!name || name.length > 30) fail('Enter a name of up to 30 characters.')
      if (!a.staff.pin) fail('Choose a PIN.')
      if (a.staff.role !== 'waiter' && a.staff.role !== 'kitchen') fail('Choose a section.')
      if (s.staff.some((x) => x.id !== a.staff.id && x.name.toLowerCase() === name.toLowerCase())) fail(`${name} is already in the list.`)
      const staff = { ...a.staff, name }
      return { ...s, staff: s.staff.some((x) => x.id === staff.id) ? s.staff.map((x) => (x.id === staff.id ? staff : x)) : [...s.staff, staff] }
    }
    case 'staffRemove':
      return { ...s, staff: s.staff.filter((x) => x.id !== a.id) }
    case 'planRequest':
      if (a.plan && !PLANS.some((p) => p.id === a.plan)) fail('Unknown plan.')
      return { ...s, planRequest: a.plan }
    case 'reset':
    case 'sample': {
      if (a.type === 'sample' && !s.demo && (s.orders.length || s.bills.length))
        fail('There are real orders here. Demo data only loads into an empty app.')
      const blank = emptyState()
      // Menu, staff, plan and settings stay. Sessions move on so carts left open in other tabs are refused.
      const sessions = Object.fromEntries(Array.from({ length: MAX_TABLES }, (_, i) => [i + 1, sessionOf(s, i + 1) + 1]))
      const cleared = { ...s, orders: [], calls: [], bills: [], nextOrder: 101, nextBill: 1, daily: blank.daily, demo: false, sessions }
      return a.type === 'reset' ? cleared : sampleState(cleared, now)
    }
  }
}
