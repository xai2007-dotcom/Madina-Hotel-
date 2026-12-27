import { useHotel } from '../lib/store'
import { Header } from '../ui/common'
import { MenuList } from '../ui/MenuList'

/** Read-only menu, also shown at a table while phone ordering is off. */
export function MenuPage() {
  const { menu } = useHotel()
  return (
    <>
      <Header sub="Menu" />
      <main className="wrap">
        <div className="narrow">
          <p className="note">Please order with a waiter.</p>
          <MenuList menu={menu} catering />
        </div>
      </main>
    </>
  )
}
