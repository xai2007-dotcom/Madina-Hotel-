import { describe, expect, it } from 'vitest'
import { changes } from '../../supabase/functions/hotel/server'
import { apply, balanceOf, cartLines, emptyState, mergeLines, openBills, ordersTotal, ordersToday, paidSoFar } from './engine'
import { dayOf } from './format'
import { CATEGORIES, seedMenu } from './menu'
import type { Action, Cart, Dish, PayInput, Role, State, Status } from './types'

const [GRAVY, BREADS, CATERING] = ['Mutton Gravy', 'Roti / Paratha', 'Catering: Chicken Rice']
const dishes: Dish[] = [
  { id: 0, name: 'Tandoori Platter', price: 210, veg: false, category: GRAVY, soldOut: false },
  { id: 1, name: 'Mutton Handi', price: 350, half: 250, veg: false, category: GRAVY, soldOut: false },
  { id: 2, name: 'Laccha Paratha', price: 35, veg: true, category: BREADS, soldOut: false },
  { id: 3, name: 'Tandoori Roti', price: 20, veg: true, category: BREADS, soldOut: false },
  { id: 4, name: 'Chicken Dum Biryani (1 kg)', price: 1050, veg: false, category: CATERING, soldOut: false },
]
const fresh = (): State => ({ ...emptyState(), menu: dishes, nextDish: 5 })
const open = (): State => ({ ...fresh(), settings: { ...fresh().settings, qrOrdering: true } })
const NOW = Date.UTC(2026, 11, 26, 12)
const run = (s: State, role: Role, a: Action) => apply(s, role, a, NOW)
const place = (id: string, cart: Cart, total: number, extra = {}): Action => ({
  type: 'place', id, table: 7, cart, note: '', session: 0, total, ...extra,
})
const serve = (s: State, id: string) =>
  ([0, 1, 2] as Status[]).reduce((n, from) => run(n, from === 2 ? 'waiter' : 'kitchen', { type: 'advance', id, from }), s)
const settle = (orderIds: string[], total = 210, discount = 0): Action => ({
  type: 'settle', id: 'bill', table: 7, orderIds, method: 'UPI', total, discount,
})
const price = (dishId: number, value: number): Action => ({
  type: 'dishEdit', dishId, dish: { ...fresh().menu[dishId], price: value },
})

describe('table 7 walkthrough from the blueprint', () => {
  it('goes from two orders to one ₹280 bill', () => {
    let s = run(open(), 'guest', place('a', { 0: 1 }, 210))
    s = run(s, 'waiter', place('b', { 2: 2 }, 70))
    expect(s.orders.map((o) => [o.no, o.source])).toEqual([[101, 'Customer'], [102, 'Waiter']])
    expect(ordersTotal(s.orders)).toBe(280)
    expect(() => run(s, 'owner', settle(['a', 'b'], 280))).toThrow('not served')
    s = serve(serve(s, 'a'), 'b')
    s = run(s, 'owner', settle(['a', 'b'], 280))
    expect(run(s, 'owner', settle(['a', 'b'], 280))).toBe(s) // Sent again after a lost answer
    expect(s.orders).toEqual([])
    expect(s.bills[0]).toMatchObject({ no: 1, amount: 280, method: 'UPI', table: 7 })
  })
})

