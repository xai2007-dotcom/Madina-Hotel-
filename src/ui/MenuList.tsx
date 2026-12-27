import { Minus, Plus, Search } from 'lucide-react'
import { useState } from 'react'
import { cartKey, portions } from '../lib/engine'
import { money } from '../lib/format'
import { dishText } from '../lib/lang'
import { CATEGORIES, isCatering } from '../lib/menu'
import type { Cart, Dish, Line } from '../lib/types'
import { VegMark } from './common'

export function Stepper({ line, soldOut, cart, setCart, max = 99 }: { max?: number; line: Omit<Line, 'qty'>; soldOut: boolean; cart: Cart; setCart: (c: Cart) => void }) {
  const key = cartKey(line)
  const qty = cart[key] ?? 0
  const change = (by: number) => {
    const next = { ...cart, [key]: Math.min(max, qty + by) }
    if (!next[key]) delete next[key]
    setCart(next)
  }
  if (!qty)
    return (
      <button className="add" disabled={soldOut} aria-label={`Add ${line.name}`} onClick={() => change(1)}>
        {soldOut ? 'Sold out' : <>Add <Plus size={16} /></>}
      </button>
    )
  return (
    <div className="step">
      <button aria-label={`Remove one ${line.name}`} onClick={() => change(-1)}>
        <Minus size={17} />
      </button>
      <b key={qty} aria-live="polite">{qty}</b>
      <button aria-label={`Add one more ${line.name}`} disabled={soldOut || qty >= max} onClick={() => change(1)}>
        <Plus size={17} />
      </button>
    </div>
  )
}

const title = (c: string) => dishText(c.replace(/^Catering: /, ''))
export const priceText = (d: Dish) => (d.half ? `Half ${money(d.half)}, Full ${money(d.price)}` : money(d.price))

export function MenuList({ menu, cart, setCart, catering = false, cateringFirst = false, max }: {
  menu: Dish[]
  cart?: Cart
  setCart?: (c: Cart) => void
  /** Offer the catering card next to the restaurant's. */
  catering?: boolean
  cateringFirst?: boolean
  /** Most of one dish. */
  max?: number
}) {
  const [card, setCard] = useState(cateringFirst) // true is the catering card
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string>('All')
  const [diet, setDiet] = useState<boolean>() // true is veg, false is non-veg
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const sections = CATEGORIES.filter((c) => isCatering(c) === card)
  const shown = menu.filter(
    (d) =>
      isCatering(d.category) === card &&
      (diet === undefined || d.veg === diet) &&
      (category === 'All' || d.category === category) &&
      words.every((w) => `${d.name} ${dishText(d.name)}`.toLowerCase().includes(w)),
  )
  return (
    <>
      {catering && (
        <div className="cards">
          {[false, true].map((c) => (
            <button key={String(c)} aria-pressed={card === c} onClick={() => { setCard(c); setCategory('All') }}>
              {c ? 'Catering' : 'Restaurant'}
            </button>
          ))}
        </div>
      )}
      <div className="filters">
        <div className="row">
          <label className="search">
            <Search size={20} />
            <input type="search" placeholder="Search dishes" aria-label="Search dishes" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
        </div>
        <div className="diet">
          {[true, false].map((veg) => (
            <button key={String(veg)} className="chip" aria-pressed={diet === veg} onClick={() => setDiet(diet === veg ? undefined : veg)}>
              <VegMark veg={veg} /> {veg ? 'Veg' : 'Non-veg'}
            </button>
          ))}
        </div>
        <div className="chips">
          {['All', ...sections].map((c) => (
            <button key={c} className="chip" aria-pressed={category === c} onClick={() => setCategory(c)}>
              {title(c)}
            </button>
          ))}
        </div>
      </div>
      {!shown.length && <p className="empty">No dish matches. Try another word or clear the filters.</p>}
      {sections.map((c) => {
        const dishes = shown.filter((d) => d.category === c)
        return (
          dishes.length > 0 && (
            <section key={c}>
              <h2>{title(c)}</h2>
              <ul className="dishes">
                {dishes.map((d) => (
                  <li key={d.id} className={`dish${d.soldOut ? ' off' : ''}${cart && d.half ? ' two' : ''}`}>
                    {d.photo && <img src={d.photo} width="76" height="76" alt="" loading="lazy" />}
                    <div className="grow">
                      <b>
                        <VegMark veg={d.veg} /> {dishText(d.name)}
                      </b>
                      {!(cart && d.half) && <span>{priceText(d)}</span>}
                    </div>
                    {cart && setCart
                      ? portions(d).map((l) => (
                          <div className="portion" key={l.name}>
                            {d.half && <span>{l.half ? 'Half' : 'Full'} <b>{money(l.price)}</b></span>}
                            <Stepper line={l} soldOut={d.soldOut} cart={cart} setCart={setCart} max={max} />
                          </div>
                        ))
                      : d.soldOut && <span className="muted">Sold out</span>}
                  </li>
                ))}
              </ul>
            </section>
          )
        )
      })}
    </>
  )
}
