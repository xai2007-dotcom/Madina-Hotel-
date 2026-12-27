/**
 * Translates the app's own text as it is drawn, so screens are written in plain English and need no t() around every
 * word. Vite uses this in place of React's runtime (see vite.config.ts). The translations are in src/lib/words.ts.
 */
import type { ElementType, Key } from 'react'
import * as react from 'react/jsx-runtime'
import { getLang, t } from '../lib/lang'

type Props = Record<string, unknown>
const SPOKEN = ['aria-label', 'placeholder']

/** Text next to text is one sentence: Table {n} bill. The array keeps its length, so inputs beside it are not rebuilt. */
function join(children: unknown[]) {
  const out = [...children]
  for (let i = 0; i < out.length; i++) {
    if (typeof out[i] !== 'string' && typeof out[i] !== 'number') continue
    const start = i
    let text = String(out[i])
    while (i + 1 < out.length && (typeof out[i + 1] === 'string' || typeof out[i + 1] === 'number' || out[i + 1] === false || out[i + 1] == null)) {
      i++
      if (typeof out[i] === 'string' || typeof out[i] === 'number') text += String(out[i])
      out[i] = null
    }
    out[start] = t(text)
  }
  return out
}

export function translate(type: unknown, props: Props): Props {
  if ((typeof type !== 'string' && type !== react.Fragment) || getLang() === 'en') return props
  const next = { ...props }
  for (const name of SPOKEN) if (typeof next[name] === 'string') next[name] = t(next[name])
  if (typeof next.children === 'string') next.children = t(next.children)
  else if (Array.isArray(next.children)) next.children = join(next.children)
  return next
}

export { Fragment } from 'react/jsx-runtime'
export const jsx = (type: ElementType, props: Props, key?: Key) => react.jsx(type, translate(type, props), key)
export const jsxs = (type: ElementType, props: Props, key?: Key) => react.jsxs(type, translate(type, props), key)
