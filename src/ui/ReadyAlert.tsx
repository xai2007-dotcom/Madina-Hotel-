import { BellRing, Check } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { brand } from '../brand'
import { dishText } from '../lib/lang'
import { play } from '../lib/sound'
import { counterOrders, placeName } from '../lib/engine'
import { useHotel } from '../lib/store'
import { Sheet, useAct } from './common'

const SEEN = `${brand.id}:ready-seen`
const readSeen = (): string[] => JSON.parse(sessionStorage.getItem(SEEN) ?? '[]')

/** Rings until the waiter answers when the kitchen finishes an order they took, or one a customer sent. */
export function ReadyAlert({ counter = false }: { /** Only counter orders, for the owner's desk. */ counter?: boolean }) {
  const { orders, me } = useHotel()
  const { act, busy } = useAct('waiter')
  const [seen, setSeen] = useState(readSeen)
  const ready = orders.filter((o) => o.status === 2 && (o.billId ? me.role === 'owner' : !counter && (!o.by || o.by === me.name)) && !seen.includes(o.id))
  const ringing = ready.length > 0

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
      if (audio.current?.state === 'running') play(audio.current, [1047, 1319, 1568, 1047, 1319, 1568], 0.16, 0.6)
      navigator.vibrate?.([400, 150, 400])
    }
    ring()
    const timer = setInterval(ring, 2000)
    return () => {
      clearInterval(timer)
      navigator.vibrate?.(0)
    }
  }, [ringing, sound])

  // Take down notifications for orders that are answered or served.
  const waiting = ready.map((o) => `ready-${o.id}`).join()
  useEffect(() => {
    void navigator.serviceWorker?.getRegistration().then(async (worker) => {
      for (const n of (await worker?.getNotifications()) ?? []) if (n.tag.startsWith('ready-') && !waiting.split(',').includes(n.tag)) n.close()
    })
  }, [waiting])

  const answer = () => {
    const next = [...seen, ...ready.map((o) => o.id)].slice(-200)
    sessionStorage.setItem(SEEN, JSON.stringify(next))
    setSeen(next)
  }
  return (
    <>
      {!sound && (!counter || counterOrders(orders).length > 0) && <button className="soundoff"><BellRing size={20} /> Tap here to turn on the order ready bell</button>}
      {ringing && (
        <Sheet title="Order ready" onClose={answer}>
          <div className="readyalert" role="alert">
            <BellRing size={44} />
            {ready.map((o) => (
              <div key={o.id}>
                <h3>{placeName(o)} is ready</h3>
                <p>#{o.no}: {o.lines.map((l) => `${l.qty} × ${dishText(l.name)}`).join(', ')}</p>
                <button disabled={busy} onClick={() => act({ type: 'advance', id: o.id, from: 2 }, o.online ? `${placeName(o)} given to the rider.` : o.billId ? `Order #${o.no} handed over.` : `Table ${o.table} served.`)}>
                  <Check size={18} /> {o.online ? 'Given to rider' : o.billId ? 'Handed over' : 'Mark served'}
                </button>
              </div>
            ))}
            <button className="primary" onClick={answer}>OK, stop the bell</button>
          </div>
        </Sheet>
      )}
    </>
  )
}
