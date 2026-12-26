import type { Bill, Line, Order, State, Status } from './types'

const MIN = 60_000
const DAY = 86_400_000

/** Made-up orders for trying out the screens. The same every time apart from dates. */
export function sampleState(base: State, now: number): State {
  let seed = 7
  const rand = (n: number) => (seed = (seed * 16807) % 2147483647) % n
  const favourites = [0, 0, 0, 32, 32, 1, 30, 27, 13, 17, 5, 37]
  const breads = [2, 22, 22, 23, 26]
  const lines = (): Line[] => {
    const cart = new Map<number, number>()
    const add = (id: number, qty: number) => cart.set(id, (cart.get(id) ?? 0) + qty)
    for (let i = 0; i < 1 + rand(3); i++) add(favourites[rand(favourites.length)], 1 + rand(2))
    add(breads[rand(breads.length)], 2 + rand(4))
    return [...cart].map(([id, qty]) => ({ dishId: id, name: base.menu[id].name, price: base.menu[id].price, qty }))
  }
  let no = base.nextOrder
  const make = (table: number, status: Status, placedAt: number, note = ''): Order => ({
    id: `sample-${no}`,
    no: no++,
    table,
    lines: lines(),
    note,
    source: rand(3) ? 'Customer' : 'Waiter',
    status,
    placedAt,
  })
  const bills: Bill[] = []
  for (let day = 6; day >= 0; day--) {
    const count = 6 + rand(6)
    for (let i = count; i > 0; i--) {
      const paidAt = now - day * DAY - i * 9 * MIN
      const order = make(1 + rand(12), 3, paidAt - 45 * MIN)
      bills.push({
        id: `sample-bill-${bills.length + 1}`,
        no: bills.length + 1,
        table: order.table,
        orders: [order],
        amount: order.lines.reduce((n, l) => n + l.price * l.qty, 0),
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
  ]
  return {
    ...base,
    bills,
    orders,
    calls: [{ id: 'sample-call', table: 9, kind: 'Bill', at: now - 2 * MIN }],
    nextOrder: no,
    nextBill: bills.length + 1,
  }
}
