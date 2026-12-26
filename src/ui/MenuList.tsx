import { Minus, Plus, Search } from 'lucide-react'
import { useState } from 'react'
import { money } from '../lib/format'
import { CATEGORIES } from '../lib/menu'
import type { Cart, Dish } from '../lib/types'
import { VegMark } from './common'

export function Stepper({ dish, cart, setCart }: { dish: Dish; cart: Cart; setCart: (c: Cart) => void }) {
  const qty = cart[dish.id] ?? 0
  const change = (by: number) => {
    const next = { ...cart, [dish.id]: Math.min(99, qty + by) }
    if (!next[dish.id]) delete next[dish.id]
    setCart(next)
  }
  if (!qty)
    return (
      <button className="add" disabled={dish.soldOut} aria-label={`Add ${dish.name}`} onClick={() => change(1)}>
        {dish.soldOut ? 'Sold out' : <>Add <Plus size={16} /></>}
      </button>
    )
  return (
    <div className="step">
      <button aria-label={`Remove one ${dish.name}`} onClick={() => change(-1)}>
        <Minus size={17} />
      </button>
      <b key={qty} aria-live="polite">{qty}</b>
      <button aria-label={`Add one more ${dish.name}`} disabled={dish.soldOut || qty >= 99} onClick={() => change(1)}>
        <Plus size={17} />
      </button>
    </div>
  )
}

export function MenuList({ menu, cart, setCart }: { menu: Dish[]; cart?: Cart; setCart?: (c: Cart) => void }) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string>('All')
  const [diet, setDiet] = useState<boolean>() // true is veg, false is non-veg
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = menu.filter(
    (d) =>
      (diet === undefined || d.veg === diet) &&
      (category === 'All' || d.category === category) &&
      words.every((w) => d.name.toLowerCase().includes(w)),
  )
  return (
    <>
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
          {['All', ...CATEGORIES].map((c) => (
            <button key={c} className="chip" aria-pressed={category === c} onClick={() => setCategory(c)}>
              {c}
            </button>
          ))}
        </div>
      </div>
      {!shown.length && <p className="empty">No dish matches. Try another word or clear the filters.</p>}
      {CATEGORIES.map((c) => {
        const dishes = shown.filter((d) => d.category === c)
        return (
          dishes.length > 0 && (
            <section key={c}>
              <h2>{c}</h2>
              <ul className="dishes">
                {dishes.map((d) => (
                  <li key={d.id} className={d.soldOut ? 'dish off' : 'dish'}>
                    {d.photo && <img src={d.photo} width="76" height="76" alt="" loading="lazy" />}
                    <div className="grow">
                      <b>
                        <VegMark veg={d.veg} /> {d.name}
                      </b>
                      <span>{money(d.price)}</span>
                    </div>
                    {cart && setCart ? <Stepper dish={d} cart={cart} setCart={setCart} /> : d.soldOut && <span className="muted">Sold out</span>}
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
