import { useHotel } from '../lib/store'
import { Header } from '../ui/common'
import { MenuList } from '../ui/MenuList'

/** Read-only menu, also shown at a table while phone ordering is off. */
export function MenuPage() {
  const { menu, settings } = useHotel()
  return (
    <>
      <Header sub={settings.address} />
      <main className="wrap">
        <div className="narrow">
          <p className="note">Please order with a waiter.</p>
          <MenuList menu={menu} />
        </div>
      </main>
    </>
  )
}
