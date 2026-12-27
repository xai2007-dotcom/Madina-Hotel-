import { ArrowLeft, Ban, Check, IndianRupee, Pencil, Phone, Plus } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { balanceOf, billTotals, bookingLines, cartKey, lineCount, linesTotal, MAX_BOOKED, MAX_NOTE, paidSoFar } from '../lib/engine'
import { dayOf, dueTime, fromFields, money, plural, toFields } from '../lib/format'
import { ask, dishText } from '../lib/lang'
import { billSlip, bookingSlip, paidText } from '../lib/slip'
import { getBills, useHotel } from '../lib/store'
import type { Bill, Booking, Cart, PayMethod } from '../lib/types'
import { notify, Sheet, useAct, useNow } from '../ui/common'
import { MenuList } from '../ui/MenuList'
import { Methods, PrintSlip, Totals, UpiCode } from '../ui/Payment'
import { Reason } from './History'

/** A booking being written. Kept by the owner page, so a look at another tab does not lose it. */
export interface BookingForm {
  id: string
  /** Set when an existing booking is being changed. */
  old?: Booking
  cart: Cart
  name: string
  phone: string
  date: string
  time: string
  note: string
  discount: string
  advance: string
  method?: PayMethod
}
const digits = (v: string, most = 6) => v.replace(/\D/g, '').slice(0, most)
const blank = (): BookingForm => ({
  id: crypto.randomUUID(), cart: {}, name: '', phone: '', date: toFields(Date.now() + 86_400_000)[0], time: '12:00', note: '', discount: '', advance: '',
})
const edit = (b: Booking): BookingForm => {
  const [date, time] = toFields(b.due)
  return {
    id: b.id, old: b, cart: Object.fromEntries(b.lines.map((l) => [cartKey(l), l.qty])), name: b.name, phone: b.phone, date, time, note: b.note,
    discount: b.discount ? String(b.discount) : '', advance: '',
  }
}

