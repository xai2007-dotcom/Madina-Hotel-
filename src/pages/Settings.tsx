import { ArrowLeft, ChevronRight, Pencil, Plus, Printer, Trash2, Undo2 } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { changePrices, MAX_TABLES, ordersToday, planOf, PLANS, tableList } from '../lib/engine'
import { dateTime, dayLabel, dayOf, money, plural } from '../lib/format'
import { CATEGORIES } from '../lib/menu'
import { hashPin, validPin } from '../lib/session'
import { store, useHotel } from '../lib/store'
import type { Category, Dish, DishInput, PriceChange, Settings as SettingsData, Staff } from '../lib/types'
import { notify, Print, Sheet, Switch, useAct, useNow, VegMark } from '../ui/common'
import { PinInput } from '../ui/Gate'
import { Qr } from '../ui/Qr'

type Page = 'menu' | 'staff' | 'plan' | 'bill' | 'qr' | 'pin' | 'data'

export function Settings() {
  const hotel = useHotel()
  const now = useNow(60_000)
  const [page, setPage] = useState<Page>()
  const open = (p?: Page) => {
    setPage(p)
    scrollTo(0, 0)
  }
  const plan = planOf(hotel)
  const off = hotel.menu.filter((d) => d.soldOut).length
  const pages: { id: Page; title: string; about: string; view: ReactNode }[] = [
    { id: 'menu', title: 'Menu and prices', about: `${plural(hotel.menu.length, 'item')}${off ? `, ${off} sold out` : ''}`, view: <MenuSettings /> },
    { id: 'staff', title: 'Waiters and kitchen staff', about: hotel.staff.length ? `${hotel.staff.filter((x) => x.active).length} active` : 'Nobody added yet', view: <StaffSettings /> },
    { id: 'plan', title: 'Subscription', about: `${plan.name}, ${ordersToday(hotel, now).toLocaleString('en-IN')} orders today`, view: <PlanSettings /> },
    { id: 'bill', title: 'Hotel, tables and bill', about: `${plural(hotel.settings.tables, 'table')}, tax ${hotel.settings.taxPercent}%`, view: <BillSettings /> },
    { id: 'qr', title: 'Table QR ordering', about: hotel.settings.qrOrdering ? 'On' : 'Off', view: <QrSettings /> },
    { id: 'pin', title: 'Owner PIN', about: 'Change the PIN for this section', view: <PinSettings /> },
    { id: 'data', title: 'Backup and demo data', about: hotel.demo ? 'Demo data is loaded' : 'Download, restore or clear', view: <DataSettings /> },
  ]
  const current = pages.find((p) => p.id === page)
  if (current)
    return (
      <div className="narrow">
        <button onClick={() => open()}><ArrowLeft size={18} /> Settings</button>
        <h1 className="page">{current.title}</h1>
        {current.view}
      </div>
    )
  return (
    <div className="narrow">
      <h1 className="page">Settings</h1>
      <div className="settings">
        {pages.map((p) => (
          <button key={p.id} onClick={() => open(p.id)}>
            <span>{p.title}<small>{p.about}</small></span>
            <ChevronRight size={20} />
          </button>
        ))}
      </div>
    </div>
  )
}

/* Menu and prices */

function MenuSettings() {
  const { menu } = useHotel()
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Dish | 'new'>()
  const { act, busy } = useAct('owner')
  const shown = menu.filter((d) => d.name.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <>
      <PriceTool />
      <div className="row head">
        <label className="search">
          <input type="search" placeholder="Search items" aria-label="Search items" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <button className="go" onClick={() => setEditing('new')}><Plus size={18} /> Add item</button>
      </div>
      {!shown.length && <p className="empty">No item matches.</p>}
      {CATEGORIES.map((c) => {
        const list = shown.filter((d) => d.category === c)
        return list.length > 0 && (
          <section key={c}>
            <h2>{c}</h2>
            <ul className="dishes">
              {list.map((d) => (
                <li key={d.id} className={d.soldOut ? 'dish off' : 'dish'}>
                  <div className="grow">
                    <b><VegMark veg={d.veg} /> {d.name}</b>
                    <span>{money(d.price)}{d.soldOut && ', sold out'}</span>
                  </div>
                  <button className="icon" aria-label={`Edit ${d.name}`} onClick={() => setEditing(d)}><Pencil size={18} /></button>
                  <Switch label={`${d.name} available`} on={!d.soldOut} disabled={busy} onChange={(on) => act({ type: 'soldOut', dishId: d.id, value: !on })} />
                </li>
              ))}
            </ul>
          </section>
        )
      })}
      {editing && <DishForm dish={editing === 'new' ? undefined : editing} onClose={() => setEditing(undefined)} />}
    </>
  )
}

