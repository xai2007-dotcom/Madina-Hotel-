import { BellRing } from 'lucide-react'
import { useEffect, useState } from 'react'
import { savePhone } from '../lib/store'
import { notify, problem } from './common'

type State = 'unsupported' | 'install' | 'blocked' | 'off' | 'on'

function check(): State {
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)
    return Notification.permission === 'granted' ? 'on' : Notification.permission === 'denied' ? 'blocked' : 'off'
  // An iPhone has these only in the installed app.
  return /iPhone|iPad/.test(navigator.userAgent) ? 'install' : 'unsupported'
}

const TEXT: Record<State, string> = {
  unsupported: 'This browser cannot send notifications. Use Chrome.',
  install: 'To get "order ready" on a locked phone, install the app from the home page first.',
  blocked: 'Notifications are blocked. Allow them for this site in the phone’s settings.',
  off: 'Get "order ready" even when the phone is locked.',
  on: 'Notifications are on for this phone.',
}

/** Lets a waiter turn on notifications for a locked phone, and try one. */
export function LockedPhone() {
  const [state, setState] = useState(check)
  const [busy, setBusy] = useState(false)
  // Already allowed: register again quietly, so a new login on this phone gets its own notifications.
  useEffect(() => {
    if (state === 'on') savePhone().catch(() => {})
  }, [])
  const run = async (test: boolean) => {
    setBusy(true)
    try {
      if (!test) {
        await Notification.requestPermission()
        setState(check())
        if (check() !== 'on') return
      }
      await savePhone(test)
      notify(test ? 'Lock the phone now. The test comes in about 8 seconds.' : 'Notifications are on. Send a test to try it.')
    } catch (e) {
      notify(e instanceof DOMException ? 'This phone did not allow notifications. Try again in Chrome.' : problem(e), true)
      if (!test) setState('off')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="locked">
      <BellRing size={22} />
      <p>{TEXT[state]}</p>
      {state === 'off' && <button disabled={busy} onClick={() => run(false)}>{busy ? 'Wait…' : 'Turn on'}</button>}
      {state === 'on' && <button disabled={busy} onClick={() => run(true)}>Send a test</button>}
    </div>
  )
}
