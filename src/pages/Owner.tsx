import { Printer } from 'lucide-react'
import QRCode from 'qrcode'
import { useState, type ReactNode } from 'react'
import { linesTotal, mergeLines, ordersTotal, sessionOf, TABLES } from '../lib/engine'
import { dateTime, dayLabel, dayOf, money, plural } from '../lib/format'
import { useHotel } from '../lib/store'
import type { Bill, Dish, PayMethod } from '../lib/types'
import { Calls, Header, Print, Sheet, Ticket, useAct, useNow, VegMark } from '../ui/common'

const TABS = ['Overview', 'Bills', 'History', 'Menu', 'Table QR', 'Settings'] as const
type Tab = (typeof TABS)[number]

export function Owner() {
  const { orders } = useHotel()
  const [tab, setTab] = useState<Tab>('Overview')
  const tables = new Set(orders.map((o) => o.table)).size
  return (
    <>
      <Header sub="Owner" />
      <nav className="tabs" aria-label="Sections">
        <div className="wrap">
          {TABS.map((t) => (
            <button key={t} aria-current={t === tab ? 'page' : undefined} onClick={() => setTab(t)}>
              {t}
              {t === 'Bills' && tables > 0 && ` (${tables})`}
            </button>
          ))}
        </div>
      </nav>
      <main className="wrap">
        <Calls role="owner" />
        {tab === 'Overview' && <Overview />}
        {tab === 'Bills' && <Bills />}
        {tab === 'History' && <History />}
        {tab === 'Menu' && <MenuEditor />}
        {tab === 'Table QR' && <TableQr />}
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
  const { orders, bills } = useHotel()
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
          <h2>Tables</h2>
          <div className="seats">
            {Array.from({ length: TABLES }, (_, i) => {
              const group = orders.filter((o) => o.table === i + 1)
              const served = group.every((o) => o.status === 3)
              const text = !group.length ? 'Free' : served ? 'Served' : 'Dining'
              return (
                <div key={i} className={`seat ${text}`}>
                  <b>{i + 1}</b>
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
          <div className="row total"><span>To collect</span><b>{money(linesTotal(lines))}</b></div>
          <fieldset className="methods">
            <legend>How did they pay?</legend>
            {(['Cash', 'UPI', 'Card'] as PayMethod[]).map((m) => (
              <label key={m}>
                <input type="radio" name="method" checked={method === m} onChange={() => setMethod(m)} /> {m}
              </label>
            ))}
          </fieldset>
          <p className="muted">Check that the money has arrived first. The app only records it.</p>
          <button
            className="primary"
            disabled={!method || busy}
            onClick={async () => {
              const id = crypto.randomUUID()
              const orderIds = group.map((o) => o.id)
              if (await act({ type: 'settle', id, table, orderIds, method: method! }, `Table ${table} settled.`)) onClose()
            }}
          >
            {method ? `Record ${money(linesTotal(lines))} by ${method}` : 'Choose how they paid'}
          </button>
        </>
      )}
    </Sheet>
  )
}

function Receipt({ bill }: { bill: Bill }) {
  return (
    <div className="receipt">
      <h1>Madina Hotel</h1>
      <p>Vasai-Virar</p>
      <p>Bill {bill.no}, Table {bill.table}<br />{dateTime(bill.paidAt)}</p>
      <ul className="lines">
        {mergeLines(bill.orders).map((l) => (
          <li key={`${l.dishId}@${l.price}`}><span>{l.qty} × {l.name}</span><span>{money(l.price * l.qty)}</span></li>
        ))}
      </ul>
      <div className="row total"><span>Paid by {bill.method}</span><b>{money(bill.amount)}</b></div>
      <p>Demo receipt</p>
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
          <button onClick={() => setPrinting(b)}><Printer size={18} /> Print receipt</button>
        </details>
      ))}
      {list.length > limit && <button onClick={() => setLimit(limit + 30)}>Show older bills</button>}
      {printing && <Print onDone={() => setPrinting(undefined)}><Receipt bill={printing} /></Print>}
    </div>
  )
}

function MenuEditor() {
  const { menu } = useHotel()
  const [query, setQuery] = useState('')
  const off = menu.filter((d) => d.soldOut).length
  return (
    <div className="narrow">
      <div className="row head">
        <h1 className="page">Menu</h1>
        <span className="muted">{off ? `${off} sold out` : 'Everything available'}</span>
      </div>
      <label className="search">
        <input type="search" placeholder="Search dishes" aria-label="Search dishes" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <ul className="dishes">
        {menu
          .filter((d) => d.name.toLowerCase().includes(query.trim().toLowerCase()))
          .map((d) => <DishRow key={d.id} dish={d} />)}
      </ul>
    </div>
  )
}

