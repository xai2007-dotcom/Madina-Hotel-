import { Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { cartKey } from '../lib/engine'
import { money, plural } from '../lib/format'
import { ask, dishText } from '../lib/lang'
import { useHotel } from '../lib/store'
import type { PayMethod } from '../lib/types'
import { CartPanel, type useDraft } from '../ui/CartPanel'
import { Sheet, useAct } from '../ui/common'
import { MenuList } from '../ui/MenuList'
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

/** Food to take away. The kitchen cooks it first and its bill waits in Bills; what needs no cooking is paid at once. */
function Sale({ d }: { d: ReturnType<typeof useDraft> }) {
  const { menu } = useHotel()
  const { act, busy } = useAct('owner')
  const [review, setReview] = useState(false)
  const [paying, setPaying] = useState(false)
  const [done, setDone] = useState<{ id: string; amount: number; method: PayMethod }>()
  // The same sale keeps its id, so trying again after a lost connection cannot record it twice.
  const attempt = useRef({ sale: '', id: '' })
  const close = () => {
    setReview(false)
    setPaying(false)
  }
  const pay = async (method: PayMethod, discount: number, total: number) => {
    const sale = { cart: Object.fromEntries(d.lines.map((l) => [cartKey(l), l.qty])), note: d.draft.note, method, discount, total }
    const key = JSON.stringify(sale)
    if (attempt.current.sale !== key) attempt.current = { sale: key, id: crypto.randomUUID() }
    const { id } = attempt.current
    if (!(await act({ type: 'counter', id, ...sale }))) return
    attempt.current = { sale: '', id: '' }
    d.clear()
    close()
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
      <p className="muted">Takeaway and parcel orders. They go to the kitchen first, and the bill waits in Bills.</p>
      <MenuList menu={menu} cart={d.draft.cart} setCart={d.setCart} catering />
      {d.count > 0 && (
        <button className="primary dock guest" onClick={() => setReview(true)}>
          {plural(d.count, 'item')} · {money(d.total)}
          <span>Review order</span>
        </button>
      )}
      {review && d.count > 0 && (
        <Sheet title="Counter sale" onClose={close}>
          {paying ? (
            <>
              <ul className="lines">
                {d.lines.map((l) => <li key={l.name}><span><b>{l.qty}</b> × {dishText(l.name)}</span><span>{money(l.price * l.qty)}</span></li>)}
              </ul>
              <Payment subtotal={d.total} about="Counter" busy={busy || d.soldOut} onPaid={pay} />
            </>
          ) : (
            <>
              <CartPanel d={d} label="Send to kitchen" noteLabel="Customer name or note (optional)" onSent={close} />
              <button className="quiet" disabled={d.busy || d.soldOut} onClick={() => setPaying(true)}>Nothing to cook, like a cold drink? Take payment now</button>
            </>
          )}
        </Sheet>
      )}
      {done && <Paid title="Sale saved" {...done} done="New sale" onClose={() => setDone(undefined)} />}
    </>
  )
}
