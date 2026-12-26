import { useEffect, useState } from 'react'
import { isTable } from './lib/engine'
import { Customer } from './pages/Customer'
import { Home } from './pages/Home'
import { Kitchen } from './pages/Kitchen'
import { Owner } from './pages/Owner'
import { Waiter } from './pages/Waiter'
import { Toasts } from './ui/common'

const readPath = () => location.hash.replace(/^#\/?/, '').split('/')

export function App() {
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
  const titles: Record<string, string> = { waiter: 'Waiter', kitchen: 'Kitchen', owner: 'Owner', table: `Table ${arg}` }
  useEffect(() => {
    document.title = titles[page] ? `${titles[page]} | Madina Hotel` : 'Madina Hotel'
  })

  return (
    <>
      {page === 'table' && isTable(table) ? (
        <Customer key={table} table={table} />
      ) : page === 'waiter' ? (
        <Waiter />
      ) : page === 'kitchen' ? (
        <Kitchen />
      ) : page === 'owner' ? (
        <Owner />
      ) : (
        <Home badTable={page === 'table'} />
      )}
      <Toasts />
    </>
  )
}
