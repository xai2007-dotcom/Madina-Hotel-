import { Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { cartKey, MAX_NOTE } from '../lib/engine'
import { money, plural } from '../lib/format'
import { ask, dishText } from '../lib/lang'
import { useHotel } from '../lib/store'
import type { PayMethod } from '../lib/types'
import type { useDraft } from '../ui/CartPanel'
import { Sheet, useAct } from '../ui/common'
import { MenuList, Stepper } from '../ui/MenuList'
import { Paid, Payment } from '../ui/Payment'
import { Bookings, type BookingForm } from './Bookings'

export function Counter({ sale, form, setForm }: {
  sale: ReturnType<typeof useDraft>
  form?: BookingForm
  setForm: (f?: BookingForm) => void
}) {
  const { bookings } = useHotel()
  const [catering, setCatering] = useState(!!form)
  const open = bookings.filter((b) => b.status === 'open').length
  return (
    <>
      <div className="cards modes">
        <button aria-pressed={!catering} onClick={() => setCatering(false)}>Counter sale</button>
        <button aria-pressed={catering} onClick={() => setCatering(true)}>Catering bookings{open > 0 && ` (${open})`}</button>
      </div>
      {catering ? <Bookings form={form} setForm={setForm} /> : <Sale d={sale} />}
    </>
  )
}

/** Food sold to take away: pick from the menu and take the money. It does not go to the kitchen screen. */
function Sale({ d }: { d: ReturnType<typeof useDraft> }) {
  const { menu } = useHotel()
  const { act, busy } = useAct('owner')
  const [paying, setPaying] = useState(false)
  const [done, setDone] = useState<{ id: string; amount: number; method: PayMethod }>()
  // The same sale keeps its id, so trying again after a lost connection cannot record it twice.
  const attempt = useRef({ sale: '', id: '' })
  const pay = async (method: PayMethod, discount: number, total: number) => {
    const sale = { cart: Object.fromEntries(d.lines.map((l) => [cartKey(l), l.qty])), note: d.draft.note, method, discount, total }
    const key = JSON.stringify(sale)
    if (attempt.current.sale !== key) attempt.current = { sale: key, id: crypto.randomUUID() }
    const { id } = attempt.current
    if (!(await act({ type: 'counter', id, ...sale }))) return
    attempt.current = { sale: '', id: '' }
    d.clear()
    setPaying(false)
    setDone({ id, amount: total, method })
  }
  return (
    <>
      <div className="row head">
        <h1 className="page">Counter sale</h1>
        {d.count > 0 && (
          <button className="quiet" onClick={() => ask('Remove every dish from this sale?') && d.clear()}><Trash2 size={18} /> Empty this sale</button>
        )}
      </div>
      <p className="muted">Takeaway and parcel orders. Pick the dishes, take the money, done.</p>
      <MenuList menu={menu} cart={d.draft.cart} setCart={d.setCart} catering />
      {d.count > 0 && (
        <button className="primary dock guest" onClick={() => setPaying(true)}>
          {plural(d.count, 'item')} · {money(d.total)}
          <span>Take payment</span>
        </button>
      )}
      {paying && d.count > 0 && (
        <Sheet title="Counter sale" onClose={() => setPaying(false)}>
          <ul className="dishes">
            {d.lines.map((l) => {
              const soldOut = menu.find((x) => x.id === l.dishId)!.soldOut
              return (
                <li className="dish" key={l.name}>
                  <div className="grow">
                    <b>{dishText(l.name)}</b>
                    <span>{soldOut ? 'Sold out. Please remove.' : money(l.price * l.qty)}</span>
                  </div>
                  <Stepper line={l} soldOut={soldOut} cart={d.draft.cart} setCart={d.setCart} />
                </li>
              )
            })}
          </ul>
          <label className="field">Customer name or note (optional)
            <input maxLength={MAX_NOTE} value={d.draft.note} onChange={(e) => d.setNote(e.target.value)} />
          </label>
          <Payment subtotal={d.total} about="Counter" busy={busy || d.soldOut} onPaid={pay} />
        </Sheet>
      )}
      {done && <Paid title="Sale saved" {...done} done="New sale" onClose={() => setDone(undefined)} />}
    </>
  )
}
