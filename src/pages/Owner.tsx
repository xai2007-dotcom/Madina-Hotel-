import { ChartColumn, History as HistoryIcon, Printer, ReceiptText, Search, Settings as SettingsIcon, ShoppingBag, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { brand } from '../brand'
import { billTotals, cartKey, linesTotal, MAX_NOTE, mergeLines, ONLINE_APPS, ordersTotal, placeName, sessionOf, tableList } from '../lib/engine'
import { matchBill } from '../lib/billSearch'
import { clock, dateTime, dayLabel, dayOf, money, plural } from '../lib/format'
import { ask, dishText, getLang } from '../lib/lang'
import { getBills, useHotel, useReport } from '../lib/store'
import { onAndroid, printNow } from '../lib/receipt'
import type { Bill, PayMethod } from '../lib/types'
import { Calls, notify, OnlineOrder, Print, Sheet, TableBill, useAct } from '../ui/common'
import { useDraft } from '../ui/CartPanel'
import { StaffBar } from '../ui/Gate'
import { MenuList, Stepper } from '../ui/MenuList'
import { Qr } from '../ui/Qr'
import { Settings, Usage } from './Settings'

const dates = () => (getLang() === 'hi' ? 'hi-IN' : 'en-IN')

const TABS = { Overview: ChartColumn, Counter: ShoppingBag, Bills: ReceiptText, History: HistoryIcon, Settings: SettingsIcon }
type Tab = keyof typeof TABS

export function Owner() {
  const { orders } = useHotel()
  const [tab, setTab] = useState<Tab>('Overview')
  // Kept here, so a look at another tab does not lose a half-made sale.
  const sale = useDraft(0, 'waiter')
  const tables = new Set(orders.filter((o) => !o.online).map((o) => o.table)).size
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
        {tab === 'Counter' && <Counter d={sale} />}
        {tab === 'Bills' && <Bills />}
        {tab === 'History' && <History />}
        {tab === 'Settings' && <Settings />}
      </main>
    </>
  )
}

const PERIODS = [
  { name: 'Today', days: 1 as number | null },
  { name: '7 days', days: 7 },
  { name: 'All time', days: null },
]

