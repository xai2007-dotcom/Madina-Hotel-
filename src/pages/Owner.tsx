import { ChartColumn, History as HistoryIcon, ReceiptText, Settings as SettingsIcon, ShoppingBag } from 'lucide-react'
import { useState } from 'react'
import { brand } from '../brand'
import { balanceOf, billTotals, isCounter, linesTotal, mergeLines, ONLINE_APPS, openBills, ordersTotal, PAY, sessionOf, tableList, unpaid } from '../lib/engine'
import { dayLabel, dueTime, money, plural } from '../lib/format'
import { ask, dates, dishText } from '../lib/lang'
import { openSlip } from '../lib/slip'
import { useHotel, useReport } from '../lib/store'
import type { Order, PayMethod } from '../lib/types'
import { useDraft } from '../ui/CartPanel'
import { Calls, OnlineOrder, Sheet, TableBill, useAct } from '../ui/common'
import { StaffBar } from '../ui/Gate'
import { OrderAlert } from '../ui/OrderAlert'
import { Paid, Payment, PrintSlip } from '../ui/Payment'
import type { BookingForm } from './Bookings'
import { Counter } from './Counter'
import { History } from './History'
import { Settings, Usage } from './Settings'

const TABS = { Overview: ChartColumn, Counter: ShoppingBag, Bills: ReceiptText, History: HistoryIcon, Settings: SettingsIcon }
type Tab = keyof typeof TABS

export function Owner() {
  const { orders } = useHotel()
  const [tab, setTab] = useState<Tab>('Overview')
  // Kept here, so a look at another tab does not lose a half-made sale.
  const sale = useDraft(0, 'owner')
  const [form, setForm] = useState<BookingForm>()
  const [settling, setSettling] = useState<Order>()
  const open = openBills(orders).length
  return (
    <>
      <StaffBar section="owner" />
      <nav className="tabs" aria-label="Sections">
        <div className="wrap">
          {(Object.entries(TABS) as [Tab, typeof ChartColumn][]).map(([t, Icon]) => (
            <button key={t} aria-current={t === tab ? 'page' : undefined} onClick={() => { setTab(t); scrollTo(0, 0) }}>
              <Icon size={20} />
              <span>{t}{t === 'Bills' && open > 0 && ` (${open})`}</span>
            </button>
          ))}
        </div>
      </nav>
      <OrderAlert role="waiter" onBill={setSettling} />
      <main className="wrap" key={tab}>
        <Calls role="owner" />
        {tab === 'Overview' && <Overview />}
        {tab === 'Counter' && <Counter sale={sale} form={form} setForm={setForm} />}
        {tab === 'Bills' && <Bills onSettle={setSettling} />}
        {tab === 'History' && <History />}
        {tab === 'Settings' && <Settings />}
      </main>
      {settling && <Settle key={settling.id} order={settling} onClose={() => setSettling(undefined)} />}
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
  const booked = hotel.bookings.filter((b) => b.status === 'open').sort((a, b) => a.due - b.due)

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
        <div><dt>Average bill</dt><dd>{count ? money(Math.round((report?.billed ?? 0) / count)) : '–'}</dd></div>
        <div><dt>Unpaid right now</dt><dd>{money(ordersTotal(unpaid(orders)))}</dd></div>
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
            {PAY.map((m) => (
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
        {booked.length > 0 && (
          <section className="card">
            <h2>Next catering</h2>
            <ul className="lines">
              {booked.slice(0, 4).map((b) => (
                <li key={b.id}><span><span translate="no">{b.name}</span><small className="muted"> {dueTime(b.due)}</small></span><b>{balanceOf(b) ? `Balance ${money(balanceOf(b))}` : 'Fully paid'}</b></li>
              ))}
            </ul>
          </section>
        )}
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

function Bills({ onSettle }: { onSettle: (o: Order) => void }) {
  const hotel = useHotel()
  const bills = openBills(hotel.orders)
  const online = hotel.orders.filter((o) => o.online)
  const { act, busy } = useAct('owner')
  return (
    <>
      <div className="row head">
        <h1 className="page">Open bills</h1>
        <b>{money(ordersTotal(unpaid(hotel.orders)))}</b>
      </div>
      {!bills.length && <p className="empty">No open bills. They appear here when a table orders.</p>}
      <div className="grid">
        {bills.map((group) => {
          const cooking = isCounter(group[0]) && group[0].status < 2
          const waiting = isCounter(group[0]) ? 0 : group.filter((o) => o.status !== 3).length
          return (
            <TableBill
              key={group[0].table || group[0].id}
              orders={group}
              actions={(o) =>
                  o.status === 0 && (
                    <button className="quiet" disabled={busy} onClick={() => ask(`Cancel order #${o.no}?`) && act({ type: 'cancel', id: o.id }, `Order #${o.no} cancelled.`)}>
                      Cancel order
                    </button>
                  )
              }
            >
              {cooking ? (
                <p className="muted">Still in the kitchen.</p>
              ) : waiting ? (
                <p className="muted">{plural(waiting, 'order')} still to be served.</p>
              ) : (
                <button className="primary" onClick={() => onSettle(group[0])}>Settle bill</button>
              )}
              <PrintSlip label="Print bill" slip={() => openSlip(group, billTotals(ordersTotal(group), 0, hotel.settings.taxPercent), hotel.settings, hotel.demo)} />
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
    </>
  )
}

/** Takes the money for the open bill that `order` is on. */
function Settle({ order, onClose }: { order: Order; onClose: () => void }) {
  const hotel = useHotel()
  const { act, busy } = useAct('owner')
  const { table } = order
  const [session] = useState(() => sessionOf(hotel, table))
  // Kept for this bill, so trying again after a lost connection cannot take the money twice.
  const [id] = useState(() => crypto.randomUUID())
  const [paid, setPaid] = useState<{ amount: number; method: PayMethod }>()
  const group = openBills(hotel.orders).find((g) => g.some((o) => (table ? o.table === table : o.id === order.id))) ?? []
  const lines = mergeLines(group)
  const gone = !group.length || session !== sessionOf(hotel, table)
  const name = table ? `Table ${table}` : `Counter #${order.no}`
  if (paid) return <Paid title={`${name} settled`} id={id} {...paid} done="Done" onClose={onClose} />
  return (
    <Sheet title={table ? `Settle table ${table}` : `Settle counter #${order.no}`} onClose={onClose}>
      {gone ? (
        <p className="empty">{busy ? 'Wait…' : 'This bill is already closed. You can find it in History.'}</p>
      ) : (
        <>
          <ul className="lines">
            {lines.map((l) => (
              <li key={`${l.dishId}@${l.price}`}><span><b>{l.qty}</b> × {dishText(l.name)}</span><span>{money(l.price * l.qty)}</span></li>
            ))}
          </ul>
          <Payment
            subtotal={linesTotal(lines)}
            about={name}
            busy={busy}
            slip={(totals) => openSlip(group, totals, hotel.settings, hotel.demo)}
            onPaid={async (method, discount, total) => {
              const orderIds = group.map((o) => o.id)
              if (await act({ type: 'settle', id, table, orderIds, method, discount, total })) setPaid({ amount: total, method })
            }}
          />
        </>
      )}
    </Sheet>
  )
}