function PriceTool() {
  const { menu, undoPrices } = useHotel()
  const { act, busy } = useAct('owner')
  const [direction, setDirection] = useState<PriceChange['direction']>('less')
  const [unit, setUnit] = useState<PriceChange['unit']>('percent')
  const [text, setText] = useState('')
  const [category, setCategory] = useState<PriceChange['category']>('All')
  const change: PriceChange = { direction, unit, value: Number(text), category }
  const after = changePrices(menu, change)
  const changed = text ? after.filter((d, i) => d.price !== menu[i].price) : []
  const examples = changed.slice(0, 3)
  const amount = unit === 'percent' ? `${text}%` : money(Number(text))
  return (
    <section className="card tool">
      <h2>Change all prices together</h2>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (!confirm(`${direction === 'less' ? 'Reduce' : 'Increase'} ${plural(changed.length, 'price')} by ${amount}?`)) return
          if (await act({ type: 'bulkPrice', change }, `${plural(changed.length, 'price')} changed.`)) setText('')
        }}
      >
        <div className="formrow">
          <label className="field">Change
            <select value={direction} onChange={(e) => setDirection(e.target.value as typeof direction)}>
              <option value="less">Reduce by</option>
              <option value="more">Increase by</option>
            </select>
          </label>
          <label className="field">Amount
            <input inputMode="numeric" placeholder="20" value={text} onChange={(e) => setText(e.target.value.replace(/\D/g, '').slice(0, 4))} />
          </label>
          <label className="field">In
            <select value={unit} onChange={(e) => setUnit(e.target.value as typeof unit)}>
              <option value="percent">% percent</option>
              <option value="rupees">₹ rupees</option>
            </select>
          </label>
          <label className="field">For
            <select value={category} onChange={(e) => setCategory(e.target.value as typeof category)}>
              <option value="All">All items</option>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
        </div>
        {examples.length > 0 && (
          <ul className="lines">
            {examples.map((d) => (
              <li key={d.id}>
                <span>{d.name}</span>
                <span><s>{money(menu.find((m) => m.id === d.id)!.price)}</s> <b>{money(d.price)}</b></span>
              </li>
            ))}
          </ul>
        )}
        <button className="primary" disabled={busy || !changed.length}>
          {changed.length ? `Change ${plural(changed.length, 'price')}` : 'Enter an amount'}
        </button>
      </form>
      {undoPrices && (
        <button className="quiet" disabled={busy} onClick={() => confirm('Put back every price from before the last change?') && act({ type: 'undoPrices' }, 'Old prices are back.')}>
          <Undo2 size={18} /> Undo the last price change
        </button>
      )}
      <p className="muted">Orders already placed keep their old price.</p>
    </section>
  )
}

function DishForm({ dish, onClose }: { dish?: Dish; onClose: () => void }) {
  const { act, busy } = useAct('owner')
  const [d, setD] = useState<DishInput>(dish ?? { name: '', price: 0, veg: true, category: 'Main course' })
  const save = async (e: FormEvent) => {
    e.preventDefault()
    const ok = await act(dish ? { type: 'dishEdit', dishId: dish.id, dish: d } : { type: 'dishAdd', dish: d }, `${d.name.trim()} saved.`)
    if (ok) onClose()
  }
  return (
    <Sheet title={dish ? 'Edit item' : 'Add item'} onClose={onClose}>
      <form onSubmit={save}>
        <label className="field">Name
          <input required maxLength={60} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
        </label>
        <div className="formrow">
          <label className="field">Price in ₹
            <input required inputMode="numeric" value={d.price || ''} onChange={(e) => setD({ ...d, price: Number(e.target.value.replace(/\D/g, '').slice(0, 4)) })} />
          </label>
          <label className="field">Section
            <select value={d.category} onChange={(e) => setD({ ...d, category: e.target.value as Category })}>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
        </div>
        <fieldset className="methods two">
          <legend>Type</legend>
          {[true, false].map((veg) => (
            <label key={String(veg)}>
              <input type="radio" name="veg" checked={d.veg === veg} onChange={() => setD({ ...d, veg })} /> {veg ? 'Veg' : 'Non-veg'}
            </label>
          ))}
        </fieldset>
        <button className="primary" disabled={busy}>Save item</button>
      </form>
      {dish && (
        <button className="quiet" disabled={busy} onClick={async () => confirm(`Remove ${dish.name} from the menu? Old bills keep it.`) && (await act({ type: 'dishRemove', dishId: dish.id }, `${dish.name} removed.`)) && onClose()}>
          <Trash2 size={18} /> Remove from menu
        </button>
      )}
    </Sheet>
  )
}

