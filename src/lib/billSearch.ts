import { dateTime } from './format.ts'
import { dishText } from './lang.ts'
import type { Bill } from './types.ts'

/** Finds bills by bill number, table, dish, waiter, amount, date or payment. Every word must match. */
export function matchBill(query: string): (b: Bill) => boolean {
  const text = query.toLowerCase().replace(/(\d),(?=\d)/g, '$1').replace(/[₹#,]/g, ' ')
  const exact = [...text.matchAll(/\b(table|bill)\s*(\d+)/g)].map((m) => ({ key: m[1] === 'table' ? ('table' as const) : ('no' as const), value: Number(m[2]) }))
  const words = text.replace(/\b(table|bill)\s*\d+/g, ' ').split(/\s+/).filter(Boolean)
  return (b) => {
    if (!exact.every((e) => b[e.key] === e.value)) return false
    const when = dateTime(b.paidAt).toLowerCase()
    const all = `table bill ${b.method} ${when} ${b.cancelled ? `cancelled ${b.cancelled.reason}` : ''} ${b.booking ? `catering ${b.booking.name} ${b.booking.phone}` : ''} ${b.orders.flatMap((o) => [o.by ?? o.source, o.note, o.online?.ref, ...o.lines.flatMap((l) => [l.name, dishText(l.name)])]).join(' ')}`.toLowerCase()
    const day = Number(when.match(/\d+/)![0])
    // A bare number is a whole bill, table, amount or day, so 7 does not also find 47 or ₹170.
    return words.every((w) => (/^\d+$/.test(w) ? [b.no, b.table, b.amount, day].includes(Number(w)) || b.orders.some((o) => o.online?.ref === w) : all.includes(w)))
  }
}
