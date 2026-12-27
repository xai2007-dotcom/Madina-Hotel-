export type Role = 'guest' | 'waiter' | 'kitchen' | 'owner'
/** One of CATEGORIES in menu.ts. */
export type Category = string
export type OnlineApp = 'Swiggy' | 'Zomato'
/** Swiggy and Zomato collect the money themselves and pay the hotel later. */
export type PayMethod = 'Cash' | 'UPI' | 'Card' | OnlineApp
export type CallKind = 'Waiter' | 'Bill'
/** 0 received, 1 preparing, 2 ready, 3 served */
export type Status = 0 | 1 | 2 | 3

export interface Dish {
  id: number
  name: string
  /** Price of the full plate. */
  price: number
  /** Price of a half plate, for dishes sold that way. */
  half?: number
  veg: boolean
  category: Category
  soldOut: boolean
  photo?: string
}
/** The name says Half or Full where a dish has both. Name and price are copied at order time, so later menu edits never change a bill. */
export interface Line {
  dishId: number
  half?: true
  name: string
  price: number
  qty: number
}
/** A delivery order, typed in from the Swiggy or Zomato tablet. */
export interface Online {
  app: OnlineApp
  /** Their order number, which the rider gives. */
  ref: string
  /** The bill on their app. Prices there can differ from the menu here. */
  amount: number
}
export interface Order {
  id: string
  no: number
  /** 0 for a counter sale or an online order. */
  table: number
  online?: Online
  lines: Line[]
  note: string
  source: 'Customer' | 'Waiter'
  /** Name of the waiter who sent it. */
  by?: string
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
  subtotal: number
  discount: number
  tax: number
  /** What was collected: subtotal - discount + tax. */
  amount: number
  method: PayMethod
  paidAt: number
}
export interface Staff {
  id: string
  name: string
  role: 'waiter' | 'kitchen'
  /** Hashed on the server and never sent back. Empty in the app unless the owner is setting a new one. */
  pin: string
  active: boolean
}
export interface Settings {
  /** Customers can order from their own phone. */
  qrOrdering: boolean
  tables: number
  taxPercent: number
  address: string
  phone: string
  gstin: string
  upiId: string
  receiptNote: string
}
export type PlanId = 'starter' | 'growth' | 'unlimited'
export interface State {
  menu: Dish[]
  orders: Order[]
  calls: Call[]
  bills: Bill[]
  nextOrder: number
  nextBill: number
  nextDish: number
  /** Goes up when a table's bill is closed, so an old cart cannot land on the next guests. */
  sessions: Record<number, number>
  settings: Settings
  staff: Staff[]
  plan: PlanId
  planRequest?: PlanId
  /** Orders placed on one Indian calendar day, for the plan limit. */
  daily: { day: number; count: number }
  /** Prices before the last change to many dishes at once. */
  undoPrices?: Record<string, number>
  /** The orders and bills are made up. */
  demo: boolean
}
/** Quantity by dish id. A half plate's key ends in h: { 12: 1, '12h': 2 }. */
export type Cart = Record<string, number>
export type DishInput = Pick<Dish, 'name' | 'price' | 'half' | 'veg' | 'category'>

export type Action =
  | { type: 'place'; id: string; table: number; cart: Cart; note: string; session: number; total: number; by?: string; online?: Online }
  /** Food sold at the counter to take away: ordered, paid and closed in one step. */
  | { type: 'counter'; id: string; cart: Cart; note: string; method: PayMethod; discount: number; total: number }
  | { type: 'call'; id: string; table: number; kind: CallKind }
  | { type: 'resolveCall'; id: string }
  | { type: 'advance'; id: string; from: Status }
  | { type: 'cancel'; id: string }
  | { type: 'settle'; id: string; table: number; orderIds: string[]; method: PayMethod; discount: number; total: number }
  | { type: 'soldOut'; dishId: number; value: boolean }
  | { type: 'dishAdd'; dish: DishInput }
  | { type: 'dishEdit'; dishId: number; dish: DishInput }
  | { type: 'dishRemove'; dishId: number }
  | { type: 'bulkPrice'; change: PriceChange }
  | { type: 'undoPrices' }
  | { type: 'settings'; patch: Partial<Settings> }
  | { type: 'staffSave'; staff: Staff }
  | { type: 'staffRemove'; id: string }
  | { type: 'planRequest'; plan?: PlanId }
  | { type: 'reset' }
  | { type: 'sample' }

export interface PriceChange {
  direction: 'less' | 'more'
  unit: 'percent' | 'rupees'
  value: number
  category: Category | 'All'
}
