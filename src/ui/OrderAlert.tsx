import { BellRing, Check, CookingPot, ReceiptText } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { brand } from '../brand'
import { dishText } from '../lib/lang'
import { bell, BELLS } from '../lib/sound'
import { isCounter, placeName } from '../lib/engine'
import { useHotel } from '../lib/store'
import type { Order } from '../lib/types'
import { Sheet, useAct } from './common'

/**
 * Rings until someone answers. In the kitchen for every new order, at the waiter for a finished order
 * they took, or one a customer sent. The owner hears finished counter orders.
 */
export function OrderAlert({ role, onBill }: {
  role: 'waiter' | 'kitchen'
  /** On the owner's own page: only counter orders ring, and this opens their bill. */
  onBill?: (o: Order) => void
}) {
  const { orders, me } = useHotel()
  const { act, busy } = useAct(role)
  const kind = role === 'kitchen' ? 'new' : 'ready'
  const key = `${brand.id}:${kind}-seen`
  const [seen, setSeen] = useState<string[]>(() => JSON.parse(sessionStorage.getItem(key) ?? '[]'))
  const list = orders.filter((o) => (kind === 'new' ? o.status === 0 : o.status === 2 && (isCounter(o) ? me.role === 'owner' : !onBill && (!o.by || o.by === me.name))) && !seen.includes(o.id))
  const ringing = list.length > 0

  // Browsers only allow sound after a tap. Logging in counts, reopening the app does not.
  const audio = useRef<AudioContext>(undefined)
  const [sound, setSound] = useState(false)
  useEffect(() => {
    const ctx = new AudioContext()
    audio.current = ctx
    const check = () => setSound(ctx.state === 'running')
    const wake = () => void ctx.resume().catch(() => {}) // Fails only when already closed
    check()
    ctx.addEventListener('statechange', check)
    document.addEventListener('click', wake)
    return () => {
      document.removeEventListener('click', wake)
      ctx.removeEventListener('statechange', check)
      void ctx.close()
    }
  }, [])

  useEffect(() => {
    if (!ringing) return
    const ring = () => {
      if (audio.current?.state === 'running') bell(audio.current, BELLS[kind])
      navigator.vibrate?.([600, 150, 600])
    }
    ring()
    const timer = setInterval(ring, 2000)
    return () => {
      clearInterval(timer)
      navigator.vibrate?.(0)
    }
  }, [ringing, sound, kind])

  // Take down notifications for orders that are answered or done.
  const waiting = list.map((o) => `${kind}-${o.id}`).join()
  useEffect(() => {
    void navigator.serviceWorker?.getRegistration().then(async (worker) => {
      for (const n of (await worker?.getNotifications()) ?? []) if (n.tag.startsWith(`${kind}-`) && !waiting.split(',').includes(n.tag)) n.close()
    })
  }, [waiting, kind])

  const answer = (done = list) => {
    const next = [...seen, ...done.map((o) => o.id)].slice(-200)
    sessionStorage.setItem(key, JSON.stringify(next))
    setSeen(next)
  }
  return (
    <>
      {!sound && (!onBill || orders.some(isCounter)) && <button className="soundoff"><BellRing size={20} /> Tap here to turn on the bell</button>}
      {ringing && (
        <Sheet title={kind === 'new' ? 'New order' : 'Order ready'} onClose={() => answer()}>
          <div className="readyalert" role="alert">
            <BellRing size={44} />
            {list.map((o) => (
              <div key={o.id}>
                <h3>{kind === 'new' ? placeName(o) : `${placeName(o)} is ready`}</h3>
                <p>#{o.no}: {o.lines.map((l) => `${l.qty} × ${dishText(l.name)}`).join(', ')}</p>
                {kind === 'new' && o.note && <p className="note" translate="no">{o.note}</p>}
                {kind === 'new' ? (
                  <button disabled={busy} onClick={() => act({ type: 'advance', id: o.id, from: 0 })}><CookingPot size={18} /> Start preparing</button>
                ) : onBill ? (
                  <button onClick={() => { answer([o]); onBill(o) }}><ReceiptText size={18} /> Open the bill</button>
                ) : (
                  <button disabled={busy} onClick={() => act({ type: 'advance', id: o.id, from: 2 }, o.online ? `${placeName(o)} given to the rider.` : isCounter(o) ? `Order #${o.no} handed over.` : `Table ${o.table} served.`)}>
                    <Check size={18} /> {o.online ? 'Given to rider' : isCounter(o) ? 'Handed over' : 'Mark served'}
                  </button>
                )}
              </div>
            ))}
            <button className="primary" onClick={() => answer()}>OK, stop the bell</button>
          </div>
        </Sheet>
      )}
    </>
  )
}