describe('placing orders', () => {
  it('ignores a repeated order id, even after the bill is closed', () => {
    let s = run(open(), 'guest', place('a', { 0: 1 }, 210))
    expect(run(s, 'guest', place('a', { 0: 1 }, 210))).toBe(s)
    s = run(serve(s, 'a'), 'owner', settle(['a']))
    expect(run(s, 'guest', place('a', { 0: 1 }, 210))).toBe(s)
  })
  it('refuses a cart left over from a closed bill', () => {
    let s = serve(run(open(), 'guest', place('a', { 0: 1 }, 210)), 'a')
    s = run(s, 'owner', settle(['a']))
    expect(() => run(s, 'guest', place('b', { 0: 1 }, 210))).toThrow('closed')
    expect(run(s, 'guest', place('b', { 0: 1 }, 210, { session: 1 })).orders).toHaveLength(1)
  })
  it('refuses sold-out dishes, changed prices and bad input', () => {
    const s = open()
    expect(() => run(run(s, 'owner', { type: 'soldOut', dishId: 0, value: true }), 'guest', place('a', { 0: 1 }, 210))).toThrow('sold out')
    expect(() => run(run(s, 'owner', price(0, 220)), 'guest', place('a', { 0: 1 }, 210))).toThrow('price')
    for (const qty of [0, -1, 1.5, 100]) expect(() => run(s, 'guest', place('a', { 0: qty }, 210 * qty))).toThrow('quantity')
    expect(() => run(s, 'guest', place('a', {}, 0))).toThrow('empty')
    expect(() => run(s, 'guest', place('a', { 999: 1 }, 0))).toThrow('menu')
    expect(() => run(s, 'guest', place('a', { 0: 1 }, 210, { table: 13 }))).toThrow('table')
  })
  it('caps open orders per table', () => {
    let s = open()
    for (let i = 0; i < 15; i++) s = run(s, 'guest', place(`o${i}`, { 2: 1 }, 35))
    expect(() => run(s, 'guest', place('last', { 2: 1 }, 35))).toThrow('too many')
  })
})

describe('staff actions', () => {
  const one = run(open(), 'guest', place('a', { 0: 1 }, 210))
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
    const s = run(one, 'owner', price(0, 999))
    expect(ordersTotal(s.orders)).toBe(210)
  })
  it('limits each role to its own actions', () => {
    expect(() => run(one, 'guest', { type: 'reset' })).toThrow('cannot')
    expect(() => run(one, 'kitchen', settle(['a']))).toThrow('cannot')
    expect(() => run(one, 'waiter', { type: 'advance', id: 'a', from: 0 })).toThrow('kitchen')
  })
})

it('keeps one call per kind per table', () => {
  let s = run(open(), 'guest', { type: 'call', id: '1', table: 7, kind: 'Bill' })
  s = run(s, 'guest', { type: 'call', id: '2', table: 7, kind: 'Bill' })
  s = run(s, 'guest', { type: 'call', id: '3', table: 7, kind: 'Waiter' })
  expect(s.calls.map((c) => c.id)).toEqual(['1', '3'])
})

it('merges the same dish across orders', () => {
  let s = run(open(), 'guest', place('a', { 0: 1 }, 210))
  s = run(s, 'guest', place('b', { 0: 2, 2: 1 }, 455))
  expect(mergeLines(s.orders).map((l) => [l.name, l.qty])).toEqual([['Tandoori Platter', 3], ['Laccha Paratha', 1]])
})

it('reset and sample invalidate carts open in other tabs', () => {
  const s = run(open(), 'owner', { type: 'sample' })
  expect(s.bills.length).toBeGreaterThan(30)
  expect(new Set(s.orders.map((o) => o.no)).size).toBe(s.orders.length)
  expect(run(s, 'owner', { type: 'reset' }).sessions[7]).toBe(2)
})

it('counts days in Indian time', () => {
  expect(dayOf(Date.UTC(2026, 11, 26, 18, 30))).toBe(dayOf(Date.UTC(2026, 11, 26, 18, 29)) + 1)
})

describe('phone ordering switch', () => {
  it('is off to begin with and stops guests, not waiters', () => {
    expect(() => run(fresh(), 'guest', place('a', { 0: 1 }, 210))).toThrow('off')
    expect(() => run(fresh(), 'guest', { type: 'call', id: '1', table: 7, kind: 'Bill' })).toThrow('off')
    expect(run(fresh(), 'waiter', place('a', { 0: 1 }, 210, { by: 'Asha' })).orders[0].by).toBe('Asha')
  })
})

