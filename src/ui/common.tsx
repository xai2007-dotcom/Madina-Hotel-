import { BellRing, Check, Languages, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { brand } from '../brand'
import { linesTotal, ordersTotal, placeName, RuleError, STATUS } from '../lib/engine'
import { clock, money } from '../lib/format'
import { dishText, getLang, LANGS, setLang, type Lang } from '../lib/lang'
import { billTitle } from '../lib/slip'
import { isQuick, send, useHotel } from '../lib/store'
import type { Action, Order, Role } from '../lib/types'
import { report } from '../lib/report'

type Toast = { text: string; bad: boolean }
let showToast: (t: Toast) => void = () => {}
export const notify = (text: string, bad = false) => showToast({ text, bad })

export const problem = (e: unknown) => {
  report(e)
  return e instanceof RuleError ? e.message : 'That did not go through. Please try again.'
}

export function Toasts() {
  const [toast, setToast] = useState<Toast>()
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    showToast = setToast
  }, [])
  useEffect(() => {
    if (!toast) return
    // Re-open as a popover each time, so messages also show above an open sheet.
    if (box.current?.matches(':popover-open')) box.current.hidePopover()
    box.current?.showPopover()
    const id = setTimeout(() => setToast(undefined), toast.bad ? 7000 : 3500)
    return () => clearTimeout(id)
  }, [toast])
  return (
    <div ref={box} popover="manual" className="toasts" role="status" aria-live="polite">
      {toast && (
        <div className={toast.bad ? 'toast bad' : 'toast'}>
          {toast.text}
          <button className="icon" aria-label="Dismiss" onClick={() => setToast(undefined)}>
            <X size={18} />
          </button>
        </div>
      )}
    </div>
  )
}

/** Sends one action at a time for a role and reports problems. Resolves to true on success. */
export function useAct(role: Role) {
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const act = async (action: Action, done?: string) => {
    const quick = isQuick(action)
    if (lock.current && !quick) return false
    if (!quick) {
      lock.current = true
      setBusy(true)
    }
    try {
      const sent = send(role, action)
      if (quick && done) notify(done)
      await sent
      if (!quick && done) notify(done)
      return true
    } catch (e) {
      notify(problem(e), true)
      return false
    } finally {
      if (!quick) {
        lock.current = false
        setBusy(false)
      }
    }
  }
  return { act, busy }
}

export function useNow(every = 15_000) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), every)
    return () => clearInterval(id)
  }, [every])
  return now
}

