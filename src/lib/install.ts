import { useSyncExternalStore } from 'react'

interface InstallEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}
type Install = { state: 'installed' | 'ready' | 'manual'; event?: InstallEvent }

const standalone = matchMedia('(display-mode: standalone)').matches || 'standalone' in navigator && navigator.standalone === true
let now: Install = { state: standalone ? 'installed' : 'manual' }
const listeners = new Set<() => void>()
const set = (next: Install) => {
  now = next
  listeners.forEach((l) => l())
}

/** Call once at start: the browser offers the install event early and only once. */
export function setupInstall() {
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    set({ state: 'ready', event: e as InstallEvent })
  })
  addEventListener('appinstalled', () => set({ state: 'installed' }))
  if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('./sw.js')
}

export const useInstall = () =>
  useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), () => now)

/** Returns false when this browser has no install window, so the caller can show the steps. */
export async function install() {
  const { event } = now
  if (!event) return false
  await event.prompt()
  // The event works only once. The browser sends a new one if the person said no.
  if ((await event.userChoice).outcome === 'dismissed') set({ state: 'manual' })
  return true
}
