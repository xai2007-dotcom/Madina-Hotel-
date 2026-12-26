export type Role = 'guest' | 'waiter' | 'kitchen' | 'owner'
export type Category = 'Main course' | 'Rice & Biryani' | 'Breads'
export type PayMethod = 'Cash' | 'UPI' | 'Card'
export type CallKind = 'Waiter' | 'Bill'
/** 0 received, 1 preparing, 2 ready, 3 served */
export type Status = 0 | 1 | 2 | 3

export interface Dish {
  id: number
  name: string
  price: number
  veg: boolean
  category: Category
  soldOut: boolean
  photo?: string
}
/** Name and price are copied at order time, so later menu edits never change a bill. */
export interface Line {
  dishId: number
  name: string
  price: number
  qty: number
}
export interface Order {
  id: string
  no: number
  table: number
  lines: Line[]
  note: string
  source: 'Customer' | 'Waiter'
  status: Status
  placedAt: number
}
export interface Call {
  id: string
  table: number
  kind: CallKind
  at: number
}
export interface Bill {
  id: string
  no: number
  table: number
  orders: Order[]
  amount: number
  method: PayMethod
  paidAt: number
}
export interface State {
  menu: Dish[]
  orders: Order[]
  calls: Call[]
  bills: Bill[]
  nextOrder: number
  nextBill: number
  /** Goes up when a table's bill is closed, so an old cart cannot land on the next guests. */
  sessions: Record<number, number>
}
export type Cart = Record<number, number>

export type Action =
  | { type: 'place'; id: string; table: number; cart: Cart; note: string; session: number; total: number }
  | { type: 'call'; id: string; table: number; kind: CallKind }
  | { type: 'resolveCall'; id: string }
  | { type: 'advance'; id: string; from: Status }
  | { type: 'cancel'; id: string }
  | { type: 'settle'; id: string; table: number; orderIds: string[]; method: PayMethod }
  | { type: 'soldOut'; dishId: number; value: boolean }
  | { type: 'price'; dishId: number; value: number }
  | { type: 'reset' }
  | { type: 'sample' }