describe('daily order limit', () => {
  const at = (count: number, plan: State['plan'] = 'starter') => ({ ...open(), plan, daily: { day: dayOf(NOW), count } })
  it('takes order 1,000 and refuses 1,001', () => {
    const s = run(at(999), 'waiter', place('a', { 0: 1 }, 210))
    expect(ordersToday(s, NOW)).toBe(1000)
    expect(() => run(s, 'waiter', place('b', { 0: 1 }, 210))).toThrow('limit')
    expect(run(s, 'waiter', place('a', { 0: 1 }, 210))).toBe(s)
  })
  it('starts again the next Indian day', () => {
    const next = apply(at(1000), 'waiter', place('b', { 0: 1 }, 210), NOW + 86_400_000)
    expect(next.daily.count).toBe(1)
  })
  it('follows the plan', () => {
    expect(run(at(1999, 'growth'), 'waiter', place('b', { 0: 1 }, 210)).daily.count).toBe(2000)
    expect(() => run(at(2000, 'growth'), 'waiter', place('b', { 0: 1 }, 210))).toThrow('limit')
    expect(run(at(9000, 'unlimited'), 'waiter', place('b', { 0: 1 }, 210)).daily.count).toBe(9001)
  })
  it('lets the owner request a plan but not turn it on', () => {
    const s = run(open(), 'owner', { type: 'planRequest', plan: 'growth' })
    expect(s).toMatchObject({ plan: 'starter', planRequest: 'growth' })
    expect(() => run(s, 'owner', { type: 'planActivate', plan: 'growth' } as never)).toThrow('cannot')
  })
})

describe('changing many prices', () => {
  const bulk = (change: object): Action => ({
    type: 'bulkPrice', change: { direction: 'less', unit: 'percent', value: 20, category: 'All', ...change },
  })
  it('takes 20% off everything and can be undone', () => {
    const s = run(open(), 'owner', bulk({}))
    expect([s.menu[0].price, s.menu[2].price, s.menu[3].price]).toEqual([168, 28, 16])
    expect(run(s, 'owner', { type: 'undoPrices' }).menu).toEqual(fresh().menu)
  })
  it('changes one category by an amount', () => {
    const s = run(open(), 'owner', bulk({ unit: 'rupees', value: 10, direction: 'more', category: BREADS }))
    expect([s.menu[0].price, s.menu[2].price]).toEqual([210, 45])
  })
  it('refuses prices below one rupee', () => {
    expect(() => run(open(), 'owner', bulk({ unit: 'rupees', value: 20 }))).toThrow('would become')
    for (const value of [0, -5, 1.5, 91]) expect(() => run(open(), 'owner', bulk({ value }))).toThrow('whole number')
  })
})

describe('menu editing', () => {
  const dish = { name: 'Masala Chai', price: 15, veg: true, category: BREADS }
  it('never reuses the id of a removed dish', () => {
    let s = run(open(), 'owner', { type: 'dishAdd', dish })
    const { id } = s.menu.at(-1)!
    s = run(s, 'owner', { type: 'dishRemove', dishId: id })
    expect(() => run(s, 'guest', place('a', { [id]: 1 }, 15))).toThrow('menu')
    s = run(s, 'owner', { type: 'dishAdd', dish })
    expect(s.menu.at(-1)!.id).toBe(id + 1)
  })
  it('refuses duplicates and bad prices', () => {
    expect(() => run(open(), 'owner', { type: 'dishAdd', dish: { ...dish, name: 'mutton handi' } })).toThrow('already')
    expect(() => run(open(), 'owner', { type: 'dishAdd', dish: { ...dish, price: 0 } })).toThrow('price')
  })
})

describe('bill totals', () => {
  const s = serve(run(open(), 'guest', place('a', { 0: 1 }, 210)), 'a')
  it('takes the discount first, then adds tax', () => {
    const taxed = run(s, 'owner', { type: 'settings', patch: { taxPercent: 5 } })
    expect(run(taxed, 'owner', settle(['a'], 210, 10)).bills[0]).toMatchObject({ subtotal: 210, discount: 10, tax: 10, amount: 210 })
    expect(() => run(taxed, 'owner', settle(['a'], 210))).toThrow('changed')
  })
  it('refuses a discount above the bill', () => {
    expect(() => run(s, 'owner', settle(['a'], -10, 220))).toThrow('discount')
  })
})

