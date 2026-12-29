import { RuleError } from './engine.ts'

declare global {
  interface Window {
    /** From public/pulse.js, which tells the developer when the app breaks. */
    pulse?: { error(e: unknown): void }
  }
}

/** Reports an error the app handled itself. Rule messages and a lost connection (an empty code) are not errors. */
export function report(e: unknown) {
  if (e instanceof RuleError || (e as { code?: unknown } | null)?.code === '') return
  window.pulse?.error(e)
}
