import { Ban, Minus, Pencil, Plus, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { matchBill } from '../lib/billSearch'
import { mergeLines, PAY, placeName } from '../lib/engine'
import { clock, dateTime, dayLabel, dayOf, dueTime, money } from '../lib/format'
import { dates, dishText, t } from '../lib/lang'
import { billSlip, paidText } from '../lib/slip'
import { getBills, useHotel } from '../lib/store'
import type { Bill } from '../lib/types'
import { report } from '../lib/report'
import { notify, Sheet, useAct } from '../ui/common'
import { Payment, PrintSlip, Totals } from '../ui/Payment'

const PAGE = 30

export function History() {
  const { moneyRev, demo, settings } = useHotel()
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [bills, setBills] = useState<{ list: Bill[]; end: boolean; upTo?: string }>()
  const [failed, setFailed] = useState(false)
  const [changing, setChanging] = useState<{ bill: Bill; how: 'cancel' | 'fix' }>()
  const found = (bills?.list ?? []).filter(matchBill(query))
  const upTo = `${moneyRev} ${demo}`
  const fresh = bills?.upTo === upTo
  const enough = fresh && (bills.end || found.length >= limit)

  // Bills come newest first. Keep reading older ones until the screen is full or there are none left.
  useEffect(() => {
    if (enough || failed) return
    let current = true
    const old = fresh ? bills.list : []
    const size = query.trim() ? 500 : PAGE
    const timer = setTimeout(() => {
      getBills(old.at(-1)?.no ?? null, size).then(
        (page) => current && setBills({ list: [...old, ...page], end: page.length < size, upTo }),
        (e) => {
          report(e)
          if (!current) return
          setFailed(true)
          notify('Could not load the bills. Check the internet and try again.', true)
        },
      )
    }, query.trim() ? 250 : 0)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [enough, failed, bills, upTo, query])

  const days = new Map<number, Bill[]>()
  for (const b of found.slice(0, limit)) {
    const day = dayOf(b.paidAt)
    days.set(day, [...(days.get(day) ?? []), b])
  }
  const today = dayOf(Date.now())
  return (
    <div className="narrow">
      <h1 className="page">Settled bills</h1>
      <label className="search">
        <Search size={20} />
        <input
          type="search"
          placeholder="Bill, table, dish, waiter, date"
          aria-label="Search bills"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setLimit(PAGE)
            setFailed(false)
          }}
        />
      </label>
      {[...days].sort(([a], [b]) => b - a).map(([day, list]) => (
        <section key={day} className="card billtable">
          <h2>{day === today ? 'Today' : day === today - 1 ? 'Yesterday' : dayLabel(day, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }, dates())}</h2>
          <div className="cols muted" aria-hidden="true"><span>Bill</span><span>Table</span><span>Time</span><span>Paid by</span><span>Amount</span></div>
          {list.map((b) => (
            <details key={b.id} className={b.cancelled ? 'cancelled' : undefined}>
              <summary className="cols">
                <b><span className="sr">Bill </span>{b.no}</b>
                <span><span className="sr">Table </span>{b.table || (b.orders[0].online ? '–' : placeName(b.orders[0]))}</span>
                <span>{clock(b.paidAt)}</span>
                <span>{b.method}</span>
                <b>{money(b.amount)}</b>
              </summary>
              {b.cancelled && (
                <p className="note">
                  <b>{b.cancelled.by ? `Corrected in bill ${b.cancelled.by}` : 'Cancelled'}</b>, {dateTime(b.cancelled.at)}<br />
                  <span translate="no">{b.cancelled.reason}</span>
                </p>
              )}
              {b.replaces && <p className="muted">Corrects bill {b.replaces}</p>}
              {b.booking && <p><b translate="no">{b.booking.name}</b> <span className="muted">{dueTime(b.booking.due)}</span></p>}
              <ul className="lines">
                {mergeLines(b.orders).map((l) => (
                  <li key={`${l.dishId}@${l.price}`}><span><b>{l.qty}</b> × {dishText(l.name)}</span><span>{money(l.price * l.qty)}</span></li>
                ))}
              </ul>
              <Totals bill={b} />
              {b.booking?.payments.map((p) => <div className="row muted" key={p.id}><span>{paidText(p)}</span><span>{money(p.amount)}</span></div>)}
              {b.orders[0].note && b.table === 0 && <p className="note" translate="no">{b.orders[0].note}</p>}
              {b.orders[0].online && <div className="row total"><span>{placeName(b.orders[0])}</span><b>{money(b.amount)}</b></div>}
              <PrintSlip slip={() => billSlip(b, settings, demo)} />
              {!b.cancelled && (
                <div className="billacts">
                  {!b.booking && !b.orders[0].online && <button className="quiet" onClick={() => setChanging({ bill: b, how: 'fix' })}><Pencil size={17} /> Correct bill</button>}
                  <button className="quiet" onClick={() => setChanging({ bill: b, how: 'cancel' })}><Ban size={17} /> Cancel bill</button>
                </div>
              )}
            </details>
          ))}
        </section>
      ))}
      {failed ? (
        <button onClick={() => setFailed(false)}>Try again</button>
      ) : !enough ? (
        <p className="empty" role="status">{query.trim() ? 'Searching…' : 'Loading…'}</p>
      ) : !found.length ? (
        <p className="empty">{query.trim() ? 'No bill matches. Try a bill number, table or dish.' : 'No settled bills yet.'}</p>
      ) : (
        (found.length > limit || !bills.end) && <button onClick={() => setLimit(limit + PAGE)}>Show older bills</button>
      )}
      {changing?.how === 'cancel' && <CancelBill bill={changing.bill} onClose={() => setChanging(undefined)} />}
      {changing?.how === 'fix' && <FixBill bill={changing.bill} onClose={() => setChanging(undefined)} />}
    </div>
  )
}

