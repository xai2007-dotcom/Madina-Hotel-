import { useEffect, useState } from 'react'
import { brand } from './brand'
import { isTable } from './lib/engine'
import { Customer } from './pages/Customer'
import { Home } from './pages/Home'
import { MenuPage } from './pages/Menu'
import { Kitchen } from './pages/Kitchen'
import { Owner } from './pages/Owner'
import { Waiter } from './pages/Waiter'
import { useLang } from './lib/lang'
import { useHotel, watchTable } from './lib/store'
import { Toasts } from './ui/common'
import { Connecting, Gate } from './ui/Gate'

const readPath = () => location.hash.replace(/^#\/?/, '').split('/')

export function App() {
  const hotel = useHotel()
  useLang()
  const [path, setPath] = useState(readPath)
  useEffect(() => {
    const on = () => {
      setPath(readPath())
      scrollTo(0, 0)
    }
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])

  const [page, arg] = path
  const table = Number(arg)
  useEffect(() => watchTable(page === 'table' ? table : null), [page, table])
  const titles: Record<string, string> = { waiter: 'Waiter', kitchen: 'Kitchen', menu: 'Menu', owner: 'Owner', table: `Table ${arg}` }
  useEffect(() => {
    document.title = titles[page] ? `${titles[page]} | ${brand.name}` : brand.name
  })

  return (
    <>
      {hotel.status === 'loading' && (page === 'table' || page === 'menu') ? (
        <Connecting />
      ) : page === 'table' && isTable(hotel, table) ? (
        hotel.settings.qrOrdering ? <Customer key={table} table={table} /> : <MenuPage />
      ) : page === 'menu' ? (
        <MenuPage />
      ) : page === 'waiter' ? (
        <Gate section="waiter"><Waiter /></Gate>
      ) : page === 'kitchen' ? (
        <Gate section="kitchen"><Kitchen /></Gate>
      ) : page === 'owner' ? (
        <Gate section="owner"><Owner /></Gate>
      ) : (
        <Home badTable={page === 'table'} />
      )}
      <Toasts />
    </>
  )
}
