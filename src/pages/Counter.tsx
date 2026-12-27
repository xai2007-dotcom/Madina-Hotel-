import { Check, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { brand } from '../brand'
import { cartKey, counterOrders, MAX_NOTE } from '../lib/engine'
import { money, plural } from '../lib/format'
import { ask, dishText } from '../lib/lang'
import { billSlip } from '../lib/slip'
import { getBills, useHotel } from '../lib/store'
import type { Bill, PayMethod } from '../lib/types'
import type { useDraft } from '../ui/CartPanel'
import { Sheet, StatusTag, Switch, useAct } from '../ui/common'
import { MenuList, Stepper } from '../ui/MenuList'
import { Payment, PrintSlip } from '../ui/Payment'
import { Bookings, type BookingForm } from './Bookings'

const KITCHEN = `${brand.id}:counter-kitchen`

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

/** Food sold to take away: pick from the menu, take the money, and the kitchen gets it. */
function Sale({ d }: { d: ReturnType<typeof useDraft> }) {
  const { menu, settings, demo } = useHotel()
  const { act, busy } = useAct('owner')
  const [paying, setPaying] = useState(false)
  const [kitchen, setKitchen] = useState(() => localStorage.getItem(KITCHEN) !== 'off')
  const [done, setDone] = useState<{ amount: number; method: PayMethod; kitchen: boolean; bill?: Bill }>()
  // The same sale keeps its id, so trying again after a lost connection cannot record it twice.
  const attempt = useRef({ sale: '', id: '' })
  const pay = async (method: PayMethod, discount: number, total: number) => {
    const sale = { cart: Object.fromEntries(d.lines.map((l) => [cartKey(l), l.qty])), note: d.draft.note, method, discount, total, kitchen }
    const key = JSON.stringify(sale)
    if (attempt.current.sale !== key) attempt.current = { sale: key, id: crypto.randomUUID() }
    const { id } = attempt.current
    if (!(await act({ type: 'counter', id, ...sale }))) return
    attempt.current = { sale: '', id: '' }
    d.clear()
    setPaying(false)
    setDone({ amount: total, method, kitchen })
    // Only for the print button. The sale is saved even if this fails.
    const bill = await getBills(null, 10).then((list) => list.find((b) => b.id === id), () => undefined)
    setDone((now) => now && { ...now, bill })
  }
  return (
    <>
      <InKitchen />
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
          <div className="row">
            <span><b>Send to the kitchen</b><br /><small className="muted">Turn off for food that is ready.</small></span>
            <Switch label="Send to the kitchen" on={kitchen} disabled={busy} onChange={(on) => {
              setKitchen(on)
              localStorage.setItem(KITCHEN, on ? 'on' : 'off')
            }} />
          </div>
          <Payment subtotal={d.total} about="Counter" busy={busy || d.soldOut} onPaid={pay} />
        </Sheet>
      )}
      {done && (
        <Sheet title="Sale saved" onClose={() => setDone(undefined)}>
          <p className="big">{money(done.amount)} by {done.method}</p>
          <p className="muted">{done.kitchen ? 'The order is in the kitchen. The bill is saved in History.' : 'The bill is saved in History.'}</p>
          {done.bill && <PrintSlip slip={() => billSlip(done.bill!, settings, demo)} />}
          <button className="primary" onClick={() => setDone(undefined)}>New sale</button>
        </Sheet>
      )}
    </>
  )
}

/** Paid orders being cooked. The one at the counter hands them over when they are ready. */
function InKitchen() {
  const { orders } = useHotel()
  // Waiters may hand food over, and the owner may do what a waiter can.
  const { act, busy } = useAct('waiter')
  const list = counterOrders(orders)
  if (!list.length) return null
  return (
    <section className="card">
      <h2>In the kitchen</h2>
      <ul className="lines waiting">
        {list.map((o) => (
          <li key={o.id}>
            <span><b>#{o.no}</b> <StatusTag order={o} /><br /><small>{o.lines.map((l) => `${l.qty} × ${dishText(l.name)}`).join(', ')}</small>{o.note && <><br /><small translate="no">{o.note}</small></>}</span>
            {o.status === 2 && (
              <button className="go" disabled={busy} onClick={() => act({ type: 'advance', id: o.id, from: 2 }, `Order #${o.no} handed over.`)}><Check size={18} /> Handed over</button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