/* Staff */

function StaffSettings() {
  const { staff } = useHotel()
  const { act, busy } = useAct('owner')
  const [editing, setEditing] = useState<Staff | 'new'>()
  return (
    <>
      <p className="muted">Each person logs in with their own PIN and sees only their section. You can open every section.</p>
      <ul className="dishes">
        {staff.map((x) => (
          <li key={x.id} className={x.active ? 'dish' : 'dish off'}>
            <div className="grow"><b>{x.name}</b><span>{x.role === 'waiter' ? 'Waiter' : 'Kitchen'}{!x.active && ', login off'}</span></div>
            <button className="icon" aria-label={`Edit ${x.name}`} onClick={() => setEditing(x)}><Pencil size={18} /></button>
            <Switch label={`${x.name} can log in`} on={x.active} disabled={busy} onChange={(active) => act({ type: 'staffSave', staff: { ...x, active } })} />
          </li>
        ))}
      </ul>
      <button className="primary" onClick={() => setEditing('new')}><Plus size={18} /> Add person</button>
      {editing && <StaffForm person={editing === 'new' ? undefined : editing} onClose={() => setEditing(undefined)} />}
    </>
  )
}

function StaffForm({ person, onClose }: { person?: Staff; onClose: () => void }) {
  const { act, busy } = useAct('owner')
  const [id] = useState(() => person?.id ?? crypto.randomUUID())
  const [name, setName] = useState(person?.name ?? '')
  const [role, setRole] = useState<Staff['role']>(person?.role ?? 'waiter')
  const [pin, setPin] = useState('')
  const [reset, setReset] = useState(!person)
  return (
    <Sheet title={person ? 'Edit person' : 'Add person'} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (reset && !validPin(pin)) return notify('Use a PIN of 4 to 6 digits.', true)
          const hashed = reset ? await hashPin(id, pin) : person!.pin
          if (await act({ type: 'staffSave', staff: { id, name, role, pin: hashed, active: person?.active ?? true } }, `${name.trim()} saved.`)) onClose()
        }}
      >
        <label className="field">Name
          <input required maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <fieldset className="methods two">
          <legend>Section</legend>
          {(['waiter', 'kitchen'] as const).map((r) => (
            <label key={r}>
              <input type="radio" name="role" checked={role === r} onChange={() => setRole(r)} /> {r === 'waiter' ? 'Waiter' : 'Kitchen'}
            </label>
          ))}
        </fieldset>
        {reset ? <PinInput label="PIN, 4 to 6 digits" value={pin} onChange={setPin} /> : (
          <button type="button" className="quiet" onClick={() => setReset(true)}>Set a new PIN</button>
        )}
        <button className="primary" disabled={busy}>Save</button>
      </form>
      {person && (
        <button className="quiet" disabled={busy} onClick={async () => confirm(`Remove ${person.name}?`) && (await act({ type: 'staffRemove', id }, `${person.name} removed.`)) && onClose()}>
          <Trash2 size={18} /> Remove person
        </button>
      )}
    </Sheet>
  )
}

/* Subscription */

const limitText = (limit: number) => (limit === Infinity ? 'No daily limit' : `Up to ${limit.toLocaleString('en-IN')} orders a day`)

export function Usage() {
  const hotel = useHotel()
  const used = ordersToday(hotel, useNow(60_000))
  const { limit } = planOf(hotel)
  const share = limit === Infinity ? 0 : used / limit
  return (
    <div className="usage">
      <div className="row">
        <span>Orders today</span>
        <b>{used.toLocaleString('en-IN')}{limit !== Infinity && ` of ${limit.toLocaleString('en-IN')}`}</b>
      </div>
      {limit !== Infinity && <div className="meter"><i style={{ width: `${Math.min(100, share * 100)}%` }} /></div>}
      {share >= 0.8 && (
        <p className="note">
          {share >= 1 ? 'Limit reached. New orders are blocked until midnight.' : 'Close to today’s limit.'} Upgrade in Settings, Subscription.
        </p>
      )}
    </div>
  )
}

