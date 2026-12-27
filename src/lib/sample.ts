import { dayOf } from './format.ts'
import { portions } from './engine.ts'
import { seedMenu } from './menu.ts'
import type { Bill, Line, Order, State, Status } from './types.ts'

const MIN = 60_000
const DAY = 86_400_000

/** Made-up orders for trying out the screens. The same every time apart from dates. */
export function sampleState(base: State, now: number): State {
  const menu = seedMenu().flatMap(portions)
  let seed = 7
  const rand = (n: number) => (seed = (seed * 16807) % 2147483647) % n
  const favourites = [
    'Chicken Tandoori Biryani (Full)', 'Chicken Tandoori Biryani (Half)', 'Mutton Biryani (Full)', 'Chicken Tikka Biryani (Full)',
    'Mutton Handi (Half)', 'Butter Chicken (Full)', 'Chicken Kadhai (Half)', 'Paneer Masala (Full)', 'Daal Fry (Half)', 'Chicken Tikka',
  ]
  const breads = ['Tandoori Roti', 'Butter Tandoori Roti', 'Butter Tandoori Naan', 'Laccha Paratha']
  const lines = (): Line[] => {
    const cart = new Map<string, number>()
    const add = (name: string, qty: number) => cart.set(name, (cart.get(name) ?? 0) + qty)
    for (let i = 0; i < 1 + rand(3); i++) add(favourites[rand(favourites.length)], 1 + rand(2))
    add(breads[rand(breads.length)], 2 + rand(4))
    return [...cart].map(([name, qty]) => ({ ...menu.find((l) => l.name === name)!, qty }))
  }
  let no = base.nextOrder
  const make = (table: number, status: Status, placedAt: number, note = ''): Order => ({
    id: `sample-${base.sessions[1]}-${no}`,
    no: no++,
    table,
    lines: lines(),
    note,
    source: 'Waiter',
    by: `Demo waiter ${1 + rand(2)}`,
    status,
    placedAt,
  })
  const bills: Bill[] = []
  for (let day = 6; day >= 0; day--) {
    const count = 6 + rand(6)
    for (let i = count; i > 0; i--) {
      const paidAt = now - day * DAY - i * 9 * MIN
      const order = make(1 + rand(base.settings.tables), 3, paidAt - 45 * MIN)
      const amount = order.lines.reduce((n, l) => n + l.price * l.qty, 0)
      bills.push({
        id: `sample-bill-${bills.length + 1}`,
        no: bills.length + 1,
        table: order.table,
        orders: [order],
        subtotal: amount,
        discount: 0,
        tax: 0,
        amount,
        method: (['Cash', 'UPI', 'UPI', 'Card'] as const)[rand(4)],
        paidAt,
      })
    }
  }
  const orders = [
    make(9, 3, now - 38 * MIN),
    make(3, 2, now - 21 * MIN),
    make(5, 1, now - 13 * MIN, 'Less spicy please'),
    make(11, 1, now - 9 * MIN),
    make(7, 0, now - 3 * MIN, 'Extra onion and lemon'),
    make(3, 0, now - 1 * MIN),
  ].filter((o) => o.table <= base.settings.tables)
  return {
    ...base,
    bills,
    orders,
    calls: base.settings.tables >= 9 ? [{ id: 'sample-call', table: 9, kind: 'Bill', at: now - 2 * MIN }] : [],
    demo: true,
    daily: {
      day: dayOf(now),
      count: [...bills.flatMap((b) => b.orders), ...orders].filter((o) => dayOf(o.placedAt) === dayOf(now)).length,
    },
    nextOrder: no,
    nextBill: bills.length + 1,
  }
}
