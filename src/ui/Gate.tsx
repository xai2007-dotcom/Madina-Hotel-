import { LogOut } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { hashPin, setSession, useSession, validPin } from '../lib/session'
import { useHotel } from '../lib/store'
import { Header, notify, useAct } from './common'

type Section = 'owner' | 'waiter' | 'kitchen'
const TITLE = { owner: 'Owner', waiter: 'Waiter', kitchen: 'Kitchen' }

export const PinInput = ({ label, value, onChange, autoFocus }: {
  label: string
  value: string
  onChange: (v: string) => void
  autoFocus?: boolean
}) => (
  <label className="field">
    {label}
    <input type="password" inputMode="numeric" autoComplete="off" maxLength={6} required autoFocus={autoFocus} value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))} />
  </label>
)

/** Shows a staff screen to the right person, or asks them to log in. The owner can open every section. */
export function Gate({ section, children }: { section: Section; children: ReactNode }) {
  const hotel = useHotel()
  const session = useSession(hotel)
  if (session && (session.role === 'owner' || session.role === section)) return children
  return (
    <>
      <Header sub={TITLE[section]} />
      <main className="wrap">
        <div className="login card">
          {hotel.ownerPin ? <Login key={section} section={section} /> : section === 'owner' ? <FirstPin /> : (
            <>
              <h1>Set up the owner first</h1>
              <p>The owner creates a PIN, then adds waiters and kitchen staff in Settings.</p>
              <a href="#/owner">Go to owner setup</a>
            </>
          )}
        </div>
      </main>
    </>
  )
}

function FirstPin() {
  const { act, busy } = useAct('owner')
  const [pin, setPin] = useState('')
  const [again, setAgain] = useState('')
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        if (!validPin(pin)) return notify('Use 4 to 6 digits.', true)
        if (pin !== again) return notify('The two PINs do not match.', true)
        if (await act({ type: 'ownerPin', pin: await hashPin('owner', pin) })) setSession('owner')
      }}
    >
      <h1>Create the owner PIN</h1>
      <p>You will need it to open the owner section. Write it down: it cannot be recovered.</p>
      <PinInput label="New PIN, 4 to 6 digits" value={pin} onChange={setPin} autoFocus />
      <PinInput label="Same PIN again" value={again} onChange={setAgain} />
      <button className="primary" disabled={busy}>Save and open</button>
    </form>
  )
}

function Login({ section }: { section: Section }) {
  const hotel = useHotel()
  const people = [
    ...hotel.staff.filter((x) => x.role === section && x.active),
    { id: 'owner', name: 'Owner', pin: hotel.ownerPin },
  ]
  const [id, setId] = useState(people[0].id)
  const [pin, setPin] = useState('')
  const who = people.find((p) => p.id === id) ?? people[0]
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        if ((await hashPin(who.id, pin)) === who.pin) return setSession(who.id)
        setPin('')
        notify('Wrong PIN. Try again.', true)
      }}
    >
      <h1>{TITLE[section]} login</h1>
      {people.length > 1 && (
        <fieldset className="methods people">
          <legend>Who are you?</legend>
          {people.map((p) => (
            <label key={p.id}>
              <input type="radio" name="who" checked={p.id === who.id} onChange={() => setId(p.id)} /> {p.name}
            </label>
          ))}
        </fieldset>
      )}
      <PinInput label={`PIN for ${who.name}`} value={pin} onChange={setPin} autoFocus />
      <button className="primary">Log in</button>
    </form>
  )
}

/** Name, log out, and for the owner a way to move between sections. */
export function StaffBar({ section, children }: { section: Section; children?: ReactNode }) {
  const session = useSession(useHotel())
  return (
    <>
      <Header sub={session?.role === 'owner' ? `Owner${section === 'owner' ? '' : ` in ${section}`}` : (session?.name ?? '')}>
        <div className="tools">
          {children}
          <button className="ghost" aria-label="Log out" onClick={() => { setSession(''); location.hash = '#/' }}>
            <LogOut size={18} /> <span className="roomy">Log out</span>
          </button>
        </div>
      </Header>
      {session?.role === 'owner' && (
        <nav className="switcher" aria-label="Sections">
          {(['owner', 'waiter', 'kitchen'] as Section[]).map((s) => (
            <a key={s} href={`#/${s}`} aria-current={s === section ? 'page' : undefined}>{TITLE[s]}</a>
          ))}
        </nav>
      )}
    </>
  )
}
