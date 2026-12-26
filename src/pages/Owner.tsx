import { ChartColumn, History as HistoryIcon, Printer, ReceiptText, Settings as SettingsIcon } from 'lucide-react'
import { useState } from 'react'
import { billTotals, linesTotal, mergeLines, ordersTotal, sessionOf, tableList } from '../lib/engine'
import { dateTime, dayLabel, dayOf, money, plural } from '../lib/format'
import { useHotel } from '../lib/store'
import type { Bill, PayMethod } from '../lib/types'
import { Calls, Print, Sheet, Ticket, useAct, useNow } from '../ui/common'
import { StaffBar } from '../ui/Gate'
import { Qr } from '../ui/Qr'
import { Settings, Usage } from './Settings'

const TABS = { Overview: ChartColumn, Bills: ReceiptText, History: HistoryIcon, Settings: SettingsIcon }
type Tab = keyof typeof TABS

export function Owner() {
  const { orders } = useHotel()
  const [tab, setTab] = useState<Tab>('Overview')
  const tables = new Set(orders.map((o) => o.table)).size
  return (
    <>
      <StaffBar section="owner" />
      <nav className="tabs" aria-label="Sections">
        <div className="wrap">
          {(Object.entries(TABS) as [Tab, typeof ChartColumn][]).map(([t, Icon]) => (
            <button key={t} aria-current={t === tab ? 'page' : undefined} onClick={() => { setTab(t); scrollTo(0, 0) }}>
              <Icon size={20} />
              <span>{t}{t === 'Bills' && tables > 0 && ` (${tables})`}</span>
            </button>
          ))}
        </div>
      </nav>
      <main className="wrap" key={tab}>
        <Calls role="owner" />
        {tab === 'Overview' && <Overview />}
        {tab === 'Bills' && <Bills />}
        {tab === 'History' && <History />}
        {tab === 'Settings' && <Settings />}
      </main>
    </>
  )
}

const PERIODS = [
  { name: 'Today', days: 1 },
  { name: '7 days', days: 7 },
  { name: 'All time', days: Infinity },
]

