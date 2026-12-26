import { useSyncExternalStore } from 'react'
import type { State } from './types'

/**
 * Who is using this tab. A PIN keeps staff on their own screens, but with data on the device it is a
 * screen lock, not real security: that needs the server login that comes with the shared database.
 */
const KEY = 'madina-hotel:session'
const listeners = new Set<() => void>()
const read = () => sessionStorage.getItem(KEY) ?? ''

export function setSession(id: string) {
  sessionStorage.setItem(KEY, id)
  listeners.forEach((l) => l())
}

export function useSession(s: State): { name: string; role: 'owner' | 'waiter' | 'kitchen' } | undefined {
  const id = useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), read)
  if (id === 'owner' && s.ownerPin) return { name: 'Owner', role: 'owner' }
  const staff = s.staff.find((x) => x.id === id && x.active)
  return staff && { name: staff.name, role: staff.role }
}

export const validPin = (pin: string) => /^\d{4,6}$/.test(pin)

export async function hashPin(id: string, pin: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`madina:${id}:${pin}`))
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
