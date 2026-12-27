import { Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { cartKey, placeName } from '../lib/engine'
import { clock, dayOf, dueTime } from '../lib/format'
import { dishText } from '../lib/lang'
import { play } from '../lib/sound'
import { useHotel } from '../lib/store'
import type { Order, Status } from '../lib/types'
import { Calls, useAct, useNow } from '../ui/common'
import { StaffBar } from '../ui/Gate'

const COLUMNS: { status: Status; title: string; button: string; empty: string }[] = [
  { status: 0, title: 'New', button: 'Start preparing', empty: 'No new orders' },
  { status: 1, title: 'Preparing', button: 'Mark ready', empty: 'Nothing cooking' },
  { status: 2, title: 'Ready', button: 'Mark served', empty: 'Nothing waiting' },
]

const chime = (audio: AudioContext) => play(audio, [880, 1175], 0.18, 0.35)

export function Kitchen() {
  const { orders } = useHotel()
  const now = useNow()
  const [stage, setStage] = useState<Status>(0) // the one column a phone shows
  // Browsers only allow sound after a tap, so the alert has to be switched on.
  const [audio, setAudio] = useState<AudioContext>()
  const newest = Math.max(0, ...orders.map((o) => o.no))
  const seen = useRef(newest)
  useEffect(() => {
    if (audio && newest > seen.current) chime(audio)
    seen.current = newest
  }, [newest, audio])
  const toggle = () => {
    if (audio) {
      void audio.close()
      setAudio(undefined)
    } else {
      const next = new AudioContext()
      chime(next)
      setAudio(next)
    }
  }
  return (
    <div className="kitchen">
      <StaffBar section="kitchen">
        <button className="ghost" aria-label="Sound" aria-pressed={!!audio} onClick={toggle}>
          {audio ? <Volume2 size={20} /> : <VolumeX size={20} />} <span className="roomy">{audio ? 'Sound on' : 'Sound off'}</span>
        </button>
      </StaffBar>
      <main className="wrap wide">
        <Calls role="kitchen" />
        <h1 className="sr">Kitchen orders</h1>
        <Booked now={now} />
        <div className="stages">
          {COLUMNS.map((c) => {
            const count = orders.filter((o) => o.status === c.status).length
            return (
              <button key={c.status} aria-pressed={stage === c.status} className={c.status === 0 && count ? 'waiting' : ''} onClick={() => { setStage(c.status); scrollTo(0, 0) }}>
                {c.title} <b>{count}</b>
              </button>
            )
          })}
        </div>
        <div className="columns">
          {COLUMNS.map((c) => {
            const list = orders.filter((o) => o.status === c.status)
            return (
              <section key={c.status} className={`col s${c.status}${stage === c.status ? ' on' : ''}`}>
                <h2>
                  {c.title} <span>{list.length}</span>
                </h2>
                {list.map((o) => (
                  <Card key={o.id} order={o} button={c.button} now={now} />
                ))}
                {!list.length && <p className="empty">{c.empty}</p>}
              </section>
            )
          })}
        </div>
      </main>
    </div>
  )
}

/** Catering for today and tomorrow, so the kitchen can plan. */
function Booked({ now }: { now: number }) {
  const { bookings } = useHotel()
  const list = bookings.filter((b) => b.status === 'open' && dayOf(b.due) <= dayOf(now) + 1).sort((a, b) => a.due - b.due)
  if (!list.length) return null
  return (
    <details className="booked">
      <summary>Catering today and tomorrow ({list.length})</summary>
      {list.map((b) => {
        const days = dayOf(b.due) - dayOf(now)
        return (
          <article className="kcard" key={b.id}>
            <div className="row">
              <b className="big">{days < 0 ? dueTime(b.due) : `${days ? 'Tomorrow' : 'Today'}, ${clock(b.due)}`}</b>
              <span>#{b.no}</span>
            </div>
            <p translate="no">{b.name}</p>
            <ul className="lines">{b.lines.map((l) => <li key={cartKey(l)}><span><b>{l.qty}</b> × {dishText(l.name)}</span></li>)}</ul>
            {b.note && <p className="note" translate="no">{b.note}</p>}
          </article>
        )
      })}
    </details>
  )
}

function Card({ order: o, button, now }: { order: Order; button: string; now: number }) {
  const { act, busy } = useAct('kitchen')
  const { orders } = useHotel()
  const added = o.table > 0 && orders.some((x) => x.table === o.table && x.no < o.no)
  const mins = Math.max(0, Math.floor((now - o.placedAt) / 60_000))
  return (
    <article className="kcard">
      <div className="row">
        <b className="big">{placeName(o)}</b>
        <span>#{o.no}</span>
        <span className={mins >= 20 ? 'age late' : 'age'}>{mins < 1 ? 'Just now' : `${mins} min`}</span>
      </div>
      {added && <p className="addedtag">Extra for this table</p>}
      <ul className="lines">
        {o.lines.map((l) => (
          <li key={l.name}>
            <span><b>{l.qty}</b> × {dishText(l.name)}</span>
          </li>
        ))}
      </ul>
      {o.note && <p className="note" translate="no">{o.note}</p>}
      <button className="primary" disabled={busy} onClick={() => act({ type: 'advance', id: o.id, from: o.status })}>
        {o.online && o.status === 2 ? 'Given to rider' : o.billId && o.status === 2 ? 'Handed over' : button}
      </button>
    </article>
  )
}