describe('settings and data', () => {
  it('will not remove a table that has an open bill', () => {
    const s = run(open(), 'guest', place('a', { 0: 1 }, 210))
    expect(() => run(s, 'owner', { type: 'settings', patch: { tables: 6 } })).toThrow('Table 7')
  })
  it('keeps menu, staff and plan when orders are cleared', () => {
    let s = run(open(), 'owner', price(0, 250))
    s = run(s, 'owner', { type: 'staffSave', staff: { id: 'x', name: 'Asha', role: 'waiter', pin: 'h', active: true } })
    s = run(run(s, 'owner', { type: 'sample' }), 'owner', { type: 'reset' })
    expect(s).toMatchObject({ demo: false, bills: [], orders: [], daily: { count: 0 } })
    expect([s.menu[0].price, s.staff.length]).toEqual([250, 1])
  })
  it('never loads demo data over real orders', () => {
    const s = run(open(), 'guest', place('a', { 0: 1 }, 210))
    expect(() => run(s, 'owner', { type: 'sample' })).toThrow('real orders')
  })
  it('accepts only known settings of the right kind', () => {
    for (const patch of [{ evil: 1 }, { taxPercent: '5' }, { address: 'x'.repeat(201) }])
      expect(() => run(open(), 'owner', { type: 'settings', patch: patch as never })).toThrow('not valid')
  })
  it('joins later orders into the one bill for the table', () => {
    let s = run(open(), 'waiter', place('a', { 0: 1 }, 210))
    for (const from of [0, 1, 2] as const) s = run(s, 'kitchen', { type: 'advance', id: 'a', from })
    s = run(s, 'waiter', place('b', { 0: 2 }, 420))
    const settle = { type: 'settle', id: 'x', table: s.orders[0].table, orderIds: ['a', 'b'], method: 'Cash', discount: 0, total: 630 } as const
    expect(() => run(s, 'owner', { ...settle, orderIds: ['a'], total: 210 })).toThrow()
    for (const from of [0, 1, 2] as const) s = run(s, 'kitchen', { type: 'advance', id: 'b', from })
    s = run(s, 'owner', settle as never)
    expect([s.bills.length, s.bills[0].amount, s.bills[0].orders.length, s.orders.length]).toEqual([1, 630, 2, 0])
  })
})

describe('half and full plates', () => {
  const both = place('a', { 1: 1, '1h': 2 }, 850)
  it('bills each size at its own price and names it for the kitchen', () => {
    const s = run(open(), 'guest', both)
    expect(s.orders[0].lines.map((l) => [l.name, l.price, l.qty])).toEqual([['Mutton Handi (Half)', 250, 2], ['Mutton Handi (Full)', 350, 1]])
    expect(mergeLines([...s.orders, ...s.orders]).map((l) => l.qty)).toEqual([4, 2])
  })
  it('refuses a half plate of a dish without one, and odd keys', () => {
    for (const key of ['0h', '01', '1hh', 'h', ' 1']) expect(() => run(open(), 'guest', place('a', { [key]: 1 }, 0))).toThrow('menu')
  })
  it('changes, undoes and drops the half price', () => {
    const cut = { type: 'bulkPrice', change: { direction: 'less', unit: 'percent', value: 20, category: 'All' } } as const
    const s = run(open(), 'owner', cut)
    expect(s.menu[1]).toMatchObject({ price: 280, half: 200 })
    expect(run(s, 'owner', { type: 'undoPrices' }).menu).toEqual(dishes)
    const full = run(open(), 'owner', { type: 'dishEdit', dishId: 1, dish: { ...dishes[1], half: undefined } })
    expect(cartLines(full.menu, { 1: 1, '1h': 1 }).map((l) => l.name)).toEqual(['Mutton Handi'])
    for (const half of [350, -1, 1.5]) expect(() => run(open(), 'owner', { type: 'dishEdit', dishId: 1, dish: { ...dishes[1], half } })).toThrow('half')
  })
  it('takes catering from a waiter only', () => {
    expect(() => run(open(), 'guest', place('a', { 4: 1 }, 1050))).toThrow('catering')
    expect(run(open(), 'waiter', place('a', { 4: 1 }, 1050)).orders).toHaveLength(1)
  })
})

it('has the whole printed card and the drinks', () => {
  const menu = seedMenu()
  const count = (c: string) => menu.filter((d) => d.category === c).length
  expect(CATEGORIES.map(count)).toEqual([17, 11, 15, 19, 4, 20, 8, 4, 4, 6, 11, 10, 9, 11, 8, 12, 8, 9, 10, 7, 3, 4, 5])
  expect(new Set(menu.map((d) => d.name.toLowerCase())).size).toBe(menu.length)
  expect(menu.every((d) => d.name.length <= 60 && d.price > (d.half ?? 0))).toBe(true)
  expect(menu.filter((d) => /^(Leg|Anda|Butter C|Paneer T)/.test(d.name)).map((d) => d.veg && d.name).filter(Boolean)).toEqual([
    'Paneer Tawa Pulao', 'Paneer Tikka Masala', 'Butter Chapati', 'Paneer Tikka Biryani (1 kg)',
  ])
})

