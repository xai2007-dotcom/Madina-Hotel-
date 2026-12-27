import { readFileSync } from 'node:fs'
import { afterEach, expect, test } from 'vitest'
import { dishText, setLang, t } from './lang'
import { seedMenu } from './menu'
import { WORDS } from './words'

afterEach(() => setLang('en'))

test('every line has English, Hinglish and Hindi, with the same blanks', () => {
  const seen = new Set<string>()
  for (const line of WORDS.trim().split('\n')) {
    const parts = line.split(' | ')
    expect(parts.length, line).toBe(3)
    expect(seen.has(parts[0]), `twice: ${line}`).toBe(false)
    seen.add(parts[0])
    const blanks = parts[0].match(/\{\*?\}/g)?.length ?? 0
    for (const text of parts.slice(1)) for (const [, n] of text.matchAll(/\{(\d)\}/g)) expect(Number(n), line).toBeLessThanOrEqual(blanks)
  }
})

test('numbers and names go to their place', () => {
  expect(t('Table 5 bill')).toBe('Table 5 bill')
  setLang('hinglish')
  expect(t('Table 5 bill')).toBe('Table 5 ka bill')
  expect(t('Chicken Fry (Half) just sold out. Remove it and try again.')).toBe('Chicken Fry (Half) abhi khatam ho gaya. Hata kar phir try karo.')
  setLang('hi')
  expect(t(' 12 of 1,000')).toBe(' 1,000 में से 12')
  expect(t('Half ₹120, Full ₹1,200, sold out')).toBe('हाफ ₹120, फुल ₹1,200, खत्म')
  expect(t('Add one more Chicken Fry (Half)')).toBe('एक और चिकन फ्राई (हाफ)')
  expect(t('Extra onion')).toBe('Extra onion')
})

test('every message the engine can send is translated', () => {
  setLang('hi')
  const source = ['engine.ts', 'store.ts'].map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n')
  const texts = [...source.matchAll(/(?:fail|RuleError)\(\s*(['`])(.*?)\1/g)].map((m) => m[2]).filter((x) => !/online|app\}|Swiggy|Unknown/.test(x) || x.startsWith('Unknown table'))
  expect(texts.length).toBeGreaterThan(30)
  for (const x of texts) {
    const text = x.replace(/\$\{MAX_\w+\}|\$\{open\.table\}/g, '30').replace(/\$\{money.*?\)\}/g, '₹12,000').replace(/\$\{.*?\}/g, 'Naan')
    expect(t(text), text).not.toBe(text)
  }
})

test('every dish on the card has a Hindi name', () => {
  setLang('hi')
  const missing = new Set(seedMenu().flatMap((d) => `${dishText(d.name)} ${dishText(d.category)}`.match(/[A-Za-z]+/g) ?? []))
  expect([...missing]).toEqual([])
})
