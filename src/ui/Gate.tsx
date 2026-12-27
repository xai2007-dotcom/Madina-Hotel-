import { LogOut } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { brand } from '../brand'
import { loginOwner, loginStaff, logout, useHotel } from '../lib/store'
import { Header, notify, problem } from './common'

type Section = 'owner' | 'waiter' | 'kitchen'
const TITLE = { owner: 'Owner', waiter: 'Waiter', kitchen: 'Kitchen' }
const NAME = `${brand.id}:name`

export const PinInput = ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => (
  <label className="field">
    {label}
    <input type="password" inputMode="numeric" autoComplete="off" maxLength={6} required value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))} />
  </label>
)

/** Shows a staff screen to the right person, or asks them to log in. The owner can open every section. */
export function Gate({ section, children }: { section: Section; children: ReactNode }) {
  const { me, status } = useHotel()
  // Stays mounted while the login itself reloads the data, so a wrong PIN keeps what was typed.
  const [busy, setBusy] = useState(false)
  if (!busy && status !== 'loading' && (me.role === 'owner' || me.role === section)) return children
  if (!busy && status === 'loading') return <Connecting />
  const run = async (e: FormEvent, login: () => Promise<void>) => {
    e.preventDefault()
    setBusy(true)
    try {
      await login()
    } catch (error) {
      notify(problem(error), true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Header sub={TITLE[section]} />
      <main className="wrap">
        <div className="login card">
          {section === 'owner' ? <OwnerLogin busy={busy} run={run} /> : <StaffLogin section={section} busy={busy} run={run} />}
        </div>
      </main>
    </>
  )
}

export const Connecting = () => (
  <main className="connecting" role="status">
    <img src="./logo.png" width="96" height="96" alt="" />
    <p>Connecting…</p>
  </main>
)

type FormProps = { busy: boolean; run: (e: FormEvent, login: () => Promise<void>) => void }

function OwnerLogin({ busy, run }: FormProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  return (
    <form onSubmit={(e) => run(e, () => loginOwner(email.trim(), password))}>
      <h1>Owner login</h1>
      <label className="field">Email
        <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="field">Password
        <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <button className="primary" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
    </form>
  )
}

function StaffLogin({ section, busy, run }: FormProps & { section: Section }) {
  const [name, setName] = useState(() => localStorage.getItem(NAME) ?? '')
  const [pin, setPin] = useState('')
  const login = async () => {
    await loginStaff(name, pin).finally(() => setPin(''))
    localStorage.setItem(NAME, name.trim())
  }
  return (
    <form onSubmit={(e) => run(e, login)}>
      <h1>{TITLE[section]} login</h1>
      <label className="field">Your name
        <input autoComplete="off" required maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <PinInput label="PIN" value={pin} onChange={setPin} />
      <button className="primary" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
      <p className="muted">The owner gives you the name and PIN. <a href="#/owner">Owner login</a></p>
    </form>
  )
}

/** Name, log out, and for the owner a way to move between sections. */
export function StaffBar({ section, children }: { section: Section; children?: ReactNode }) {
  const { me } = useHotel()
  const owner = me.role === 'owner'
  return (
    <>
      <Header sub={owner ? `Owner${section === 'owner' ? '' : ` in ${section}`}` : me.name}>
        <div className="tools">
          {children}
          <button className="ghost" aria-label="Log out" onClick={() => { location.hash = '#/'; void logout() }}>
            <LogOut size={18} /> <span className="roomy">Log out</span>
          </button>
        </div>
      </Header>
      {owner && (
        <nav className="switcher" aria-label="Sections">
          {(['owner', 'waiter', 'kitchen'] as Section[]).map((s) => (
            <a key={s} href={`#/${s}`} aria-current={s === section ? 'page' : undefined}>{TITLE[s]}</a>
          ))}
        </nav>
      )}
    </>
  )
}