function Overview() {
  const hotel = useHotel()
  const { orders } = hotel
  const [period, setPeriod] = useState(PERIODS[0])
  const report = useReport(period.days)
  const collected = report?.collected ?? 0
  const count = report?.bills ?? 0
  const week = report?.week ?? []
  const peak = Math.max(1, ...week.map((d) => d.amount))
  const best = week.findLastIndex((d) => d.amount === peak)
  const top = report?.top ?? []
  const waiters = report?.waiters ?? []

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
        <div className="lead"><dt>Collected</dt><dd>{report ? money(collected) : '…'}</dd></div>
        <div><dt>Bills closed</dt><dd>{report ? count : '…'}</dd></div>
        <div><dt>Average bill</dt><dd>{count ? money(Math.round(collected / count)) : '–'}</dd></div>
        <div><dt>Unpaid right now</dt><dd>{money(ordersTotal(orders.filter((o) => !o.online)))}</dd></div>
      </dl>
      <div className="card usagebox"><Usage /></div>
      <div className="split">
        <section className="card">
          <h2>Collected, last 7 days</h2>
          <div className="bars">
            {week.map((d, i) => (
              <button key={d.day} className="bar" aria-label={`${dayLabel(d.day, { weekday: 'long', day: 'numeric', month: 'long' }, dates())}: ${money(d.amount)}, ${plural(d.count, 'bill')}`}>
                <span className="tip">{money(d.amount)}<br />{plural(d.count, 'bill')}</span>
                {/* Label only today and the best day; the rest show on hover or tap. */}
                <span className="plot">
                  {(i === 6 || i === best) && d.amount > 0 && <small>{money(d.amount)}</small>}
                  <i style={{ height: `${(d.amount / peak) * 82}%` }} />
                </span>
                {i === 6 ? 'Today' : dayLabel(d.day, { weekday: 'short' }, dates())}
              </button>
            ))}
          </div>
        </section>
        <section className="card">
          <h2>Paid by</h2>
          <ul className="lines">
            {(['Cash', 'UPI', 'Card'] as PayMethod[]).map((m) => (
              <li key={m}><span>{m}</span><b>{money(report?.methods[m] ?? 0)}</b></li>
            ))}
            {brand.onlineOrders && ONLINE_APPS.map((m) => (
              <li key={m}><span>{m}</span><b>{money(report?.methods[m] ?? 0)}</b></li>
            ))}
          </ul>
          {brand.onlineOrders && <p className="muted">Swiggy and Zomato pay you later, after their commission.</p>}
        </section>
        <section className="card">
          <h2>Most ordered</h2>
          {top.length ? (
            <ul className="lines rank">
              {top.map(({ name, qty }) => (
                <li key={name}>
                  <span>{dishText(name)}</span><b>{qty}</b>
                  <i style={{ width: `${(qty / top[0].qty) * 100}%` }} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Dishes show here once bills are closed.</p>
          )}
        </section>
        <section className="card">
          <h2>Sales by waiter</h2>
          {waiters.length ? (
            <ul className="lines">
              {waiters.map((w) => (
                <li key={w.name}><span>{w.name}<small className="muted"> {plural(w.orders, 'order')}</small></span><b>{money(w.amount)}</b></li>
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
  const hotel = useHotel()
  const orders = hotel.orders.filter((o) => !o.online)
  const online = hotel.orders.filter((o) => o.online)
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
            <TableBill
              key={t}
              orders={group}
              actions={(o) =>
                  o.status === 0 && (
                    <button className="quiet" disabled={busy} onClick={() => ask(`Cancel order #${o.no}?`) && act({ type: 'cancel', id: o.id }, `Order #${o.no} cancelled.`)}>
                      Cancel order
                    </button>
                  )
              }
            >
              {waiting ? (
                <p className="muted">{plural(waiting, 'order')} still to be served.</p>
              ) : (
                <button className="primary" onClick={() => setPaying(t)}>Settle bill</button>
              )}
            </TableBill>
          )
        })}
      </div>
      {online.length > 0 && (
        <>
          <h2>Online orders</h2>
          <p className="muted">These close by themselves when the rider takes them.</p>
          <div className="grid">{online.map((o) => <OnlineOrder key={o.id} order={o} />)}</div>
        </>
      )}
      {paying > 0 && <Settle table={paying} onClose={() => setPaying(0)} />}
    </>
  )
}

function Settle({ table, onClose }: { table: number; onClose: () => void }) {
  const hotel = useHotel()
  const { act, busy } = useAct('owner')
  const [session] = useState(() => sessionOf(hotel, table))
  const group = hotel.orders.filter((o) => o.table === table)
  const lines = mergeLines(group)
  const gone = !group.length || session !== sessionOf(hotel, table)
  return (
    <Sheet title={`Settle table ${table}`} onClose={onClose}>
      {gone ? (
        <p className="empty">This bill is already closed.</p>
      ) : (
        <>
          <ul className="lines">
            {lines.map((l) => (
              <li key={`${l.dishId}@${l.price}`}><span><b>{l.qty}</b> × {dishText(l.name)}</span><span>{money(l.price * l.qty)}</span></li>
            ))}
          </ul>
          <Payment
            subtotal={linesTotal(lines)}
            about={`Table ${table}`}
            busy={busy}
            onPaid={async (method, discount, total) => {
              const orderIds = group.map((o) => o.id)
              if (await act({ type: 'settle', id: crypto.randomUUID(), table, orderIds, method, discount, total }, `Table ${table} settled.`)) onClose()
            }}
          />
        </>
      )}
    </Sheet>
  )
}

/** Discount, how they paid, and the button that records the money. */
function Payment({ subtotal, about, busy, onPaid }: {
  subtotal: number
  /** Shown to the guest in their UPI app. */
  about: string
  busy: boolean
  onPaid: (method: PayMethod, discount: number, amount: number) => void
}) {
  const { taxPercent, upiId } = useHotel().settings
  const [method, setMethod] = useState<PayMethod>()
  const [discountText, setDiscountText] = useState('')
  const [discountUnit, setDiscountUnit] = useState<'₹' | '%'>('₹')
  const discount = discountUnit === '%' ? Math.round((subtotal * Number(discountText)) / 100) : Number(discountText)
  const bill = billTotals(subtotal, discount, taxPercent)
  const valid = discount <= subtotal
  const upi = `upi://pay?${new URLSearchParams({ pa: upiId, pn: brand.name, am: bill.amount.toFixed(2), cu: 'INR', tn: about }).toString().replaceAll('+', '%20')}`
  return (
    <>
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
      <button className="primary" disabled={!method || !valid || busy} onClick={() => onPaid(method!, discount, bill.amount)}>
        {!valid ? 'Discount is more than the bill' : method ? `Record ${money(bill.amount)} by ${method}` : 'Choose how they paid'}
      </button>
    </>
  )
}

/** Food sold to take away: pick from the menu, take the money, and the bill is closed. */
function Counter({ d }: { d: ReturnType<typeof useDraft> }) {
  const { menu } = useHotel()
  const { act, busy } = useAct('owner')
  const [paying, setPaying] = useState(false)
  const [done, setDone] = useState<{ amount: number; method: PayMethod; bill?: Bill }>()
  const [printing, setPrinting] = useState<Bill>()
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
    setDone({ amount: total, method })
    // Only for the print button. The sale is saved even if this fails.
    const bill = await getBills(null, 10).then((list) => list.find((b) => b.id === id), () => undefined)
    setDone((now) => now && { ...now, bill })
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
      {done && (
        <Sheet title="Sale saved" onClose={() => setDone(undefined)}>
          <p className="big">{money(done.amount)} by {done.method}</p>
          <p className="muted">The bill is saved in History.</p>
          {done.bill && <PrintReceipt bill={done.bill} onWindow={() => setPrinting(done.bill)} />}
          <button className="primary" onClick={() => setDone(undefined)}>New sale</button>
        </Sheet>
      )}
      {printing && <Print onDone={() => setPrinting(undefined)}><Receipt bill={printing} /></Print>}
    </>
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
      <h1>{brand.name}</h1>
      <p translate="no">{settings.address}</p>
      {settings.phone && <p>Phone {settings.phone}</p>}
      {settings.gstin && <p>GSTIN {settings.gstin}</p>}
      <p>Bill {bill.no}, {placeName(bill.orders[0])}<br />{dateTime(bill.paidAt)}</p>
      <ul className="lines">
        {mergeLines(bill.orders).map((l) => (
          <li key={`${l.dishId}@${l.price}`}><span>{l.qty} × {dishText(l.name)}</span><span>{money(l.price * l.qty)}</span></li>
        ))}
      </ul>
      <Totals bill={bill} />
      <div className="row total"><span>Paid by {bill.method}</span><b>{money(bill.amount)}</b></div>
      <p>{demo ? 'Demo receipt' : settings.receiptNote}</p>
    </div>
  )
}

/** On Android the receipt goes straight to the printer. Elsewhere, or for a PDF, the phone's print window opens. */
function PrintReceipt({ bill, onWindow }: { bill: Bill; onWindow: () => void }) {
  const { settings, demo } = useHotel()
  const [busy, setBusy] = useState(false)
  if (!onAndroid) return <button onClick={onWindow}><Printer size={18} /> Print receipt</button>
  const run = async () => {
    setBusy(true)
    // A second tap while the first is on its way would print twice.
    setTimeout(() => setBusy(false), 3000)
    try {
      await printNow(bill, settings, demo)
    } catch {
      onWindow()
    }
  }
  return (
    <div className="printing-row">
      <button className="go" disabled={busy} onClick={run}><Printer size={18} /> Print receipt</button>
      <button className="quiet" onClick={onWindow}>PDF or other printer</button>
    </div>
  )
}

const PAGE = 30

function History() {
  const { nextBill, demo } = useHotel()
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [bills, setBills] = useState<{ list: Bill[]; end: boolean; upTo?: string }>()
  const [failed, setFailed] = useState(false)
  const [printing, setPrinting] = useState<Bill>()
  const found = (bills?.list ?? []).filter(matchBill(query))
  const upTo = `${nextBill} ${demo}`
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
        () => {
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
      {[...days].map(([day, list]) => (
        <section key={day} className="card billtable">
          <h2>{day === today ? 'Today' : day === today - 1 ? 'Yesterday' : dayLabel(day, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }, dates())}</h2>
          <div className="cols muted" aria-hidden="true"><span>Bill</span><span>Table</span><span>Time</span><span>Paid by</span><span>Amount</span></div>
          {list.map((b) => (
            <details key={b.id}>
              <summary className="cols">
                <b><span className="sr">Bill </span>{b.no}</b>
                <span><span className="sr">Table </span>{b.table || (b.orders[0].online ? '–' : 'Counter')}</span>
                <span>{clock(b.paidAt)}</span>
                <span>{b.method}</span>
                <b>{money(b.amount)}</b>
              </summary>
              <ul className="lines">
                {mergeLines(b.orders).map((l) => (
                  <li key={`${l.dishId}@${l.price}`}><span><b>{l.qty}</b> × {dishText(l.name)}</span><span>{money(l.price * l.qty)}</span></li>
                ))}
              </ul>
              <Totals bill={b} />
              {b.orders[0].note && b.table === 0 && <p className="note" translate="no">{b.orders[0].note}</p>}
              {b.orders[0].online && <div className="row total"><span>{placeName(b.orders[0])}</span><b>{money(b.amount)}</b></div>}
              <PrintReceipt bill={b} onWindow={() => setPrinting(b)} />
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
      {printing && <Print onDone={() => setPrinting(undefined)}><Receipt bill={printing} /></Print>}
    </div>
  )
}