/** English, Hinglish or Hindi, kept on this phone. */
export const LangPicker = ({ named = false }: { named?: boolean }) => (
  <label className={named ? 'lang named' : 'lang'}>
    <Languages size={20} />
    <select aria-label="Language" value={getLang()} onChange={(e) => setLang(e.target.value as Lang)}>
      {LANGS.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
    </select>
  </label>
)

export function Header({ sub, children }: { sub: string; children?: ReactNode }) {
  const { demo, status } = useHotel()
  const warning = status === 'offline'
    ? 'No connection. This may be out of date. Trying again…'
    : demo ? 'Demo data is showing. Remove it in owner Settings.' : ''
  return (
    <header className="top">
      <div className="wrap row">
        <a className="brand" href="#/">
          <img src="./logo.png" width="44" height="44" alt="" />
          <span>
            {brand.name}<small>{sub}</small>
          </span>
        </a>
        <LangPicker />
        {children}
      </div>
      {warning && <p className={status === 'offline' ? 'demo off' : 'demo'} role="status">{warning}</p>}
    </header>
  )
}

export const VegMark = ({ veg }: { veg: boolean }) => (
  <span className={veg ? 'mark veg' : 'mark'} role="img" aria-label={veg ? 'Veg' : 'Non-veg'} />
)

export const StatusTag = ({ order }: { order: Order }) => (
  <span className={`tag s${order.status}`}>{STATUS[order.status]}</span>
)

/** One open bill: everything a table has ordered so far, or a single counter order. */
export function TableBill({ orders, actions, children }: { orders: Order[]; actions: (o: Order) => ReactNode; children?: ReactNode }) {
  return (
    <section className="card tablebill">
      <div className="row">
        <h2>{billTitle(orders[0])}</h2>
        <b className="big">{money(ordersTotal(orders))}</b>
      </div>
      {orders.length > 1 && <p className="muted">{orders.length} orders, one bill</p>}
      {orders.map((o, i) => (
        <div className="round" key={o.id}>
          <div className="row">
            <b>{i ? 'Added' : 'First order'} <span className="muted">#{o.no}</span></b>
            <span className="muted">{o.by ?? o.source}, {clock(o.placedAt)}</span>
            <StatusTag order={o} />
          </div>
          <ul className="lines">
            {o.lines.map((l) => (
              <li key={l.name}><span><b>{l.qty}</b> × {dishText(l.name)}</span><span>{money(l.price * l.qty)}</span></li>
            ))}
          </ul>
          {o.note && <p className="note" translate="no">{o.note}</p>}
          {actions(o)}
        </div>
      ))}
      {children}
    </section>
  )
}

/** One order for a rider, with its number, state and amount. */
export function OnlineOrder({ order: o, children }: { order: Order; children?: ReactNode }) {
  return (
    <section className={`card online ${o.online!.app}`}>
      <div className="row">
        <h3>{placeName(o)}</h3>
        <StatusTag order={o} />
        <b>{money(o.online!.amount)}</b>
      </div>
      <p>{o.lines.map((l) => `${l.qty} × ${dishText(l.name)}`).join(', ')}</p>
      {o.note && <p className="note" translate="no">{o.note}</p>}
      {children}
    </section>
  )
}

export function Ticket({ order, prices = true, children }: { order: Order; prices?: boolean; children?: ReactNode }) {
  return (
    <article className="ticket">
      <div className="row">
        <b>#{order.no}</b>
        <span className="muted">
          {order.by ?? order.source}, {clock(order.placedAt)}
        </span>
        <StatusTag order={order} />
      </div>
      <ul className="lines">
        {order.lines.map((l) => (
          <li key={l.name}>
            <span>
              <b>{l.qty}</b> × {dishText(l.name)}
            </span>
            {prices && <span>{money(l.price * l.qty)}</span>}
          </li>
        ))}
      </ul>
      {order.note && <p className="note" translate="no">{order.note}</p>}
      {prices && (
        <div className="row total">
          <span>Order total</span>
          <b>{money(linesTotal(order.lines))}</b>
        </div>
      )}
      {children}
    </article>
  )
}

export function Calls({ role }: { role: 'waiter' | 'kitchen' | 'owner' }) {
  const { calls } = useHotel()
  const { act, busy } = useAct(role)
  if (!calls.length) return null
  return (
    <section className="calls" aria-label="Table requests">
      {calls.map((c) => (
        <div className="call" key={c.id}>
          <BellRing size={20} />
          <span>
            <b>Table {c.table}</b> {c.kind === 'Bill' ? 'wants the bill' : 'is calling a waiter'}
            <small>{clock(c.at)}</small>
          </span>
          <button disabled={busy} onClick={() => act({ type: 'resolveCall', id: c.id })}>
            <Check size={18} /> Done
          </button>
        </div>
      ))}
    </section>
  )
}

export const Switch = ({ label, on, disabled, onChange }: {
  label: string
  on: boolean
  disabled: boolean
  onChange: (on: boolean) => void
}) => <button className="switch" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} />

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    if (!dialog.open) dialog.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={title}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="sheet-body">
        <div className="row">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={onClose}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

/** Prints only its children, then calls onDone. */
export function Print({ children, onDone }: { children: ReactNode; onDone: () => void }) {
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => {
    document.body.classList.add('printing')
    const finish = () => done.current()
    addEventListener('afterprint', finish)
    const id = setTimeout(() => print(), 60)
    return () => {
      clearTimeout(id)
      removeEventListener('afterprint', finish)
      document.body.classList.remove('printing')
    }
  }, [])
  return createPortal(<div className="print">{children}</div>, document.body)
}
