import { BookOpen, ChefHat, ConciergeBell, LayoutDashboard } from 'lucide-react'
import { tableList } from '../lib/engine'
import { useHotel } from '../lib/store'

export function Home({ badTable }: { badTable: boolean }) {
  const hotel = useHotel()
  return (
    <main className="home">
      <div className="signboard">
        <img src="./logo.png" width="120" height="120" alt="" />
        <h1>
          <span lang="mr">मदिना हॉटेल</span>
          Madina Hotel
        </h1>
        <p>{hotel.settings.address}</p>
      </div>
      <div className="wrap">
        {badTable && <p className="note">That table does not exist. Please ask a waiter.</p>}
        {hotel.settings.qrOrdering && (
          <>
            <h2>Pick your table to order</h2>
            <nav className="arches" aria-label="Tables">
              {tableList(hotel).map((t) => (
                <a key={t} className="arch" href={`#/table/${t}`} aria-label={`Table ${t}`}><b>{t}</b></a>
              ))}
            </nav>
          </>
        )}
        <h2>Staff login</h2>
        <nav className="staff" aria-label="Staff sections">
          <a href="#/waiter"><ConciergeBell /> Waiter</a>
          <a href="#/kitchen"><ChefHat /> Kitchen</a>
          <a href="#/owner"><LayoutDashboard /> Owner</a>
        </nav>
        <h2>Guests</h2>
        <nav className="staff" aria-label="Guests">
          <a className="plain" href="#/menu"><BookOpen /> See the menu</a>
        </nav>
      </div>
    </main>
  )
}
