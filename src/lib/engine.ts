import { brand } from '../brand.ts'
import { CATEGORIES, isCatering, seedMenu } from './menu.ts'
import { sampleState } from './sample.ts'
import { dayOf, money } from './format.ts'
import type { Action, Bill, Booking, Cart, Dish, DishInput, Line, Online, OnlineApp, Order, Payment, PayMethod, PlanId, PriceChange, Role, State, Status } from './types.ts'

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
/** What a guest can pay with at the hotel. */
export const PAY: PayMethod[] = ['Cash', 'UPI', 'Card']
const DAY = 86_400_000
export const STATUS = ['Received', 'Preparing', 'Ready', 'Served'] as const

/** A rule was broken. The message is written for the person using the screen. */
export class RuleError extends Error {}

const ALLOWED: Record<Role, Action['type'][]> = {
  guest: ['place', 'call'],
  waiter: ['place', 'resolveCall', 'advance', 'cancel'],
  kitchen: ['advance', 'resolveCall'],
  owner: [
    'place', 'counter', 'billCancel', 'billFix', 'bookSave', 'bookPay', 'bookDone', 'bookCancel', 'resolveCall', 'cancel', 'settle', 'soldOut', 'dishAdd', 'dishEdit', 'dishRemove', 'bulkPrice', 'undoPrices',
    'settings', 'staffSave', 'staffRemove', 'planRequest', 'reset', 'sample',
  ],
}


