import { describe, expect, it } from 'vitest'
import { apply, emptyState, mergeLines, ordersTotal, TABLES } from './engine'
import { dayOf } from './format'
import type { Action, Role, State, Status } from './types'

const NOW = Date.UTC(2026, 11, 26, 12)
const run = (s: State, role: Role, a: Action) => apply(s, role, a, NOW)
const place = (id: string, cart: Record<number, number>, total: number, extra = {}): Action => ({
  type: 'place', id, table: 7, cart, note: '', session: 0, total, ...extra,
})
const serve = (s: State, id: string) =>
  ([0, 1, 2] as Status[]).reduce((n, from) => run(n, from === 2 ? 'waiter' : 'kitchen', { type: 'advance', id, from }), s)
const settle = (orderIds: string[]): Action => ({ type: 'settle', id: 'bill', table: 7, orderIds, method: 'UPI' })

describe('table 7 walkthrough from the blueprint', () => {
  it('goes from two orders to one ₹280 bill', () => {
    let s = run(emptyState(), 'guest', place('a', { 0: 1 }, 210))
    s = run(s, 'waiter', place('b', { 2: 2 }, 70))
    expect(s.orders.map((o) => [o.no, o.source])).toEqual([[101, 'Customer'], [102, 'Waiter']])
    expect(ordersTotal(s.orders)).toBe(280)
    expect(() => run(s, 'owner', settle(['a', 'b']))).toThrow('not served')
    s = serve(serve(s, 'a'), 'b')
    s = run(s, 'owner', settle(['a', 'b']))
    expect(s.orders).toEqual([])
    expect(s.bills[0]).toMatchObject({ no: 1, amount: 280, method: 'UPI', table: 7 })
  })
})

describe('placing orders', () => {
  it('ignores a repeated order id, even after the bill is closed', () => {
    let s = run(emptyState(), 'guest', place('a', { 0: 1 }, 210))
    expect(run(s, 'guest', place('a', { 0: 1 }, 210))).toBe(s)
    s = run(serve(s, 'a'), 'owner', settle(['a']))
    expect(run(s, 'guest', place('a', { 0: 1 }, 210))).toBe(s)
  })
  it('refuses a cart left over from a closed bill', () => {
    let s = serve(run(emptyState(), 'guest', place('a', { 0: 1 }, 210)), 'a')
    s = run(s, 'owner', settle(['a']))
    expect(() => run(s, 'guest', place('b', { 0: 1 }, 210))).toThrow('closed')
    expect(run(s, 'guest', place('b', { 0: 1 }, 210, { session: 1 })).orders).toHaveLength(1)
  })
  it('refuses sold-out dishes, changed prices and bad input', () => {
    const s = emptyState()
    expect(() => run(run(s, 'owner', { type: 'soldOut', dishId: 0, value: true }), 'guest', place('a', { 0: 1 }, 210))).toThrow('sold out')
    expect(() => run(run(s, 'owner', { type: 'price', dishId: 0, value: 220 }), 'guest', place('a', { 0: 1 }, 210))).toThrow('price')
    for (const qty of [0, -1, 1.5, 100]) expect(() => run(s, 'guest', place('a', { 0: qty }, 210 * qty))).toThrow('quantity')
    expect(() => run(s, 'guest', place('a', {}, 0))).toThrow('empty')
    expect(() => run(s, 'guest', place('a', { 999: 1 }, 0))).toThrow('menu')
    expect(() => run(s, 'guest', place('a', { 0: 1 }, 210, { table: TABLES + 1 }))).toThrow('table')
  })
  it('caps open orders per table', () => {
    let s = emptyState()
    for (let i = 0; i < 15; i++) s = run(s, 'guest', place(`o${i}`, { 2: 1 }, 35))
    expect(() => run(s, 'guest', place('last', { 2: 1 }, 35))).toThrow('too many')
  })
})

describe('staff actions', () => {
  const one = run(emptyState(), 'guest', place('a', { 0: 1 }, 210))
  it('blocks a double tap from skipping a stage', () => {
    const s = run(one, 'kitchen', { type: 'advance', id: 'a', from: 0 })
    expect(() => run(s, 'kitchen', { type: 'advance', id: 'a', from: 0 })).toThrow('already')
  })
  it('cancels only before cooking starts', () => {
    expect(run(one, 'waiter', { type: 'cancel', id: 'a' }).orders).toEqual([])
    const s = run(one, 'kitchen', { type: 'advance', id: 'a', from: 0 })
    expect(() => run(s, 'waiter', { type: 'cancel', id: 'a' })).toThrow('started')
  })
  it('will not settle a bill that grew after it was checked', () => {
    let s = serve(one, 'a')
    s = serve(run(s, 'waiter', place('b', { 2: 1 }, 35)), 'b')
    expect(() => run(s, 'owner', settle(['a']))).toThrow('changed')
  })
  it('keeps old prices on existing orders', () => {
    const s = run(one, 'owner', { type: 'price', dishId: 0, value: 999 })
    expect(ordersTotal(s.orders)).toBe(210)
  })
  it('limits each role to its own actions', () => {
    expect(() => run(one, 'guest', { type: 'reset' })).toThrow('cannot')
    expect(() => run(one, 'kitchen', settle(['a']))).toThrow('cannot')
    expect(() => run(one, 'waiter', { type: 'advance', id: 'a', from: 0 })).toThrow('kitchen')
  })
})

it('keeps one call per kind per table', () => {
  let s = run(emptyState(), 'guest', { type: 'call', id: '1', table: 7, kind: 'Bill' })
  s = run(s, 'guest', { type: 'call', id: '2', table: 7, kind: 'Bill' })
  s = run(s, 'guest', { type: 'call', id: '3', table: 7, kind: 'Waiter' })
  expect(s.calls.map((c) => c.id)).toEqual(['1', '3'])
})

it('merges the same dish across orders', () => {
  let s = run(emptyState(), 'guest', place('a', { 0: 1 }, 210))
  s = run(s, 'guest', place('b', { 0: 2, 2: 1 }, 455))
  expect(mergeLines(s.orders).map((l) => [l.name, l.qty])).toEqual([['Chicken Tandoori Biryani', 3], ['Lachha Paratha', 1]])
})

it('reset and sample invalidate carts open in other tabs', () => {
  const s = run(emptyState(), 'owner', { type: 'sample' })
  expect(s.bills.length).toBeGreaterThan(30)
  expect(new Set(s.orders.map((o) => o.no)).size).toBe(s.orders.length)
  expect(run(s, 'owner', { type: 'reset' }).sessions[7]).toBe(2)
})

it('counts days in Indian time', () => {
  expect(dayOf(Date.UTC(2026, 11, 26, 18, 30))).toBe(dayOf(Date.UTC(2026, 11, 26, 18, 29)) + 1)
})