describe('Swiggy and Zomato orders', () => {
  const online = { app: 'Swiggy', ref: '48213', amount: 260 } as const
  const add = (id: string, extra = {}) => place(id, { 0: 1 }, 210, { table: 0, online: { ...online, ...extra } })
  it('closes itself at the online amount when the rider takes it', () => {
    let s = run(open(), 'waiter', add('a'))
    for (const from of [0, 1] as const) s = run(s, 'kitchen', { type: 'advance', id: 'a', from })
    expect(s.bills).toEqual([])
    s = run(s, 'waiter', { type: 'advance', id: 'a', from: 2 })
    expect(s.orders).toEqual([])
    expect(s.bills[0]).toMatchObject({ no: 1, table: 0, subtotal: 260, amount: 260, method: 'Swiggy', orders: [{ status: 3, online }] })
    expect(s.nextBill).toBe(2)
    expect(run(s, 'waiter', add('a'))).toBe(s)
  })
  it('refuses the same number twice, but not on the other app', () => {
    const s = run(open(), 'waiter', add('a'))
    expect(() => run(s, 'waiter', add('b'))).toThrow('already added')
    expect(run(s, 'waiter', add('b', { app: 'Zomato' })).orders).toHaveLength(2)
  })
  it('refuses guests, bad details and paying it like a table', () => {
    expect(() => run(open(), 'guest', add('a'))).toThrow('waiter')
    for (const bad of [{ app: 'Cash' }, { ref: '' }, { ref: 'a,b' }, { ref: 5 }, { amount: 0 }, { amount: 1.5 }]) expect(() => run(open(), 'waiter', add('a', bad))).toThrow()
    expect(() => run(open(), 'waiter', place('a', { 0: 1 }, 210, { table: 0 }))).toThrow('table')
    expect(() => run(open(), 'waiter', place('a', { 0: 1 }, 210, { online }))).toThrow('table')
    expect(() => run(run(open(), 'waiter', add('a')), 'owner', { ...settle(['a']), table: 0 } as Action)).toThrow('no open bill')
  })
})

describe('counter sales', () => {
  const sale = (extra = {}): Action => ({ type: 'counter', id: 'c1', cart: { '1h': 2, 2: 1 }, note: 'Rahul', method: 'Cash', discount: 35, total: 500, ...extra })
  it('are ordered, paid and closed in one step', () => {
    const s = run(fresh(), 'owner', sale())
    expect(s.orders).toEqual([])
    expect(s.bills[0]).toMatchObject({ no: 1, table: 0, subtotal: 535, discount: 35, amount: 500, method: 'Cash' })
    expect(s.bills[0].orders[0]).toMatchObject({ table: 0, by: 'Counter', note: 'Rahul', status: 3 })
    expect([s.nextBill, s.nextOrder, ordersToday(s, NOW)]).toEqual([2, 102, 1])
    expect(run(s, 'owner', sale())).toBe(s)
  })
  it('never reach the kitchen, even from an app that still asks for it', () => {
    const s = run(fresh(), 'owner', sale({ kitchen: true }))
    expect(s.orders).toEqual([])
    expect(changes(fresh(), s, 'counter').orders).toMatchObject([{ id: 'c1', status: 3, billId: 'c1' }])
  })
  it('refuse a wrong total, a sold-out dish, an unknown payment and other roles', () => {
    expect(() => run(fresh(), 'owner', sale({ total: 499 }))).toThrow('The bill changed')
    expect(() => run(fresh(), 'owner', sale({ method: 'Swiggy' }))).toThrow('how they paid')
    expect(() => run(fresh(), 'owner', sale({ cart: {} }))).toThrow('empty')
    expect(() => run(run(fresh(), 'owner', { type: 'soldOut', dishId: 2, value: true }), 'owner', sale())).toThrow('sold out')
    for (const role of ['guest', 'waiter', 'kitchen'] as Role[]) expect(() => run(fresh(), role, sale())).toThrow('cannot do that')
  })
})

