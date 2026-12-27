import { BellRing, ReceiptText, ShoppingBag, Utensils } from 'lucide-react'
import { useState } from 'react'
import { brand } from '../brand'
import { billTotals, lineCount, ordersTotal, STATUS } from '../lib/engine'
import { money, plural } from '../lib/format'
import { useHotel } from '../lib/store'
import type { CallKind, Order } from '../lib/types'
import { CartPanel, useDraft } from '../ui/CartPanel'
import { Header, Sheet, Ticket, useAct } from '../ui/common'
import { MenuList } from '../ui/MenuList'

function CallButton({ table, kind }: { table: number; kind: CallKind }) {
  const { calls } = useHotel()
  const { act, busy } = useAct('guest')
  const sent = calls.some((c) => c.table === table && c.kind === kind)
  return (
    <button disabled={sent || busy} onClick={() => act({ type: 'call', id: crypto.randomUUID(), table, kind })}>
      {kind === 'Bill' ? <ReceiptText size={18} /> : <BellRing size={18} />}
      {kind === 'Bill' ? (sent ? 'Bill requested' : 'Request bill') : sent ? 'Waiter called' : 'Call waiter'}
    </button>
  )
}

const Progress = ({ order }: { order: Order }) => (
  <ol className="progress" aria-label={`Order status: ${STATUS[order.status]}`}>
    {STATUS.map((s, i) => (
      <li key={s} className={i <= order.status ? 'done' : ''} aria-current={i === order.status ? 'step' : undefined}>
        {s}
      </li>
    ))}
  </ol>
)

export function Customer({ table }: { table: number }) {
  const { menu, orders, settings } = useHotel()
  const [tab, setTab] = useState<'menu' | 'orders'>('menu')
  const [open, setOpen] = useState(false)
  const d = useDraft(table, 'guest')
  const mine = orders.filter((o) => o.table === table)
  const bill = billTotals(ordersTotal(mine), 0, settings.taxPercent)
  const go = (t: typeof tab) => {
    setTab(t)
    setOpen(false)
    scrollTo(0, 0)
  }
  return (
    <>
      <Header sub={brand.area}>
        <div className="tablebadge" aria-label={`Table ${table}`}>
          <small>Table</small>
          {table}
        </div>
      </Header>
      <nav className="tabs guest" aria-label="Sections">
        <button aria-current={tab === 'menu' ? 'page' : undefined} onClick={() => go('menu')}>
          <Utensils size={20} /> Menu
        </button>
        <button aria-current={tab === 'orders' ? 'page' : undefined} onClick={() => go('orders')}>
          <ReceiptText size={20} /> Orders{mine.length > 0 && ` (${mine.length})`}
        </button>
      </nav>
      <main className="wrap">
        {tab === 'menu' ? (
          <div className="layout">
            <div>
              <div className="hero">
                <img src="./food/hero.webp" alt="" />
                <div>
                  <h1>
                    <span>{brand.name}</span>
                    What will you have?
                  </h1>
                  <CallButton table={table} kind="Waiter" />
                </div>
              </div>
              <MenuList menu={menu} cart={d.draft.cart} setCart={d.setCart} />
            </div>
            <aside className="card">
              <h2>Your cart</h2>
              <CartPanel d={d} label="Place order" onSent={() => go('orders')} />
            </aside>
          </div>
        ) : (
          <div className="narrow">
            <h1 className="page">Table {table} orders</h1>
            {mine.length ? (
              <>
                {mine.length > 1 && <p className="muted">{mine.length} orders, one bill</p>}
                {mine.map((o) => (
                  <Ticket key={o.id} order={o}>
                    <Progress order={o} />
                  </Ticket>
                ))}
                <div className="card">
                  {bill.tax > 0 && <div className="row muted"><span>Tax {settings.taxPercent}%</span><span>{money(bill.tax)}</span></div>}
                  <div className="row total">
                    <span>{plural(lineCount(mine.flatMap((o) => o.lines)), 'item')}</span>
                    <b>{money(bill.amount)}</b>
                  </div>
                  <p className="muted">Pay at the counter.</p>
                  <div className="row">
                    <CallButton table={table} kind="Bill" />
                    <CallButton table={table} kind="Waiter" />
                  </div>
                </div>
              </>
            ) : (
              <div className="empty">
                <p>No open orders for this table.</p>
                <button className="primary" onClick={() => go('menu')}>See the menu</button>
              </div>
            )}
          </div>
        )}
      </main>
      {tab === 'menu' && d.count > 0 && (
        <button className="primary dock guest" onClick={() => setOpen(true)}>
          <ShoppingBag size={20} /> {plural(d.count, 'item')} · {money(d.total)}
          <span>View cart</span>
        </button>
      )}
      {open && (
        <Sheet title="Your cart" onClose={() => setOpen(false)}>
          <CartPanel d={d} label="Place order" onSent={() => go('orders')} />
        </Sheet>
      )}
    </>
  )
}