function Overview() {
  const hotel = useHotel()
  const { orders, bills } = hotel
  const today = dayOf(useNow(60_000))
  const [period, setPeriod] = useState(PERIODS[0])
  const inPeriod = bills.filter((b) => dayOf(b.paidAt) > today - period.days)
  const collected = inPeriod.reduce((n, b) => n + b.amount, 0)
  const week = Array.from({ length: 7 }, (_, i) => {
    const day = today - 6 + i
    const list = bills.filter((b) => dayOf(b.paidAt) === day)
    return { day, count: list.length, amount: list.reduce((n, b) => n + b.amount, 0) }
  })
  const peak = Math.max(1, ...week.map((d) => d.amount))
  const best = week.findLastIndex((d) => d.amount === peak)
  const dishes = new Map<string, number>()
  for (const l of inPeriod.flatMap((b) => b.orders.flatMap((o) => o.lines)))
    dishes.set(l.name, (dishes.get(l.name) ?? 0) + l.qty)
  const top = [...dishes].sort((a, b) => b[1] - a[1]).slice(0, 6)
  const waiters = new Map<string, { orders: number; amount: number }>()
  for (const o of inPeriod.flatMap((b) => b.orders)) {
    const name = o.by ?? (o.source === 'Customer' ? 'Customer phone' : 'Waiter')
    const seen = waiters.get(name) ?? { orders: 0, amount: 0 }
    waiters.set(name, { orders: seen.orders + 1, amount: seen.amount + linesTotal(o.lines) })
  }
  const methods = (['Cash', 'UPI', 'Card'] as PayMethod[]).map((m) => ({
    m,
    amount: inPeriod.filter((b) => b.method === m).reduce((n, b) => n + b.amount, 0),
  }))

  return (
    <>
      <div className="row head">
        <h1 className="page">Overview</h1>
        <div className="chips">
          {PERIODS.map((p) => (
            <button key={p.name} className="chip" aria-pressed={p === period} onClick={() => setPeriod(p)}>
              {p.name}
            </button>
          ))}
        </div>
      </div>
      <dl className="stats">
        <div className="lead"><dt>Collected</dt><dd>{money(collected)}</dd></div>
        <div><dt>Bills closed</dt><dd>{inPeriod.length}</dd></div>
        <div><dt>Average bill</dt><dd>{inPeriod.length ? money(Math.round(collected / inPeriod.length)) : '–'}</dd></div>
        <div><dt>Unpaid right now</dt><dd>{money(ordersTotal(orders))}</dd></div>
      </dl>
      <div className="card usagebox"><Usage /></div>
      <div className="split">
        <section className="card">
          <h2>Collected, last 7 days</h2>
          <div className="bars">
            {week.map((d, i) => (
              <button key={d.day} className="bar" aria-label={`${dayLabel(d.day, { weekday: 'long', day: 'numeric', month: 'long' })}: ${money(d.amount)}, ${plural(d.count, 'bill')}`}>
                <span className="tip">{money(d.amount)}<br />{plural(d.count, 'bill')}</span>
                {/* Label only today and the best day; the rest show on hover or tap. */}
                <span className="plot">
                  {(i === 6 || i === best) && d.amount > 0 && <small>{money(d.amount)}</small>}
                  <i style={{ height: `${(d.amount / peak) * 82}%` }} />
                </span>
                {i === 6 ? 'Today' : dayLabel(d.day, { weekday: 'short' })}
              </button>
            ))}
          </div>
        </section>
        <section className="card">
          <h2>Paid by</h2>
          <ul className="lines">
            {methods.map((x) => (
              <li key={x.m}><span>{x.m}</span><b>{money(x.amount)}</b></li>
            ))}
          </ul>
        </section>
        <section className="card">
          <h2>Most ordered</h2>
          {top.length ? (
            <ul className="lines rank">
              {top.map(([name, n]) => (
                <li key={name}>
                  <span>{name}</span><b>{n}</b>
                  <i style={{ width: `${(n / top[0][1]) * 100}%` }} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Dishes show here once bills are closed.</p>
          )}
        </section>
        <section className="card">
          <h2>Sales by waiter</h2>
          {waiters.size ? (
            <ul className="lines">
              {[...waiters].sort((a, b) => b[1].amount - a[1].amount).map(([name, w]) => (
                <li key={name}><span>{name}<small className="muted"> {plural(w.orders, 'order')}</small></span><b>{money(w.amount)}</b></li>
              ))}
            </ul>
          ) : (
            <p className="muted">Shows once bills are closed.</p>
          )}
        </section>
        <section className="card">
          <h2>Tables</h2>
          <div className="seats">
            {tableList(hotel).map((t) => {
              const group = orders.filter((o) => o.table === t)
              const served = group.every((o) => o.status === 3)
              const text = !group.length ? 'Free' : served ? 'Served' : 'Dining'
              return (
                <div key={t} className={`seat ${text}`}>
                  <b>{t}</b>
                  <small>{text}</small>
                </div>
              )
            })}
          </div>
        </section>
      </div>
    </>
  )
}

function Bills() {
  const { orders } = useHotel()
  const [paying, setPaying] = useState(0)
  const tables = [...new Set(orders.map((o) => o.table))].sort((a, b) => a - b)
  const { act, busy } = useAct('owner')
  return (
    <>
      <div className="row head">
        <h1 className="page">Open bills</h1>
        <b>{money(ordersTotal(orders))}</b>
      </div>
      {!tables.length && <p className="empty">No open bills. They appear here when a table orders.</p>}
      <div className="grid">
        {tables.map((t) => {
          const group = orders.filter((o) => o.table === t)
          const waiting = group.filter((o) => o.status !== 3).length
          return (
            <section className="card" key={t}>
              <div className="row">
                <h2>Table {t}</h2>
                <b className="big">{money(ordersTotal(group))}</b>
              </div>
              {group.map((o) => (
                <Ticket key={o.id} order={o}>
                  {o.status === 0 && (
                    <button className="quiet" disabled={busy} onClick={() => confirm(`Cancel order #${o.no}?`) && act({ type: 'cancel', id: o.id }, `Order #${o.no} cancelled.`)}>
                      Cancel order
                    </button>
                  )}
                </Ticket>
              ))}
              {waiting ? (
                <p className="muted">{plural(waiting, 'order')} still to be served.</p>
              ) : (
                <button className="primary" onClick={() => setPaying(t)}>Settle bill</button>
              )}
            </section>
          )
        })}
      </div>
      {paying > 0 && <Settle table={paying} onClose={() => setPaying(0)} />}
    </>
  )
}

function Settle({ table, onClose }: { table: number; onClose: () => void }) {
  const hotel = useHotel()
  const { act, busy } = useAct('owner')
  const [session] = useState(() => sessionOf(hotel, table))
  const [method, setMethod] = useState<PayMethod>()
  const group = hotel.orders.filter((o) => o.table === table)
  const lines = mergeLines(group)
  const { taxPercent, upiId } = hotel.settings
  const [discountText, setDiscountText] = useState('')
  const [discountUnit, setDiscountUnit] = useState<'₹' | '%'>('₹')
  const subtotal = linesTotal(lines)
  const discount = discountUnit === '%' ? Math.round((subtotal * Number(discountText)) / 100) : Number(discountText)
  const bill = billTotals(subtotal, discount, taxPercent)
  const valid = discount <= subtotal
  const upi = `upi://pay?${new URLSearchParams({ pa: upiId, pn: 'Madina Hotel', am: bill.amount.toFixed(2), cu: 'INR', tn: `Table ${table}` }).toString().replaceAll('+', '%20')}`
  const gone = !group.length || session !== sessionOf(hotel, table)
  return (
    <Sheet title={`Settle table ${table}`} onClose={onClose}>
      {gone ? (
        <p className="empty">This bill is already closed.</p>
      ) : (
        <>
          <ul className="lines">
            {lines.map((l) => (
              <li key={`${l.dishId}@${l.price}`}><span><b>{l.qty}</b> × {l.name}</span><span>{money(l.price * l.qty)}</span></li>
            ))}
          </ul>
          <div className="discount">
            <label className="field">Discount
              <input inputMode="numeric" placeholder="0" value={discountText} onChange={(e) => setDiscountText(e.target.value.replace(/\D/g, '').slice(0, 5))} />
            </label>
            <select aria-label="Discount in" value={discountUnit} onChange={(e) => setDiscountUnit(e.target.value as '₹' | '%')}>
              <option>₹</option>
              <option>%</option>
            </select>
          </div>
          <Totals bill={bill} taxPercent={taxPercent} />
          <div className="row total"><span>To collect</span><b>{valid ? money(bill.amount) : '–'}</b></div>
          <fieldset className="methods">
            <legend>How did they pay?</legend>
            {(['Cash', 'UPI', 'Card'] as PayMethod[]).map((m) => (
              <label key={m}>
                <input type="radio" name="method" checked={method === m} onChange={() => setMethod(m)} /> {m}
              </label>
            ))}
          </fieldset>
          {method === 'UPI' && valid && bill.amount > 0 && (upiId ? (
            <div className="qr">
              <Qr text={upi} label={`UPI payment of ${money(bill.amount)} to ${upiId}`} />
              <p>{money(bill.amount)} to {upiId}</p>
            </div>
          ) : (
            <p className="muted">Add your UPI ID in Settings to show a payment QR here.</p>
          ))}
          <p className="muted">Check that the money has arrived first. The app only records it.</p>
          <button
            className="primary"
            disabled={!method || !valid || busy}
            onClick={async () => {
              const id = crypto.randomUUID()
              const orderIds = group.map((o) => o.id)
              if (await act({ type: 'settle', id, table, orderIds, method: method!, discount, total: bill.amount }, `Table ${table} settled.`)) onClose()
            }}
          >
            {!valid ? 'Discount is more than the bill' : method ? `Record ${money(bill.amount)} by ${method}` : 'Choose how they paid'}
          </button>
        </>
      )}
    </Sheet>
  )
}

/** Subtotal, discount and tax, shown only when they change the amount. */
function Totals({ bill, taxPercent }: { bill: Pick<Bill, 'subtotal' | 'discount' | 'tax'>; taxPercent?: number }) {
  if (!bill.discount && !bill.tax) return null
  return (
    <>
      <div className="row"><span>Subtotal</span><span>{money(bill.subtotal)}</span></div>
      {bill.discount > 0 && <div className="row"><span>Discount</span><span>−{money(bill.discount)}</span></div>}
      {bill.tax > 0 && <div className="row"><span>Tax{taxPercent ? ` ${taxPercent}%` : ''}</span><span>{money(bill.tax)}</span></div>}
    </>
  )
}

function Receipt({ bill }: { bill: Bill }) {
  const { settings, demo } = useHotel()
  return (
    <div className="receipt">
      <h1>Madina Hotel</h1>
      <p>{settings.address}</p>
      {settings.phone && <p>Phone {settings.phone}</p>}
      {settings.gstin && <p>GSTIN {settings.gstin}</p>}
      <p>Bill {bill.no}, Table {bill.table}<br />{dateTime(bill.paidAt)}</p>
      <ul className="lines">
        {mergeLines(bill.orders).map((l) => (
          <li key={`${l.dishId}@${l.price}`}><span>{l.qty} × {l.name}</span><span>{money(l.price * l.qty)}</span></li>
        ))}
      </ul>
      <Totals bill={bill} />
      <div className="row total"><span>Paid by {bill.method}</span><b>{money(bill.amount)}</b></div>
      <p>{demo ? 'Demo receipt' : settings.receiptNote}</p>
    </div>
  )
}

function History() {
  const { bills } = useHotel()
  const [limit, setLimit] = useState(30)
  const [printing, setPrinting] = useState<Bill>()
  const list = bills.toReversed()
  return (
    <div className="narrow">
      <h1 className="page">Settled bills</h1>
      {!list.length && <p className="empty">No settled bills yet.</p>}
      {list.slice(0, limit).map((b) => (
        <details className="card" key={b.id}>
          <summary>
            <b>Bill {b.no}</b> <span>Table {b.table}</span> <span className="muted">{dateTime(b.paidAt)}, {b.method}</span> <b>{money(b.amount)}</b>
          </summary>
          <ul className="lines">
            {mergeLines(b.orders).map((l) => (
              <li key={`${l.dishId}@${l.price}`}><span><b>{l.qty}</b> × {l.name}</span><span>{money(l.price * l.qty)}</span></li>
            ))}
          </ul>
          <Totals bill={b} />
          <button onClick={() => setPrinting(b)}><Printer size={18} /> Print receipt</button>
        </details>
      ))}
      {list.length > limit && <button onClick={() => setLimit(limit + 30)}>Show older bills</button>}
      {printing && <Print onDone={() => setPrinting(undefined)}><Receipt bill={printing} /></Print>}
    </div>
  )
}