describe('counter orders', () => {
  const order = (id: string, extra = {}) => ({ type: 'place', id, table: 0, session: 0, cart: { 2: 1 }, note: 'Rahul', total: 35, ...extra }) as Action
  const pay = (id: string, extra = {}) => ({ type: 'settle', id: `bill-${id}`, table: 0, orderIds: [id], method: 'UPI', discount: 0, total: 35, ...extra }) as Action
  const cook = (s: State, id: string) => ([0, 1] as Status[]).reduce((n, from) => run(n, 'kitchen', { type: 'advance', id, from }), s)
  it('go to the kitchen first and are paid once ready, each on its own bill', () => {
    let s = run(run(open(), 'owner', order('c1')), 'owner', order('c2'))
    s = run(s, 'waiter', place('a', { 0: 1 }, 210))
    expect(s.bills).toEqual([])
    expect(s.orders[0]).toMatchObject({ table: 0, by: 'Counter', source: 'Waiter', status: 0, note: 'Rahul' })
    expect(openBills(s.orders).map((g) => g.map((o) => o.id))).toEqual([['a'], ['c1'], ['c2']])
    expect(() => run(s, 'owner', pay('c1'))).toThrow('not marked this ready')
    s = cook(s, 'c1')
    const paid = run(s, 'owner', pay('c1'))
    expect(paid.orders.map((o) => o.id)).toEqual(['c2', 'a'])
    expect(paid.bills).toMatchObject([{ table: 0, amount: 35, method: 'UPI', orders: [{ id: 'c1', status: 3 }] }])
    expect(paid.sessions).toBe(s.sessions)
    expect(run(paid, 'owner', pay('c1'))).toBe(paid)
    expect(run(paid, 'owner', order('c1'))).toBe(paid)
    expect(changes(s, paid, 'settle')).toMatchObject({ orders: [{ id: 'c1', status: 3, billId: 'bill-c1' }], ordersGone: [] })
  })
  it('cannot be placed by a guest or waiter, or settled as someone else’s', () => {
    for (const role of ['guest', 'waiter'] as Role[]) expect(() => run(open(), role, order('c1'))).toThrow('Unknown table')
    expect(() => run(open(), 'owner', order('c1', { table: 7 }))).toThrow('Unknown table')
    const s = cook(run(run(open(), 'owner', order('c1')), 'owner', order('c2')), 'c1')
    expect(() => run(s, 'owner', pay('c1', { orderIds: ['c1', 'c2'], total: 70 }))).toThrow('The bill changed')
    expect(() => run(s, 'owner', pay('nope'))).toThrow('no open bill')
  })
})

describe('correcting a bill', () => {
  const paid = () => {
    let s = serve(serve(run(run(fresh(), 'waiter', place('a', { 0: 1, 2: 2 }, 280)), 'waiter', place('b', { 3: 1 }, 20)), 'a'), 'b')
    s = run(s, 'owner', settle(['a', 'b'], 300))
    return s
  }
  const fix = (extra = {}): Action => ({ type: 'billFix', id: 'new', old: 'bill', qty: [1, 1, 0], method: 'Cash', discount: 5, total: 240, reason: 'Wrong quantity', ...extra })
  it('cancels the old bill and makes a new one for the same day', () => {
    const before = paid()
    const s = apply(before, 'owner', fix(), NOW + 86_400_000)
    expect(s.bills).toMatchObject([
      { id: 'bill', amount: 300, cancelled: { reason: 'Wrong quantity', by: 2 } },
      { id: 'new', no: 2, table: 7, amount: 240, method: 'Cash', paidAt: NOW, replaces: 1 },
    ])
    expect(mergeLines(s.bills[1].orders).map((l) => [l.dishId, l.qty])).toEqual([[0, 1], [2, 1]])
    expect(run(s, 'owner', fix())).toBe(s)
    expect(new Set([...before.bills[0].orders, ...s.bills[1].orders].map((o) => o.no)).size).toBe(3)
    expect(() => run(s, 'owner', fix({ id: 'again' }))).toThrow('already cancelled')
  })
  it('refuses an empty bill, a wrong total, no reason and other roles', () => {
    expect(() => run(paid(), 'owner', fix({ qty: [0, 0, 0] }))).toThrow('Nothing is left')
    expect(() => run(paid(), 'owner', fix({ qty: [1] }))).toThrow('quantity')
    expect(() => run(paid(), 'owner', fix({ total: 1 }))).toThrow('changed')
    expect(() => run(paid(), 'owner', fix({ reason: ' ' }))).toThrow('reason')
    for (const role of ['guest', 'waiter', 'kitchen'] as Role[]) expect(() => run(paid(), role, fix())).toThrow('cannot do that')
  })
})