/** Why something is cancelled or corrected: one tap for the usual reasons, or typed. */
export function Reason({ choices, value, onChange }: { choices: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <>
      <label className="field">Reason
        <input required maxLength={100} value={value} onChange={(e) => onChange(e.target.value)} />
      </label>
      <div className="chips wrapping">
        {choices.map((c) => <button key={c} type="button" className="chip" aria-pressed={value === t(c)} onClick={() => onChange(t(c))}>{c}</button>)}
      </div>
    </>
  )
}

function CancelBill({ bill, onClose }: { bill: Bill; onClose: () => void }) {
  const { act, busy } = useAct('owner')
  const [reason, setReason] = useState('')
  return (
    <Sheet title={`Cancel bill ${bill.no}`} onClose={onClose}>
      <p>{money(bill.amount)} comes off your sales. The bill stays in History, marked as cancelled.</p>
      <Reason choices={['Wrong order', 'Order returned', 'Made by mistake', 'Test bill']} value={reason} onChange={setReason} />
      <p className="muted">Give the money back yourself if it was taken. This cannot be undone.</p>
      <button className="danger" disabled={busy || !reason.trim()} onClick={async () => (await act({ type: 'billCancel', id: bill.id, reason }, `Bill ${bill.no} cancelled.`)) && onClose()}>
        {reason.trim() ? 'Cancel this bill' : 'Write a reason'}
      </button>
    </Sheet>
  )
}

/** Changes quantities, discount or payment. The old bill is cancelled and a new one takes its place. */
function FixBill({ bill, onClose }: { bill: Bill; onClose: () => void }) {
  const { act, busy } = useAct('owner')
  const lines = bill.orders.flatMap((o) => o.lines)
  const [qty, setQty] = useState(() => lines.map((l) => l.qty))
  const [reason, setReason] = useState('')
  // Kept while the sheet is open, so trying again after a lost connection cannot make two bills.
  const attempt = useRef({ fix: '', id: '' })
  const subtotal = lines.reduce((n, l, i) => n + l.price * qty[i], 0)
  const change = (i: number, by: number) => setQty(qty.map((q, x) => (x === i ? Math.min(99, Math.max(0, q + by)) : q)))
  const method = PAY.find((m) => m === bill.method)
  return (
    <Sheet title={`Correct bill ${bill.no}`} onClose={onClose}>
      <ul className="dishes">
        {lines.map((l, i) => (
          <li className={qty[i] ? 'dish' : 'dish off'} key={i}>
            <div className="grow"><b>{dishText(l.name)}</b><span>{money(l.price * qty[i])}</span></div>
            <div className="step">
              <button aria-label={`Remove one ${l.name}`} disabled={!qty[i]} onClick={() => change(i, -1)}><Minus size={17} /></button>
              <b aria-live="polite">{qty[i]}</b>
              <button aria-label={`Add one more ${l.name}`} onClick={() => change(i, 1)}><Plus size={17} /></button>
            </div>
          </li>
        ))}
      </ul>
      <p className="muted">For a new dish, make a separate counter sale.</p>
      <Reason choices={['Wrong quantity', 'Wrong payment type', 'Wrong discount']} value={reason} onChange={setReason} />
      {!subtotal ? <p className="note">Nothing is left on the bill. Cancel it instead.</p> : (
        <Payment
          subtotal={subtotal}
          about={`Bill ${bill.no}`}
          was={{ discount: bill.discount, method }}
          busy={busy}
          missing={reason.trim() ? undefined : 'Write a reason'}
          onPaid={async (method, discount, total) => {
            const fix = { old: bill.id, qty, method, discount, total, reason }
            const key = JSON.stringify(fix)
            if (attempt.current.fix !== key) attempt.current = { fix: key, id: crypto.randomUUID() }
            if (await act({ type: 'billFix', id: attempt.current.id, ...fix }, `Bill ${bill.no} corrected.`)) onClose()
          }}
        />
      )}
    </Sheet>
  )
}