export function Bookings({ form, setForm }: { form?: BookingForm; setForm: (f?: BookingForm) => void }) {
  const { bookings, settings, demo } = useHotel()
  const today = dayOf(useNow(60_000))
  const [open, setOpen] = useState<{ id: string; how: 'pay' | 'close' | 'cancel' }>()
  const [saved, setSaved] = useState<string>()
  const [closed, setClosed] = useState<Bill>()
  const list = bookings.filter((b) => b.status === 'open').sort((a, b) => a.due - b.due)
  const cancelled = bookings.filter((b) => b.status === 'cancelled').sort((a, b) => b.at - a.at)
  const chosen = list.find((b) => b.id === open?.id)
  const fresh = bookings.find((b) => b.id === saved)
  if (form)
    return <Form form={form} setForm={setForm} onSaved={(id) => { setForm(undefined); setSaved(id); scrollTo(0, 0) }} />
  return (
    <>
      <div className="row head">
        <h1 className="page">Catering bookings</h1>
        <button className="go" onClick={() => { setForm(blank()); scrollTo(0, 0) }}><Plus size={18} /> New booking</button>
      </div>
      {!list.length && <p className="empty">No bookings yet. Take the order, the advance and the delivery date here.</p>}
      <div className="grid">
        {list.map((b) => {
          const left = balanceOf(b)
          const days = dayOf(b.due) - today
          return (
            <section className="card booking" key={b.id}>
              <div className="row">
                <h2 translate="no">{b.name}</h2>
                <span className={`tag ${days < 0 ? 'late' : days < 2 ? 's0' : 's3'}`}>{days < 0 ? 'Late' : days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`}</span>
              </div>
              <p><b>{dueTime(b.due)}</b> <span className="muted">#{b.no}</span></p>
              {b.phone && <a className="tel" href={`tel:${b.phone.replaceAll(' ', '')}`}><Phone size={16} /> {b.phone}</a>}
              <ul className="lines">
                {b.lines.map((l) => <li key={cartKey(l)}><span><b>{l.qty}</b> × {dishText(l.name)}</span><span>{money(l.price * l.qty)}</span></li>)}
              </ul>
              {b.note && <p className="note" translate="no">{b.note}</p>}
              <Totals bill={b} />
              <div className="row"><span>Total</span><b>{money(b.amount)}</b></div>
              {b.payments.map((p) => <div className="row muted" key={p.id}><span>{paidText(p)}</span><span>{money(p.amount)}</span></div>)}
              <div className="row total"><span>{left ? 'Balance to take' : 'Fully paid'}</span><b>{money(left)}</b></div>
              <button className="primary" onClick={() => setOpen({ id: b.id, how: 'close' })}><Check size={18} /> Delivered, make the bill</button>
              <div className="billacts">
                {left > 0 && <button className="quiet" onClick={() => setOpen({ id: b.id, how: 'pay' })}><IndianRupee size={17} /> Take part payment</button>}
                <button className="quiet" onClick={() => { setForm(edit(b)); scrollTo(0, 0) }}><Pencil size={17} /> Change booking</button>
                <button className="quiet" onClick={() => setOpen({ id: b.id, how: 'cancel' })}><Ban size={17} /> Cancel booking</button>
              </div>
              <PrintSlip slip={() => bookingSlip(b, settings)} label="Print booking" />
            </section>
          )
        })}
      </div>
      {cancelled.length > 0 && (
        <details className="card">
          <summary>Cancelled bookings ({cancelled.length})</summary>
          <ul className="lines">
            {cancelled.map((b) => (
              <li key={b.id}>
                <span><b translate="no">{b.name}</b> <small className="muted">#{b.no}, {dueTime(b.due)}</small><br /><small translate="no">{b.reason}</small></span>
                <span>Kept {money(paidSoFar(b))}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {chosen && open!.how === 'pay' && <PartPayment b={chosen} onClose={() => setOpen(undefined)} />}
      {chosen && open!.how === 'close' && <Deliver b={chosen} onClose={() => setOpen(undefined)} onDone={setClosed} />}
      {chosen && open!.how === 'cancel' && <CancelBooking b={chosen} onClose={() => setOpen(undefined)} />}
      {fresh && (
        <Sheet title="Booking saved" onClose={() => setSaved(undefined)}>
          <p><b translate="no">{fresh.name}</b>, {dueTime(fresh.due)}</p>
          <p className="big">Balance {money(balanceOf(fresh))}</p>
          <PrintSlip slip={() => bookingSlip(fresh, settings)} label="Print booking" />
          <button className="primary" onClick={() => setSaved(undefined)}>Done</button>
        </Sheet>
      )}
      {closed && (
        <Sheet title={`Bill ${closed.no} is ready`} onClose={() => setClosed(undefined)}>
          <p className="big">{money(closed.amount)}</p>
          <p className="muted">The bill is saved in History.</p>
          <PrintSlip slip={() => billSlip(closed, settings, demo)} />
          <button className="primary" onClick={() => setClosed(undefined)}>Done</button>
        </Sheet>
      )}
    </>
  )
}

function Form({ form: f, setForm, onSaved }: { form: BookingForm; setForm: (f?: BookingForm) => void; onSaved: (id: string) => void }) {
  const { menu, settings, bookings } = useHotel()
  const { act, busy } = useAct('owner')
  const [details, setDetails] = useState(false)
  const set = (patch: Partial<BookingForm>) => setForm({ ...f, ...patch })
  // Today's sold-out dishes can still be booked for another day.
  const [all] = useState(() => menu.map((d) => ({ ...d, soldOut: false })))
  const old = bookings.find((b) => b.id === f.old?.id) ?? f.old
  const lines = bookingLines(menu, f.cart, old?.lines)
  const subtotal = linesTotal(lines)
  const discount = Number(f.discount)
  const totals = billTotals(subtotal, discount, settings.taxPercent)
  const paid = old ? paidSoFar(old) : Number(f.advance)
  const due = fromFields(f.date, f.time)
  const wrong = !lines.length ? 'Add dishes from the menu'
    : !f.name.trim() ? 'Enter the customer’s name'
    : !Number.isFinite(due) ? 'Choose the delivery date'
    : discount > subtotal ? 'Discount is more than the bill'
    : paid > totals.amount ? (old ? 'The total is less than what is already paid' : 'The advance is more than the total')
    : !old && paid > 0 && !f.method ? 'Choose how they paid' : undefined
  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (wrong) return
    const cart = Object.fromEntries(lines.map((l) => [cartKey(l), l.qty]))
    const { id, name, phone, note, method } = f
    if (await act({ type: 'bookSave', id, name, phone, due, cart, note, discount, total: totals.amount, advance: old ? 0 : paid, method })) onSaved(id)
  }
  const leave = () => (!lines.length || ask('Leave without saving this booking?')) && setForm(undefined)
  return (
    <>
      <div className="row head">
        <button onClick={leave}><ArrowLeft size={18} /> Bookings</button>
        <h1 className="page">{old ? 'Change booking' : 'New booking'}</h1>
      </div>
      <p className="muted">Pick the dishes first. You can type large quantities on the next step.</p>
      <MenuList menu={all} cart={f.cart} setCart={(cart) => set({ cart })} catering cateringFirst max={MAX_BOOKED} />
      {lines.length > 0 && (
        <button className="primary dock guest" onClick={() => setDetails(true)}>
          {plural(lineCount(lines), 'item')} · {money(subtotal)}
          <span>Date and advance</span>
        </button>
      )}
      {details && (
        <Sheet title={old ? 'Change booking' : 'New booking'} onClose={() => setDetails(false)}>
          <form onSubmit={save}>
            <ul className="dishes">
              {lines.map((l) => {
                const key = cartKey(l)
                return (
                  <li className="dish" key={key}>
                    <div className="grow"><b>{dishText(l.name)}</b><span>{money(l.price)} × {l.qty} = {money(l.price * l.qty)}</span></div>
                    <Quantity label={`Quantity of ${l.name}`} value={l.qty} onChange={(qty) => {
                      const cart = { ...f.cart, [key]: qty }
                      if (!qty) delete cart[key]
                      set({ cart })
                    }} />
                  </li>
                )
              })}
            </ul>
            <label className="field">Customer name
              <input required maxLength={60} autoComplete="off" value={f.name} onChange={(e) => set({ name: e.target.value })} />
            </label>
            <label className="field">Phone number (optional)
              <input type="tel" maxLength={19} autoComplete="off" value={f.phone} onChange={(e) => set({ phone: e.target.value.replace(/[^\d+ ]/g, '') })} />
            </label>
            <div className="formrow">
              <label className="field">Delivery date
                <input type="date" required value={f.date} onChange={(e) => set({ date: e.target.value })} />
              </label>
              <label className="field">Time
                <input type="time" required value={f.time} onChange={(e) => set({ time: e.target.value })} />
              </label>
            </div>
            <label className="field">Address or note (optional)
              <input maxLength={MAX_NOTE} value={f.note} onChange={(e) => set({ note: e.target.value })} />
            </label>
            <div className="formrow">
              <label className="field">Discount in ₹
                <input inputMode="numeric" placeholder="0" value={f.discount} onChange={(e) => set({ discount: digits(e.target.value) })} />
              </label>
              {!old && (
                <label className="field">Advance in ₹
                  <input inputMode="numeric" placeholder="0" value={f.advance} onChange={(e) => set({ advance: digits(e.target.value) })} />
                </label>
              )}
            </div>
            {!old && paid > 0 && <Methods value={f.method} onChange={(method) => set({ method })} title="How did they pay the advance?" />}
            {!old && f.method === 'UPI' && paid <= totals.amount && <UpiCode amount={paid} about="Catering" />}
            <Totals bill={totals} taxPercent={settings.taxPercent} />
            <div className="row"><span>Total</span><b>{money(totals.amount)}</b></div>
            {paid > 0 && <div className="row muted"><span>{old ? 'Already paid' : 'Advance'}</span><span>{money(paid)}</span></div>}
            <div className="row total"><span>Balance to pay</span><b>{paid > totals.amount ? '–' : money(totals.amount - paid)}</b></div>
            <button className="primary" disabled={busy || !!wrong}>{wrong ?? 'Save booking'}</button>
          </form>
        </Sheet>
      )}
    </>
  )
}

/** A typed number that may be empty while someone is changing it. */
function Quantity({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  const [text, setText] = useState<string>()
  return (
    <input
      className="qty" inputMode="numeric" aria-label={label} value={text ?? value}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const next = digits(e.target.value, 3)
        setText(next)
        if (Number(next)) onChange(Number(next))
      }}
      onBlur={() => {
        if (text !== undefined && !Number(text)) onChange(0)
        setText(undefined)
      }}
    />
  )
}

/** Keeps one id per amount and method, so trying again after a lost connection cannot take the money twice. */
function usePart() {
  const last = useRef({ key: '', id: '' })
  return (amount: number, method: PayMethod) => {
    const key = `${amount} ${method}`
    if (last.current.key !== key) last.current = { key, id: crypto.randomUUID() }
    return { id: last.current.id, amount, method }
  }
}

function PartPayment({ b, onClose }: { b: Booking; onClose: () => void }) {
  const { act, busy } = useAct('owner')
  const part = usePart()
  const [text, setText] = useState('')
  const [method, setMethod] = useState<PayMethod>()
  const amount = Number(text)
  const left = balanceOf(b)
  return (
    <Sheet title="Take part payment" onClose={onClose}>
      <div className="row"><span translate="no">{b.name}</span><span>Balance {money(left)}</span></div>
      <label className="field">Amount in ₹
        <input inputMode="numeric" value={text} onChange={(e) => setText(digits(e.target.value))} />
      </label>
      <Methods value={method} onChange={setMethod} />
      {method === 'UPI' && amount <= left && <UpiCode amount={amount} about="Catering" />}
      <p className="muted">Check that the money has arrived first. The app only records it.</p>
      <button className="primary" disabled={busy || !amount || amount > left || !method} onClick={async () => (await act({ type: 'bookPay', id: b.id, pay: part(amount, method!) }, `${money(amount)} recorded.`)) && onClose()}>
        {!amount ? 'Enter an amount' : amount > left ? 'That is more than the balance' : method ? `Record ${money(amount)} by ${method}` : 'Choose how they paid'}
      </button>
    </Sheet>
  )
}

function Deliver({ b, onClose, onDone }: { b: Booking; onClose: () => void; onDone: (bill: Bill) => void }) {
  const { act, busy } = useAct('owner')
  const part = usePart()
  const [method, setMethod] = useState<PayMethod>()
  const left = balanceOf(b)
  const close = async () => {
    if (!(await act({ type: 'bookDone', id: b.id, ...(left > 0 && { pay: part(left, method!) }) }))) return
    onClose()
    const bill = await getBills(null, 10).then((list) => list.find((x) => x.id === b.id), () => undefined)
    if (bill) onDone(bill)
    else notify('The bill is saved in History.')
  }
  return (
    <Sheet title="Delivered, make the bill" onClose={onClose}>
      <div className="row"><span translate="no">{b.name}</span><span>{money(b.amount)}</span></div>
      <div className="row total"><span>{left ? 'Balance to take' : 'Fully paid'}</span><b>{money(left)}</b></div>
      {left > 0 && (
        <>
          <Methods value={method} onChange={setMethod} />
          {method === 'UPI' && <UpiCode amount={left} about="Catering" />}
          <p className="muted">Check that the money has arrived first. The app only records it.</p>
        </>
      )}
      <button className="primary" disabled={busy || (left > 0 && !method)} onClick={close}>
        {!left ? 'Make the bill' : method ? `Record ${money(left)} by ${method}` : 'Choose how they paid'}
      </button>
    </Sheet>
  )
}

function CancelBooking({ b, onClose }: { b: Booking; onClose: () => void }) {
  const { act, busy } = useAct('owner')
  const paid = paidSoFar(b)
  const [reason, setReason] = useState('')
  const [text, setText] = useState(String(paid))
  const [method, setMethod] = useState<PayMethod>()
  const refund = Number(text)
  return (
    <Sheet title="Cancel booking" onClose={onClose}>
      <p><b translate="no">{b.name}</b>, {dueTime(b.due)}</p>
      <Reason choices={['Customer cancelled', 'Date changed', 'Made by mistake']} value={reason} onChange={setReason} />
      {paid > 0 && (
        <>
          <label className="field">Money given back in ₹
            <input inputMode="numeric" value={text} onChange={(e) => setText(digits(e.target.value))} />
          </label>
          <p className="muted">They have paid {money(paid)}. What you do not give back stays in your sales.</p>
          {refund > 0 && <Methods value={method} onChange={setMethod} title="How was it given back?" />}
        </>
      )}
      <button
        className="danger"
        disabled={busy || !reason.trim() || refund > paid || (refund > 0 && !method)}
        onClick={async () => (await act({ type: 'bookCancel', id: b.id, reason, refund, method }, 'Booking cancelled.')) && onClose()}
      >
        {!reason.trim() ? 'Write a reason' : refund > paid ? 'That is more than they paid' : refund > 0 && !method ? 'Choose how it was given back' : 'Cancel this booking'}
      </button>
    </Sheet>
  )
}