describe('catering bookings', () => {
  const book = (extra = {}): Action => ({
    type: 'bookSave', id: 'k', name: 'Rahul', phone: '98200 00000', due: NOW + 5 * 86_400_000, cart: { 4: 3, 2: 120 }, note: '', discount: 350,
    total: 7000, advance: 2000, method: 'Cash', ...extra,
  })
  const pay = (id: string, amount: number, method = 'UPI') => ({ id, amount, method }) as PayInput
  it('take an advance, part payments and the balance, then become one bill', () => {
    let s = run(fresh(), 'owner', book())
    expect(balanceOf(s.bookings[0])).toBe(5000)
    expect(s.bills).toEqual([])
    s = run(s, 'owner', { type: 'bookPay', id: 'k', pay: pay('p1', 1000) })
    expect(run(s, 'owner', { type: 'bookPay', id: 'k', pay: pay('p1', 1000) })).toBe(s)
    expect(() => run(s, 'owner', { type: 'bookPay', id: 'k', pay: pay('p2', 4001) })).toThrow('more than')
    expect(() => run(s, 'owner', { type: 'bookDone', id: 'k' })).toThrow('full balance')
    const done = run(s, 'owner', { type: 'bookDone', id: 'k', pay: pay('p3', 4000) })
    expect(done.bills[0]).toMatchObject({ id: 'k', amount: 7000, method: 'Mixed', booking: { name: 'Rahul', payments: [{ amount: 2000 }, { amount: 1000 }, { amount: 4000 }] } })
    expect(done.bookings[0].status).toBe('done')
    expect(run(done, 'owner', { type: 'bookDone', id: 'k', pay: pay('p3', 4000) })).toBe(done)
    expect(() => run(done, 'owner', { type: 'billFix', id: 'x', old: 'k', qty: [1, 1], method: 'Cash', discount: 0, total: 1, reason: 'r' })).toThrow('only be cancelled')
  })
  it('keep the booked price when the menu changes', () => {
    const s = run(run(fresh(), 'owner', book()), 'owner', price(4, 2000))
    const next = run(s, 'owner', book({ cart: { 4: 4, 2: 120 }, total: 8050, advance: 0 }))
    expect(next.bookings[0]).toMatchObject({ amount: 8050, payments: [{ amount: 2000 }] })
    expect(() => run(s, 'owner', book({ cart: { 2: 10 }, discount: 0, total: 350 }))).toThrow('already paid')
  })
  it('give back all or part when cancelled', () => {
    const s = run(fresh(), 'owner', book())
    const c = run(s, 'owner', { type: 'bookCancel', id: 'k', reason: 'Customer cancelled', refund: 1500, method: 'Cash' })
    expect([paidSoFar(c.bookings[0]), c.bookings[0].status]).toEqual([500, 'cancelled'])
    expect(() => run(s, 'owner', { type: 'bookCancel', id: 'k', reason: 'x', refund: 2001, method: 'Cash' })).toThrow('more than was paid')
    expect(() => run(c, 'owner', { type: 'bookPay', id: 'k', pay: pay('p', 1) })).toThrow('closed')
  })
  it('refuse bad details', () => {
    expect(() => run(fresh(), 'owner', book({ name: ' ' }))).toThrow('name')
    expect(() => run(fresh(), 'owner', book({ phone: 'abc' }))).toThrow('phone')
    expect(() => run(fresh(), 'owner', book({ due: NOW - 3 * 86_400_000 }))).toThrow('date')
    expect(() => run(fresh(), 'owner', book({ due: NaN }))).toThrow('date')
    expect(() => run(fresh(), 'owner', book({ advance: 7001 }))).toThrow('more than')
    expect(() => run(fresh(), 'owner', book({ method: undefined }))).toThrow('how they paid')
    expect(() => run(fresh(), 'waiter', book())).toThrow('cannot do that')
  })
})