export const emptyState = (): State => ({
  menu: seedMenu(),
  orders: [],
  calls: [],
  bills: [],
  bookings: [],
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
/** Where an order goes: a table, a rider, over the counter, or to a catering customer. */
export const placeName = (o: Pick<Order, 'table' | 'online' | 'by'>) =>
  o.online ? `${o.online.app} ${o.online.ref}` : o.table ? `Table ${o.table}` : o.by === 'Catering' ? 'Catering' : 'Counter'
/** Taken at the counter to carry away. Unlike a table, each of these has its own bill. */
export const isCounter = (o: Pick<Order, 'table' | 'online'>) => !o.table && !o.online
/** Orders still to be paid. */
export const unpaid = (orders: Order[]) => orders.filter((o) => !o.online)
/** What is still to be paid, one group for each bill: a whole table, or a single counter order. */
export function openBills(orders: Order[]): Order[][] {
  const out = new Map<string | number, Order[]>()
  for (const o of unpaid(orders)) out.set(o.table || o.id, [...(out.get(o.table || o.id) ?? []), o])
  return [...out.values()].sort(([a], [b]) => (a.table || 1e6) - (b.table || 1e6) || a.no - b.no)
}
export const paidSoFar = (b: Pick<Booking, 'payments'>) => b.payments.reduce((n, p) => n + p.amount, 0)
export const balanceOf = (b: Pick<Booking, 'payments' | 'amount'>) => b.amount - paidSoFar(b)
export const MAX_BOOKED = 999
/** A booking's dishes. What was already booked keeps its price, even if the menu has changed since. */
export function bookingLines(menu: Dish[], cart: Cart, old: Line[] = []): Line[] {
  const kept = old.filter((l) => cart[cartKey(l)]).map((l) => ({ ...l, qty: cart[cartKey(l)] }))
  const has = new Set(old.map(cartKey))
  return [...kept, ...cartLines(menu, cart).filter((l) => !has.has(cartKey(l)))]
}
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
function checkTotals(s: State, subtotal: number, a: { discount: number; total: number }) {
  if (!Number.isInteger(a.discount) || a.discount < 0 || a.discount > subtotal) fail('The discount cannot be more than the bill.')
  const totals = billTotals(subtotal, a.discount, s.settings.taxPercent)
  if (totals.amount !== a.total) fail('The bill changed. Check the new total first.')
  return totals
}
function checkPayment(s: State, subtotal: number, a: { discount: number; method: PayMethod; total: number }) {
  if (!PAY.includes(a.method)) fail('Choose how they paid.')
  return checkTotals(s, subtotal, a)
}
/** One part payment of a booking. */
function checkPart(p: { id: string; amount: number; method: PayMethod }, most: number, now: number): Payment {
  if (!Number.isInteger(p.amount) || p.amount < 1) fail('Enter the amount in rupees.')
  if (p.amount > most) fail('That is more than what is left to pay.')
  if (!PAY.includes(p.method)) fail('Choose how they paid.')
  return { id: p.id, amount: p.amount, method: p.method, at: now }
}
function checkReason(reason: string) {
  const text = reason.trim()
  if (!text || text.length > 100) fail('Write the reason, up to 100 characters.')
  return text
}
const openBooking = (s: State, id: string) =>
  s.bookings.find((b) => b.id === id && b.status === 'open') ?? fail('This booking is already closed.')
const withoutBill = (s: State, bill: Bill, cancelled: Bill['cancelled']): State => ({
  ...s, bills: s.bills.map((b) => (b.id === bill.id ? { ...b, cancelled } : b)),
})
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
      // As the owner it is a counter order. For a table the owner uses the waiter section.
      const counter = role === 'owner'
      if (online || counter ? a.table !== 0 : !isTable(s, a.table)) fail('Unknown table. Please ask a waiter.')
      if (role === 'guest' && !s.settings.qrOrdering) fail('Phone ordering is off. Please order with a waiter.')
      // A retry of an order that already went through is a success, not a second order.
      if (s.orders.some((o) => o.id === a.id) || s.bills.some((b) => b.orders.some((o) => o.id === a.id))) return s
      if (a.session !== sessionOf(s, a.table)) fail('This table’s bill was closed. Start a new order.')
      if (online && s.orders.some((o) => o.online?.app === online.app && o.online.ref === online.ref)) fail(`${online.app} order ${online.ref} is already added.`)
      const lines = checkCart(s, role, a.cart, a.note)
      if (linesTotal(lines) !== a.total) fail('A price just changed. Check the new total and send again.')
      if (a.table && s.orders.filter((o) => o.table === a.table).length >= MAX_OPEN_ORDERS)
        fail('This table has too many open orders. Please ask the counter.')
      const daily = countOrder(s, role, now)
      const placed: Order = {
        id: a.id,
        no: s.nextOrder,
        table: a.table,
        ...(online && { online }),
        lines,
        note: a.note.trim(),
        source: role === 'guest' ? 'Customer' : 'Waiter',
        ...(counter ? { by: 'Counter' } : role === 'waiter' && a.by ? { by: a.by } : {}),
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
        id: a.id, no: s.nextOrder, table: 0, lines, note: a.note.trim(), source: 'Waiter', by: 'Counter',
        status: 3, placedAt: now,
      }
      const bill: Bill = { id: a.id, no: s.nextBill, table: 0, orders: [order], ...totals, method: a.method, paidAt: now }
      return { ...s, bills: [...s.bills, bill], nextBill: s.nextBill + 1, nextOrder: s.nextOrder + 1, daily }
    }
    case 'billCancel': {
      const bill = s.bills.find((b) => b.id === a.id) ?? fail('That bill was not found.')
      if (bill.cancelled) return s
      return withoutBill(s, bill, { reason: checkReason(a.reason), at: now })
    }
    case 'billFix': {
      if (s.bills.some((b) => b.id === a.id)) return s
      const old = s.bills.find((b) => b.id === a.old) ?? fail('That bill was not found.')
      if (old.cancelled) fail('This bill is already cancelled.')
      if (old.booking || old.orders.some((o) => o.online)) fail('This bill can only be cancelled.')
      const reason = checkReason(a.reason)
      if (a.qty.length !== old.orders.reduce((n, o) => n + o.lines.length, 0) || a.qty.some((q) => !Number.isInteger(q) || q < 0 || q > 99))
        fail('Choose a quantity from 1 to 99.')
      let at = 0
      const orders = old.orders
        .map((o) => ({ ...o, lines: o.lines.map((l) => ({ ...l, qty: a.qty[at++] })).filter((l) => l.qty) }))
        .filter((o) => o.lines.length)
        .map((o, i): Order => ({ ...o, id: `${a.id}-${i}`, no: s.nextOrder + i }))
      if (!orders.length) fail('Nothing is left on the bill. Cancel it instead.')
      const totals = checkPayment(s, ordersTotal(orders), a)
      // The money came in when the first bill was paid, so the new one belongs to that day.
      const bill: Bill = { id: a.id, no: s.nextBill, table: old.table, orders, ...totals, method: a.method, paidAt: old.paidAt, replaces: old.no }
      const rest = withoutBill(s, old, { reason, at: now, by: bill.no })
      return { ...rest, bills: [...rest.bills, bill], nextBill: s.nextBill + 1, nextOrder: s.nextOrder + orders.length }
    }
    case 'bookSave': {
      const old = s.bookings.find((b) => b.id === a.id)
      if (old && old.status !== 'open') fail('This booking is already closed.')
      const name = a.name.trim()
      const phone = a.phone.trim()
      if (!name || name.length > 60) fail('Enter the customer’s name.')
      if (!/^[+\d][\d ]{5,18}$|^$/.test(phone)) fail('Check the phone number.')
      if (!Number.isInteger(a.due) || (a.due !== old?.due && (a.due < now - DAY || a.due > now + 730 * DAY))) fail('Check the delivery date.')
      if (a.note.length > MAX_NOTE) fail(`Keep the note under ${MAX_NOTE} characters.`)
      const lines = bookingLines(s.menu, a.cart, old?.lines)
      if (!lines.length) fail('Your cart is empty.')
      if (lines.length !== Object.keys(a.cart).length) fail('A dish is no longer on the menu.')
      if (lines.some((l) => !Number.isInteger(l.qty) || l.qty < 1 || l.qty > MAX_BOOKED)) fail(`Choose a quantity from 1 to ${MAX_BOOKED}.`)
      const totals = checkTotals(s, linesTotal(lines), a)
      const details = { name, phone, due: a.due, lines, note: a.note.trim(), ...totals }
      if (old) {
        if (totals.amount < paidSoFar(old)) fail('The total cannot be less than what is already paid.')
        return { ...s, bookings: s.bookings.map((b) => (b === old ? { ...b, ...details } : b)) }
      }
      const payments = a.advance ? [checkPart({ id: a.id, amount: a.advance, method: a.method! }, totals.amount, now)] : []
      const booking: Booking = { id: a.id, no: s.nextOrder, ...details, payments, status: 'open', at: now }
      return { ...s, bookings: [...s.bookings, booking], nextOrder: s.nextOrder + 1, daily: countOrder(s, role, now) }
    }
    case 'bookPay': {
      const b = openBooking(s, a.id)
      if (b.payments.some((p) => p.id === a.pay.id)) return s
      const payments = [...b.payments, checkPart(a.pay, balanceOf(b), now)]
      return { ...s, bookings: s.bookings.map((x) => (x === b ? { ...b, payments } : x)) }
    }
    case 'bookDone': {
      if (s.bills.some((b) => b.id === a.id)) return s
      const b = openBooking(s, a.id)
      const { pay } = a
      const payments = pay && !b.payments.some((p) => p.id === pay.id) ? [...b.payments, checkPart(pay, balanceOf(b), now)] : b.payments
      if (balanceOf({ ...b, payments }) !== 0) fail('Take the full balance first.')
      const { id, no, name, phone, due, lines, note, subtotal, discount, tax, amount } = b
      const methods = new Set(payments.map((p) => p.method))
      const order: Order = { id, no, table: 0, lines, note, source: 'Waiter', by: 'Catering', status: 3, placedAt: b.at }
      const bill: Bill = {
        id, no: s.nextBill, table: 0, orders: [order], subtotal, discount, tax, amount,
        method: methods.size > 1 ? 'Mixed' : (payments[0]?.method ?? 'Cash'), paidAt: now, booking: { no, name, phone, due, payments },
      }
      return {
        ...s, bills: [...s.bills, bill], nextBill: s.nextBill + 1,
        bookings: s.bookings.map((x) => (x === b ? { ...b, payments, status: 'done' } : x)),
      }
    }
    case 'bookCancel': {
      if (s.bookings.some((b) => b.id === a.id && b.status === 'cancelled')) return s
      const b = openBooking(s, a.id)
      const reason = checkReason(a.reason)
      if (!Number.isInteger(a.refund) || a.refund < 0 || a.refund > paidSoFar(b)) fail('You cannot give back more than was paid.')
      if (a.refund && !PAY.includes(a.method!)) fail('Choose how the money was given back.')
      const payments: Payment[] = a.refund ? [...b.payments, { id: `${b.id}-refund`, amount: -a.refund, method: a.method!, at: now }] : b.payments
      return { ...s, bookings: s.bookings.map((x) => (x === b ? { ...b, payments, reason, status: 'cancelled' } : x)) }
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
      if (s.bills.some((b) => b.id === a.id)) return s
      const counter = a.table === 0
      const group = counter ? s.orders.filter((o) => isCounter(o) && o.id === a.orderIds[0]) : isTable(s, a.table) ? s.orders.filter((o) => o.table === a.table) : []
      if (!group.length) fail(counter ? 'This order has no open bill.' : 'This table has no open bill.')
      // At the counter the food is handed over against the money, so ready is enough.
      if (counter && group[0].status < 2) fail('The kitchen has not marked this ready yet.')
      if (!counter && group.some((o) => o.status !== 3)) fail('Some orders are not served yet.')
      if (group.map((o) => o.id).join() !== a.orderIds.join()) fail('The bill changed. Check the new total first.')
      const totals = checkPayment(s, ordersTotal(group), a)
      const bill = {
        id: a.id,
        no: s.nextBill,
        table: a.table,
        orders: group.map((o): Order => ({ ...o, status: 3 })),
        ...totals,
        method: a.method,
        paidAt: now,
      }
      return {
        ...s,
        bills: [...s.bills, bill],
        nextBill: s.nextBill + 1,
        orders: s.orders.filter((o) => !group.includes(o)),
        calls: s.calls.filter((c) => c.table !== a.table),
        sessions: counter ? s.sessions : { ...s.sessions, [a.table]: sessionOf(s, a.table) + 1 },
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
      if (a.type === 'sample' && !s.demo && (s.orders.length || s.bills.length || s.bookings.length))
        fail('There are real orders here. Demo data only loads into an empty app.')
      const blank = emptyState()
      // Menu, staff, plan and settings stay. Sessions move on so carts left open in other tabs are refused.
      const sessions = Object.fromEntries(Array.from({ length: MAX_TABLES }, (_, i) => [i + 1, sessionOf(s, i + 1) + 1]))
      const cleared = { ...s, orders: [], calls: [], bills: [], bookings: [], nextOrder: 101, nextBill: 1, daily: blank.daily, demo: false, sessions }
      return a.type === 'reset' ? cleared : sampleState(cleared, now)
    }
  }
}
