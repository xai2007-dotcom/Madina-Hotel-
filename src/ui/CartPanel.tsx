import { useRef, useState, type ReactNode } from 'react'
import { cartKey, cartLines, lineCount, linesTotal, MAX_NOTE, sessionOf } from '../lib/engine'
import { money, plural } from '../lib/format'
import { dishText } from '../lib/lang'
import { useHotel } from '../lib/store'
import type { Cart, Online } from '../lib/types'
import { useAct } from './common'
import { Stepper } from './MenuList'

export interface Draft {
  cart: Cart
  note: string
  /** Table session when the first dish was added. */
  session: number
}

/** Cart state for one table, or for the counter with table 0. The order id is kept until the cart changes, so a retry cannot order twice. */
export function useDraft(table: number, role: 'guest' | 'waiter' | 'owner') {
  const hotel = useHotel()
  const session = sessionOf(hotel, table)
  const [draft, setDraft] = useState<Draft>({ cart: {}, note: '', session })
  const id = useRef('')
  const { act, busy } = useAct(role)
  const lines = cartLines(hotel.menu, draft.cart)
  // Dishes the owner removed meanwhile drop out of the cart.
  const cart = Object.fromEntries(lines.map((l) => [cartKey(l), l.qty]))
  const total = linesTotal(lines)
  const closed = lines.length > 0 && draft.session !== session
  const clear = () => {
    id.current = ''
    setDraft({ cart: {}, note: '', session })
  }
  return {
    draft,
    lines,
    total,
    busy,
    closed,
    clear,
    count: lineCount(lines),
    soldOut: lines.some((l) => hotel.menu.find((d) => d.id === l.dishId)?.soldOut),
    setCart(cart: Cart) {
      id.current = ''
      setDraft((d) => ({ ...d, cart, session: Object.keys(d.cart).length ? d.session : session }))
    },
    setNote(note: string) {
      id.current = ''
      setDraft((d) => ({ ...d, note }))
    },
    async send(online?: Online) {
      id.current ||= crypto.randomUUID()
      const ok = await act(
        { type: 'place', id: id.current, table, total, ...draft, cart, online },
        online ? `${online.app} order sent to the kitchen.` : !table ? 'Order sent to the kitchen. The bill waits in Bills.' : `Order sent to the kitchen for table ${table}.`,
      )
      if (ok) clear()
      return ok
    },
  }
}

export function CartPanel({ d, already = 0, label, noteLabel = 'Note for the kitchen', online, missing, children, onSent }: {
  d: ReturnType<typeof useDraft>
  already?: number
  label: string
  noteLabel?: string
  online?: Online
  /** What still has to be filled in before sending. */
  missing?: string
  children?: ReactNode
  onSent: () => void
}) {
  const { menu } = useHotel()
  const dish = (id: number) => menu.find((x) => x.id === id)!
  if (!d.lines.length) return <p className="empty">Nothing here yet. Add dishes from the menu.</p>
  return (
    <>
      <ul className="dishes">
        {d.lines.map((l) => (
          <li className="dish" key={l.name}>
            <div className="grow">
              <b>{dishText(l.name)}</b>
              <span>{dish(l.dishId).soldOut ? 'Sold out. Please remove.' : money(l.price * l.qty)}</span>
            </div>
            <Stepper line={l} soldOut={dish(l.dishId).soldOut} cart={d.draft.cart} setCart={d.setCart} />
          </li>
        ))}
      </ul>
      <label className="field">
        {noteLabel}
        <textarea rows={2} maxLength={MAX_NOTE} placeholder="Less spicy, extra onion" value={d.draft.note} onChange={(e) => d.setNote(e.target.value)} />
      </label>
      {children}
      {already > 0 && (
        <div className="row muted">
          <span>Already ordered</span>
          <span>{money(already)}</span>
        </div>
      )}
      <div className="row total">
        <span>{already ? 'New table total' : plural(d.count, 'item')}</span>
        <b>{money(d.total + already)}</b>
      </div>
      {d.closed ? (
        <>
          <p className="note">This table’s last bill was closed, so this cart is out of date.</p>
          <button className="primary" onClick={d.clear}>Start a new order</button>
        </>
      ) : (
        <button className="primary" disabled={d.busy || d.soldOut || !!missing} onClick={async () => (await d.send(online)) && onSent()}>
          {d.busy ? 'Sending…' : (missing ?? `${label} · ${money(online?.amount ?? d.total)}`)}
        </button>
      )}
    </>
  )
}