function DishRow({ dish }: { dish: Dish }) {
  const { act, busy } = useAct('owner')
  const [edit, setEdit] = useState<string>()
  return (
    <li className={dish.soldOut ? 'dish off' : 'dish'}>
      <div className="grow"><b><VegMark veg={dish.veg} /> {dish.name}</b></div>
      {edit === undefined ? (
        <button className="quiet" aria-label={`Change price of ${dish.name}, now ${money(dish.price)}`} onClick={() => setEdit(String(dish.price))}>
          {money(dish.price)}
        </button>
      ) : (
        <form
          className="price"
          onSubmit={async (e) => {
            e.preventDefault()
            if (await act({ type: 'price', dishId: dish.id, value: Number(edit) }, `${dish.name} is now ${money(Number(edit))}.`)) setEdit(undefined)
          }}
        >
          <input autoFocus inputMode="numeric" aria-label={`New price for ${dish.name}`} value={edit} onChange={(e) => setEdit(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setEdit(undefined)} />
          <button disabled={busy}>Save</button>
        </form>
      )}
      <button
        className="switch"
        role="switch"
        aria-checked={!dish.soldOut}
        aria-label={`${dish.name} available`}
        disabled={busy}
        onClick={() => act({ type: 'soldOut', dishId: dish.id, value: !dish.soldOut })}
      />
    </li>
  )
}

const tableUrl = (t: number) => `${location.origin}${location.pathname}#/table/${t}`

function Qr({ text }: { text: string }) {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: 'M' })
  let path = ''
  for (let y = 0; y < modules.size; y++)
    for (let x = 0; x < modules.size; x++) if (modules.get(y, x)) path += `M${x} ${y}h1v1h-1z`
  return (
    <svg viewBox={`-4 -4 ${modules.size + 8} ${modules.size + 8}`} shapeRendering="crispEdges" role="img" aria-label={`QR code for ${text}`}>
      <path fill="#fff" d={`M-4-4h${modules.size + 8}v${modules.size + 8}h-${modules.size + 8}z`} />
      <path d={path} />
    </svg>
  )
}

const QrCard = ({ table }: { table: number }) => (
  <div className="qr">
    <h2>Madina Hotel</h2>
    <Qr text={tableUrl(table)} />
    <b className="big">Table {table}</b>
    <p>Scan to see the menu and order</p>
  </div>
)

function TableQr() {
  const [printing, setPrinting] = useState<ReactNode>()
  const all = Array.from({ length: TABLES }, (_, i) => i + 1)
  const sheet = (list: number[]) => setPrinting(<div className="qrs">{list.map((t) => <QrCard key={t} table={t} />)}</div>)
  return (
    <>
      <div className="row head">
        <h1 className="page">Table QR</h1>
        <button onClick={() => sheet(all)}><Printer size={18} /> Print all {TABLES}</button>
      </div>
      <p className="note">
        Print these after the app has its final web address. In this demo a customer’s phone keeps its own orders, so
        they will not reach the kitchen.
      </p>
      <div className="qrs">
        {all.map((t) => (
          <div className="card" key={t}>
            <QrCard table={t} />
            <div className="row">
              <a href={tableUrl(t)} target="_blank" rel="noopener">Open menu</a>
              <button aria-label={`Print QR for table ${t}`} onClick={() => sheet([t])}><Printer size={18} /> Print</button>
            </div>
          </div>
        ))}
      </div>
      {printing && <Print onDone={() => setPrinting(undefined)}>{printing}</Print>}
    </>
  )
}

function Settings() {
  const { act, busy } = useAct('owner')
  return (
    <div className="narrow">
      <h1 className="page">Settings</h1>
      <section className="card">
        <h2>Load sample data</h2>
        <p>Fills the app with a made-up week of bills and a few live tables. Replaces what is here now, including menu changes.</p>
        <button disabled={busy} onClick={() => confirm('Replace everything on this device with sample data?') && act({ type: 'sample' }, 'Sample data loaded.')}>
          Load sample data
        </button>
      </section>
      <section className="card">
        <h2>Clear everything</h2>
        <p>Removes all orders, bills and menu changes on this device. This cannot be undone.</p>
        <button className="danger" disabled={busy} onClick={() => confirm('Delete all orders, bills and menu changes on this device?') && act({ type: 'reset' }, 'Everything cleared.')}>
          Clear everything
        </button>
      </section>
    </div>
  )
}
