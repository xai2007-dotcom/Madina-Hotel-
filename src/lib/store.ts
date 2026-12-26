import { useSyncExternalStore } from 'react'
import { apply, emptyState, normalize, RuleError } from './engine'
import type { Action, Role, State } from './types'

/**
 * Everything the screens need from a backend. To move to Supabase, write another
 * object with this shape and swap the `store` export below; no screen changes.
 */
export interface Store {
  /** True once every phone and screen sees the same orders. */
  shared: boolean
  get(): State
  subscribe(listener: () => void): () => void
  send(role: Role, action: Action): Promise<void>
}

const KEY = 'madina-hotel:v1'

/** On-device backend: data stays in this browser and syncs between its tabs only. */
function browserStore(): Store {
  const listeners = new Set<() => void>()
  const read = (): State => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
      if (saved && Array.isArray(saved.orders) && Array.isArray(saved.menu)) {
        const next = normalize(saved)
        // The first version only ever held trial orders.
        return saved.settings ? next : { ...next, demo: next.orders.length + next.bills.length > 0 }
      }
    } catch {
      // Unreadable or blocked storage: start clean.
    }
    return emptyState()
  }
  let state = read()
  const update = (next: State) => {
    state = next
    listeners.forEach((l) => l())
  }
  addEventListener('storage', (e) => {
    if (e.key === KEY || e.key === null) update(read())
  })
  // One writer at a time across tabs, so two orders at once never overwrite each other.
  const exclusive = (work: () => void): Promise<void> =>
    navigator.locks ? navigator.locks.request(KEY, async () => work()) : Promise.resolve().then(work)

  return {
    shared: false,
    get: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    send: (role, action) =>
      exclusive(() => {
        const next = apply(read(), role, action, Date.now())
        try {
          localStorage.setItem(KEY, JSON.stringify(next))
        } catch {
          throw new RuleError('This browser could not save the change. Free up storage or leave private mode.')
        }
        update(next)
      }),
  }
}

export const store: Store = browserStore()
export const useHotel = () => useSyncExternalStore(store.subscribe, store.get)
