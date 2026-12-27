import { useSyncExternalStore } from 'react'
import { brand } from '../brand.ts'
import { DISH_WORDS, WORDS } from './words.ts'

export type Lang = 'en' | 'hinglish' | 'hi'
export const LANGS: { id: Lang; name: string; code: string }[] = [
  { id: 'en', name: 'English', code: 'en' },
  { id: 'hinglish', name: 'Hinglish', code: 'hi-Latn' },
  { id: 'hi', name: 'हिन्दी', code: 'hi' },
]
const KEY = `${brand.id}:lang`

let lang: Lang = 'en'
let cache = new Map<string, string>()
const listeners = new Set<() => void>()

export const getLang = () => lang
export function setLang(next: Lang) {
  lang = LANGS.some((l) => l.id === next) ? next : 'en'
  cache = new Map()
  if (typeof document !== 'undefined') {
    document.documentElement.lang = LANGS.find((l) => l.id === lang)!.code
    try {
      localStorage.setItem(KEY, lang)
    } catch {
      // Storage is blocked. The choice lasts until the app closes.
    }
  }
  listeners.forEach((l) => l())
}
/** Call once at start. */
export function loadLang() {
  try {
    setLang(localStorage.getItem(KEY) as Lang)
  } catch {
    // Storage is blocked. Stay in English.
  }
}
/** Used once, at the top of the app, so a change redraws everything and keeps carts and open forms. */
export const useLang = () => useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), getLang)

const NUMBER = /₹?\d+(?:,\d+)*(?:\.\d+)?%?/g
const exact = new Map<string, [string, string]>()
const loose: { find: RegExp; to: [string, string] }[] = []
for (const line of WORDS.trim().split('\n')) {
  const [en, hinglish, hi] = line.split(' | ')
  if (!en.includes('{*}')) exact.set(en, [hinglish, hi])
  else
    loose.push({
      find: new RegExp('^' + en.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\\\*\}/g, '(.+?)').replaceAll('{}', '(₹?\\d+(?:,\\d+)*(?:\\.\\d+)?%?)') + '$'),
      to: [hinglish, hi],
    })
}
// The most exact rule first: "Add one more {*}" before "Add {*}".
loose.sort((a, b) => b.find.source.length - a.find.source.length)
const fill = (text: string, parts: string[]) => text.replace(/\{(\d)\}/g, (_, n) => parts[Number(n) - 1])

function find(text: string): string | undefined {
  const at = lang === 'hi' ? 1 : 0
  const whole = exact.get(text)
  if (whole) return whole[at]
  const numbers = text.match(NUMBER)
  const shape = numbers && exact.get(text.replace(NUMBER, '{}'))
  if (shape) return fill(shape[at], numbers)
  if (text.includes(' · ')) return text.split(' · ').map((x) => find(x) ?? x).join(' · ')
  for (const { find: rule, to } of loose) {
    const m = text.match(rule)
    if (m) return fill(to[at], m.slice(1).map((x) => find(x) ?? dishText(x)))
  }
}

/** The text in the chosen language, or as it is when there is no translation. */
export function t(text: string): string {
  if (lang === 'en' || !/[A-Za-z]/.test(text)) return text
  let out = cache.get(text)
  if (out === undefined) {
    const core = text.trim()
    out = text.replace(core, () => find(core) ?? core)
    if (cache.size > 5000) cache.clear()
    cache.set(text, out)
  }
  return out
}

const DISHES = new Map<string, string>()
DISH_WORDS.split(/\s+/).forEach((w, i, all) => i % 2 === 0 && DISHES.set(w, all[i + 1]))
/** A dish or section name in Hindi letters. The other languages use the name as it is on the card. */
export const dishText = (name: string) => (lang === 'hi' ? name.replace(/[A-Za-z]+/g, (w) => DISHES.get(w) ?? w) : name)

/** Language for day and month names. */
export const dates = () => (lang === 'hi' ? 'hi-IN' : 'en-IN')
export const ask = (text: string) => confirm(t(text))
