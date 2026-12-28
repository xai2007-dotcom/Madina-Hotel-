import { balanceOf, isCounter, mergeLines, PAY, placeName } from './engine'
import { dateTime, dueTime, money } from './format'
import { dishText, t } from './lang'
import type { Bill, Booking, Line, Order, Payment, Settings } from './types'

/** One printed line, already in the chosen language. The printer and the print window both draw these. */
export type SlipRow =
  | { kind: 'center'; text: string; size?: 'big' | 'small'; own?: boolean }
  | { kind: 'pair'; left: string; right: string; big?: boolean }
  | { kind: 'rule' }

type Totals = Pick<Bill, 'subtotal' | 'discount' | 'tax' | 'amount'>
const center = (text: string, size?: 'big' | 'small'): SlipRow => ({ kind: 'center', text: t(text), size })
/** Text the hotel or a guest typed. Never translated. */
const own = (text: string, size?: 'big' | 'small'): SlipRow => ({ kind: 'center', text, size, own: true })
const pair = (left: string, amount: number, big = false): SlipRow => ({ kind: 'pair', left: t(left), right: money(amount).replace('₹-', '−₹'), big })
const rule: SlipRow = { kind: 'rule' }

const head = (s: Settings): SlipRow[] => [
  ...(s.address ? [own(s.address, 'small')] : []),
  ...(s.phone ? [center(`Phone ${s.phone}`, 'small')] : []),
  ...(s.gstin ? [center(`GSTIN ${s.gstin}`, 'small')] : []),
  rule,
]
const dishes = (lines: Line[]): SlipRow[] => lines.map((l) => ({ kind: 'pair', left: `${l.qty} × ${dishText(l.name)}`, right: money(l.price * l.qty) }))
const sums = (b: Omit<Totals, 'amount'>): SlipRow[] => [
  ...(b.discount || b.tax ? [pair('Subtotal', b.subtotal)] : []),
  ...(b.discount ? [pair('Discount', -b.discount)] : []),
  ...(b.tax ? [pair('Tax', b.tax)] : []),
]
/** Names a bill that is still open. */
export const billTitle = (o: Order) => (isCounter(o) ? `Counter #${o.no} bill` : `Table ${o.table} bill`)
const who = (b: Pick<Booking, 'name' | 'phone' | 'due'>): SlipRow[] => [
  own([b.name, b.phone].filter(Boolean).join(', ')),
  center(`Delivery: ${dueTime(b.due)}`, 'small'),
]
export const paidText = (p: Payment) => `${p.amount < 0 ? 'Given back' : 'Paid'} ${PAY.includes(p.method) ? p.method : ''}, ${dateTime(p.at)}`
const parts = (list: Payment[]) => list.map((p) => pair(paidText(p), p.amount))

export function billSlip(b: Bill, s: Settings, demo: boolean): SlipRow[] {
  return [
    ...head(s),
    ...(b.cancelled ? [center('CANCELLED', 'big')] : []),
    center(`Bill ${b.no}, ${placeName(b.orders[0])}`, 'big'),
    center(dateTime(b.paidAt)),
    ...(b.booking ? who(b.booking) : []),
    rule,
    ...dishes(mergeLines(b.orders)),
    rule,
    ...sums(b),
    ...(b.booking
      ? [pair('Total', b.amount, true), ...parts(b.booking.payments), center('Fully paid')]
      : [pair(`Paid by ${b.method}`, b.amount, true)]),
    demo ? center('Demo receipt') : own(s.receiptNote),
  ]
}

/** What a guest is handed before they pay. It has no bill number yet: that comes with the money. */
export function openSlip(orders: Order[], b: Totals, s: Settings, demo: boolean): SlipRow[] {
  return [
    ...head(s),
    center(billTitle(orders[0]), 'big'),
    center(dateTime(Date.now())),
    rule,
    ...dishes(mergeLines(orders)),
    rule,
    ...sums(b),
    pair('To pay', b.amount, true),
    demo ? center('Demo receipt') : own(s.receiptNote),
  ]
}

/** What a catering customer takes home when they book: the order, the advance and what is left. */
export function bookingSlip(b: Booking, s: Settings): SlipRow[] {
  return [
    ...head(s),
    center(`Catering booking ${b.no}`, 'big'),
    ...who(b),
    rule,
    ...dishes(b.lines),
    ...(b.note ? [own(b.note, 'small')] : []),
    rule,
    ...sums(b),
    pair('Total', b.amount),
    ...parts(b.payments),
    pair('Balance to pay', balanceOf(b), true),
    own(s.receiptNote),
  ]
}