function PlanSettings() {
  const { plan, planRequest } = useHotel()
  const { act, busy } = useAct('owner')
  const provider = useAct('admin')
  const rank = PLANS.findIndex((p) => p.id === plan)
  return (
    <>
      <div className="card"><Usage /></div>
      {PLANS.map((p, i) => (
        <section key={p.id} className={p.id === plan ? 'card plan now' : 'card plan'}>
          <div className="row">
            <h2>{p.name}</h2>
            <b className="big">{p.price ? money(p.price) : 'Included'}</b>
          </div>
          <p>{limitText(p.limit)}</p>
          {p.id === plan ? <b>Your plan</b> : p.id === planRequest ? (
            <>
              <p className="note">Upgrade requested. It turns on after your payment is confirmed.</p>
              <button className="quiet" disabled={busy} onClick={() => act({ type: 'planRequest' }, 'Request cancelled.')}>Cancel request</button>
            </>
          ) : i > rank ? (
            <button className="primary" disabled={busy} onClick={() => act({ type: 'planRequest', plan: p.id }, `${p.name} requested.`)}>Request upgrade</button>
          ) : null}
        </section>
      ))}
      {!store.shared && (
        <section className="card">
          <h2>Test without paying</h2>
          <p>Only for trying the limits on this device. This box goes away when the app is connected.</p>
          <div className="chips">
            {PLANS.map((p) => (
              <button key={p.id} className="chip" aria-pressed={p.id === plan} disabled={provider.busy} onClick={() => provider.act({ type: 'planActivate', plan: p.id }, `Testing the ${p.name} plan.`)}>
                {p.name}
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  )
}

/* Hotel, tables and bill */

function BillSettings() {
  const { settings } = useHotel()
  const { act, busy } = useAct('owner')
  const [s, setS] = useState<SettingsData>(settings)
  const text = (key: 'address' | 'phone' | 'gstin' | 'upiId' | 'receiptNote', label: string, max: number, hint?: string) => (
    <label className="field">{label}
      <input maxLength={max} value={s[key]} onChange={(e) => setS({ ...s, [key]: e.target.value })} />
      {hint && <small>{hint}</small>}
    </label>
  )
  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault()
        const { qrOrdering: _, ...patch } = s
        void act({ type: 'settings', patch: { ...patch, upiId: s.upiId.trim(), gstin: s.gstin.trim().toUpperCase() } }, 'Settings saved.')
      }}
    >
      <div className="formrow">
        <label className="field">Number of tables
          <input type="number" required min={1} max={MAX_TABLES} value={s.tables || ''} onChange={(e) => setS({ ...s, tables: Number(e.target.value) })} />
        </label>
        <label className="field">Tax added to bill, %
          <input type="number" required min={0} max={28} step={0.5} value={s.taxPercent} onChange={(e) => setS({ ...s, taxPercent: Number(e.target.value) })} />
        </label>
      </div>
      {text('upiId', 'UPI ID', 60, 'Shows a payment QR with the exact amount when you settle a bill.')}
      {text('address', 'Address on the bill', 120)}
      {text('phone', 'Phone on the bill', 20)}
      {text('gstin', 'GSTIN, if registered', 15)}
      {text('receiptNote', 'Message at the end of the bill', 100)}
      <button className="primary" disabled={busy}>Save</button>
    </form>
  )
}

/* Table QR */

const tableUrl = (t: number) => `${location.origin}${location.pathname}#/table/${t}`
const QrCard = ({ table }: { table: number }) => (
  <div className="qr">
    <h2>Madina Hotel</h2>
    <Qr text={tableUrl(table)} label={`QR code for table ${table}`} />
    <b className="big">Table {table}</b>
    <p>Scan to see the menu and order</p>
  </div>
)

function QrSettings() {
  const hotel = useHotel()
  const { act, busy } = useAct('owner')
  const [printing, setPrinting] = useState<number[]>()
  const on = hotel.settings.qrOrdering
  return (
    <>
      <div className="card row">
        <div>
          <b>Customers order from their phone</b>
          <p className="muted">{on ? 'Each table has a QR code below.' : 'Off. Waiters take all orders, and guests can only read the menu.'}</p>
        </div>
        <Switch label="Table QR ordering" on={on} disabled={busy} onChange={(qrOrdering) => act({ type: 'settings', patch: { qrOrdering } }, qrOrdering ? 'Table QR is on.' : 'Table QR is off.')} />
      </div>
      {on && (
        <>
          {!store.shared && <p className="note">Do not put these on tables yet. Until the shared database is connected, a customer’s order stays on their own phone.</p>}
          <button onClick={() => setPrinting(tableList(hotel))}><Printer size={18} /> Print all</button>
          <div className="qrs">
            {tableList(hotel).map((t) => (
              <div className="card" key={t}>
                <QrCard table={t} />
                <div className="row">
                  <a href={tableUrl(t)} target="_blank" rel="noopener">Open</a>
                  <button aria-label={`Print QR for table ${t}`} onClick={() => setPrinting([t])}><Printer size={18} /> Print</button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      {printing && <Print onDone={() => setPrinting(undefined)}><div className="qrs">{printing.map((t) => <QrCard key={t} table={t} />)}</div></Print>}
    </>
  )
}

/* Owner PIN */

function PinSettings() {
  const { ownerPin } = useHotel()
  const { act, busy } = useAct('owner')
  const [old, setOld] = useState('')
  const [pin, setPin] = useState('')
  return (
    <form
      className="card"
      onSubmit={async (e) => {
        e.preventDefault()
        if ((await hashPin('owner', old)) !== ownerPin) return notify('The current PIN is wrong.', true)
        if (!validPin(pin)) return notify('Use 4 to 6 digits.', true)
        if (await act({ type: 'ownerPin', pin: await hashPin('owner', pin) }, 'PIN changed.')) {
          setOld('')
          setPin('')
        }
      }}
    >
      <PinInput label="Current PIN" value={old} onChange={setOld} />
      <PinInput label="New PIN, 4 to 6 digits" value={pin} onChange={setPin} />
      <button className="primary" disabled={busy}>Change PIN</button>
      {!store.shared && <p className="muted">For now the PIN only keeps staff out of each other’s screens. Stronger login comes with the shared database.</p>}
    </form>
  )
}

/* Data */

function download(name: string, type: string, text: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}
const today = () => dayLabel(dayOf(Date.now()), { day: '2-digit', month: 'short', year: 'numeric' }).replaceAll(' ', '-')

function DataSettings() {
  const hotel = useHotel()
  const { act, busy } = useAct('owner')
  const empty = !hotel.orders.length && !hotel.bills.length
  const csv = () => {
    const rows = hotel.bills.map((b) => [b.no, dateTime(b.paidAt).replace(',', ''), dayLabel(dayOf(b.paidAt), { year: 'numeric' }), b.table, b.subtotal, b.discount, b.tax, b.amount, b.method])
    download(`madina-bills-${today()}.csv`, 'text/csv', [['Bill', 'Date', 'Year', 'Table', 'Subtotal', 'Discount', 'Tax', 'Collected', 'Paid by'], ...rows].map((r) => r.join()).join('\n'))
  }
  const restore = async (file?: File) => {
    if (!file) return
    try {
      const state = JSON.parse(await file.text())
      if (!Array.isArray(state.menu) || !Array.isArray(state.orders) || !Array.isArray(state.bills) || !state.settings || !state.ownerPin) throw Error()
      if (confirm('Replace everything in the app with this backup, including staff and PINs?')) await act({ type: 'restore', state }, 'Backup restored.')
    } catch {
      notify('That file is not a Madina Hotel backup.', true)
    }
  }
  return (
    <>
      <section className="card">
        <h2>Bills for Excel</h2>
        <p>{plural(hotel.bills.length, 'settled bill')} as a spreadsheet file.</p>
        <button disabled={!hotel.bills.length} onClick={csv}>Download bills</button>
      </section>
      <section className="card">
        <h2>Backup</h2>
        <p>Saves the menu, orders, bills, staff and settings in one file. Keep it private.</p>
        <div className="row wraps">
          <button onClick={() => download(`madina-backup-${today()}.json`, 'application/json', JSON.stringify(hotel))}>Download backup</button>
          <label className="button">Restore backup
            <input className="sr" type="file" accept="application/json,.json" onChange={(e) => { void restore(e.target.files?.[0]); e.target.value = '' }} />
          </label>
        </div>
      </section>
      <section className="card">
        <h2>{hotel.demo ? 'Remove demo data' : 'Demo data'}</h2>
        {hotel.demo ? (
          <>
            <p>Clears all orders and bills so you can start fresh. Your menu, staff and settings stay.</p>
            <button disabled={busy} onClick={() => confirm('Clear all orders and bills?') && act({ type: 'reset' }, 'Ready to start.')}>Remove demo data</button>
          </>
        ) : (
          <>
            <p>Fills the app with a made-up week so you can look around. Only works while there are no orders or bills.</p>
            <button disabled={busy || !empty} onClick={() => act({ type: 'sample' }, 'Demo data loaded.')}>Load demo data</button>
          </>
        )}
      </section>
      {!hotel.demo && !empty && (
        <section className="card">
          <h2>Clear orders and bills</h2>
          <p>Removes all sales history. Download a backup first. Your menu, staff and settings stay.</p>
          <button className="danger" disabled={busy} onClick={() => prompt('This deletes every order and bill for good. Type DELETE to continue.') === 'DELETE' && act({ type: 'reset' }, 'Orders and bills cleared.')}>
            Clear orders and bills
          </button>
        </section>
      )}
    </>
  )
}
