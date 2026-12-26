import { describe, expect, it } from 'vitest'
import { matchBill } from './billSearch'
import type { Bill } from './types'

const bill = {
  id: 'x', no: 47, table: 7, subtotal: 1005, discount: 0, tax: 0, amount: 1005, method: 'UPI', paidAt: Date.UTC(2026, 11, 26, 18),
  orders: [{ id: 'o', no: 1, table: 7, note: '', source: 'Waiter', by: 'Asha', status: 3, placedAt: 0, lines: [{ dishId: 1, name: 'Mutton Handi', price: 1005, qty: 1 }] }],
} as Bill

describe('bill search', () => {
  it('finds a bill by anything written on it', () => {
    for (const q of ['', '47', '#47', 'bill 47', 'table 7', 'Table7 upi', '₹1,005', 'mutton', 'handi asha', '26 dec', 'UPI'])
      expect([q, matchBill(q)(bill)]).toEqual([q, true])
  })
  it('does not find near misses', () => {
    for (const q of ['4', 'table 4', 'table 47', 'bill 7', 'cash', 'mutton cash', '25 dec']) expect([q, matchBill(q)(bill)]).toEqual([q, false])
  })
})
