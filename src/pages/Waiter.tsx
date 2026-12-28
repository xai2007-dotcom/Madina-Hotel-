import { ArrowLeft, Check, Plus } from 'lucide-react'
import { useState } from 'react'
import { brand } from '../brand'
import { isTable, ONLINE_APPS, ordersTotal, placeName, tableList } from '../lib/engine'
import { money, plural } from '../lib/format'
import { ask } from '../lib/lang'
import { useHotel } from '../lib/store'
import type { OnlineApp, Order } from '../lib/types'
import { CartPanel, useDraft } from '../ui/CartPanel'
import { Calls, OnlineOrder, Sheet, TableBill, useAct } from '../ui/common'
import { StaffBar } from '../ui/Gate'
import { MenuList } from '../ui/MenuList'
import { LockedPhone } from '../ui/LockedPhone'
import { OrderAlert } from '../ui/OrderAlert'

export function Waiter() {
  const hotel = useHotel()
  const [table, setTable] = useState(0)
  const [app, setApp] = useState<OnlineApp>()
  return (
    <>
      <StaffBar section="waiter" />
      <main className="wrap">
        <OrderAlert role="waiter" />
        <Calls role="waiter" />
        {app ? (
          <OnlineView app={app} onBack={() => { setApp(undefined); scrollTo(0, 0) }} />
        ) : isTable(hotel, table) ? (
          <TableView key={table} table={table} onBack={() => setTable(0)} />
        ) : (
          <Floor onPick={setTable} onOnline={setApp} />
        )}
      </main>
    </>
  )
}

function Floor({ onPick, onOnline }: { onPick: (t: number) => void; onOnline: (app: OnlineApp) => void }) {
  const hotel = useHotel()
  const { orders } = hotel
  return (
    <>
      <LockedPhone />
      {brand.onlineOrders && <div className="onlineadd">
        {ONLINE_APPS.map((app) => (
          <button key={app} className={`app ${app}`} onClick={() => { onOnline(app); scrollTo(0, 0) }}><Plus size={18} /> {app} order</button>
        ))}
      </div>}
      {orders.filter((o) => o.online).map((o) => <OnlineOrder key={o.id} order={o}><OrderAction order={o} /></OnlineOrder>)}
      <h1 className="page">Tables</h1>
      <div className="arches floor">
        {tableList(hotel).map((t) => {
          const group = orders.filter((o) => o.table === t)
          const ready = group.filter((o) => o.status === 2).length
          const served = group.length > 0 && group.every((o) => o.status === 3)
          return (
            <button
              key={t}
              className={`arch ${ready ? 'ready' : served ? 'served' : group.length ? 'busy' : ''}`}
              onClick={() => {
                onPick(t)
                scrollTo(0, 0)
              }}
            >
              <b>{t}</b>
              <span>{ready ? `${ready} ready to serve` : served ? 'All served' : group.length ? 'In kitchen' : 'Free'}</span>
              <small>{group.length ? money(ordersTotal(group)) : 'Start order'}</small>
            </button>
          )
        })}
      </div>
    </>
  )
}

/** The next thing a waiter can do with an order. */
function OrderAction({ order: o }: { order: Order }) {
  const { act, busy } = useAct('waiter')
  if (o.status === 2)
    return (
      <button className="primary" disabled={busy} onClick={() => act({ type: 'advance', id: o.id, from: 2 }, o.online ? `${placeName(o)} given to the rider.` : `Order #${o.no} served.`)}>
        <Check size={18} /> {o.online ? 'Given to rider' : 'Mark served'}
      </button>
    )
  return o.status === 0 && (
    <button className="quiet" disabled={busy} onClick={() => ask(`Cancel order #${o.no}?`) && act({ type: 'cancel', id: o.id }, `Order #${o.no} cancelled.`)}>
      Cancel order
    </button>
  )
}

/** Types an order from the Swiggy or Zomato tablet into the kitchen. */
function OnlineView({ app, onBack }: { app: OnlineApp; onBack: () => void }) {
  const { menu, orders } = useHotel()
  const [review, setReview] = useState(false)
  const [ref, setRef] = useState('')
  const [amount, setAmount] = useState('')
  const d = useDraft(0, 'waiter')
  const online = { app, ref, amount: Number(amount) || d.total }
  const missing = !ref
    ? `Enter the ${app} order number`
    : orders.some((o) => o.online?.app === app && o.online.ref === ref) ? 'This order number is already added' : undefined
  return (
    <>
      <div className="row head">
        <button onClick={() => (!d.count || ask(`Discard this ${app} order?`)) && onBack()}><ArrowLeft size={18} /> Tables</button>
        <h1 className="page">{app} order</h1>
      </div>
      <MenuList menu={menu} cart={d.draft.cart} setCart={d.setCart} />
      {d.count > 0 && (
        <button className="primary dock" onClick={() => setReview(true)}>
          {plural(d.count, 'item')} · {money(d.total)}
          <span>Review order</span>
        </button>
      )}
      {review && (
        <Sheet title={`${app}: check order`} onClose={() => setReview(false)}>
          <CartPanel d={d} label="Send to kitchen" online={online} missing={missing} onSent={onBack}>
            <div className="formrow">
              <label className="field">Order number
                <input autoCapitalize="characters" autoComplete="off" value={ref} onChange={(e) => setRef(e.target.value.replace(/[^A-Za-z0-9-]/g, '').slice(0, 20))} />
              </label>
              <label className="field">{app} bill in ₹
                <input inputMode="numeric" placeholder={String(d.total)} value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 5))} />
              </label>
            </div>
          </CartPanel>
        </Sheet>
      )}
    </>
  )
}

function TableView({ table, onBack }: { table: number; onBack: () => void }) {
  const hotel = useHotel()
  const { menu, orders } = hotel
  const [adding, setAdding] = useState(() => !orders.some((o) => o.table === table))
  const [review, setReview] = useState(false)
  const d = useDraft(table, 'waiter')
  const group = orders.filter((o) => o.table === table)
  const back = () => {
    if (d.count && !ask(`Discard the unsent items for table ${table}?`)) return
    onBack()
  }
  return (
    <>
      <div className="row head">
        <button onClick={back}><ArrowLeft size={18} /> Tables</button>
        <h1 className="page">Table {table}</h1>
        <b>{group.length ? money(ordersTotal(group)) : 'Free'}</b>
      </div>
      {group.length > 0 && (
        <TableBill
          orders={group}
          actions={(o) => <OrderAction order={o} />}
        />
      )}
      {adding ? (
        <MenuList menu={menu} cart={d.draft.cart} setCart={d.setCart} catering />
      ) : (
        <button className="primary" onClick={() => setAdding(true)}>{group.length ? 'Add more to this bill' : 'Add items'}</button>
      )}
      {d.count > 0 && (
        <button className="primary dock" onClick={() => setReview(true)}>
          {plural(d.count, 'item')} · {money(d.total)}
          <span>Review order</span>
        </button>
      )}
      {review && (
        <Sheet title={`Table ${table}: check order`} onClose={() => setReview(false)}>
          <CartPanel
            d={d}
            already={ordersTotal(group)}
            label="Send to kitchen"
            onSent={() => {
              setReview(false)
              setAdding(false)
              scrollTo(0, 0)
            }}
          />
        </Sheet>
      )}
    </>
  )
}
