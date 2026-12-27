import { ArrowLeft, Check } from 'lucide-react'
import { useState } from 'react'
import { isTable, ordersTotal, tableList } from '../lib/engine'
import { money, plural } from '../lib/format'
import { useHotel } from '../lib/store'
import { CartPanel, useDraft } from '../ui/CartPanel'
import { Calls, Sheet, TableBill, useAct } from '../ui/common'
import { StaffBar } from '../ui/Gate'
import { MenuList } from '../ui/MenuList'
import { LockedPhone } from '../ui/LockedPhone'
import { ReadyAlert } from '../ui/ReadyAlert'

export function Waiter() {
  const hotel = useHotel()
  const [table, setTable] = useState(0)
  return (
    <>
      <StaffBar section="waiter" />
      <main className="wrap">
        <ReadyAlert />
        <Calls role="waiter" />
        {isTable(hotel, table) ? <TableView key={table} table={table} onBack={() => setTable(0)} /> : <Floor onPick={setTable} />}
      </main>
    </>
  )
}

function Floor({ onPick }: { onPick: (t: number) => void }) {
  const hotel = useHotel()
  const { orders } = hotel
  return (
    <>
      <LockedPhone />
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

function TableView({ table, onBack }: { table: number; onBack: () => void }) {
  const hotel = useHotel()
  const { menu, orders } = hotel
  const { act, busy } = useAct('waiter')
  const [adding, setAdding] = useState(() => !orders.some((o) => o.table === table))
  const [review, setReview] = useState(false)
  const d = useDraft(table, 'waiter')
  const group = orders.filter((o) => o.table === table)
  const back = () => {
    if (d.count && !confirm(`Discard the unsent items for table ${table}?`)) return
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
          actions={(o) =>
            o.status === 2 ? (
              <button className="primary" disabled={busy} onClick={() => act({ type: 'advance', id: o.id, from: 2 }, `Order #${o.no} served.`)}>
                <Check size={18} /> Mark served
              </button>
            ) : (
              o.status === 0 && (
                <button className="quiet" disabled={busy} onClick={() => confirm(`Cancel order #${o.no}?`) && act({ type: 'cancel', id: o.id }, `Order #${o.no} cancelled.`)}>
                  Cancel order
                </button>
              )
            )
          }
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
