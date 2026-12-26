import { ChefHat, ConciergeBell, LayoutDashboard } from 'lucide-react'
import { TABLES } from '../lib/engine'

export function Home({ badTable }: { badTable: boolean }) {
  return (
    <main className="home">
      <div className="signboard">
        <img src="./logo.png" width="120" height="120" alt="" />
        <h1>
          <span lang="mr">मदिना हॉटेल</span>
          Madina Hotel
        </h1>
        <p>Vasai-Virar</p>
      </div>
      <div className="wrap">
        {badTable && <p className="note">That table does not exist. Pick yours below or scan the QR again.</p>}
        <h2>Pick your table to order</h2>
        <nav className="arches" aria-label="Tables">
          {Array.from({ length: TABLES }, (_, i) => (
            <a key={i} className="arch" href={`#/table/${i + 1}`} aria-label={`Table ${i + 1}`}>
              <b>{i + 1}</b>
            </a>
          ))}
        </nav>
        <h2>Staff</h2>
        <nav className="staff" aria-label="Staff screens">
          <a href="#/waiter"><ConciergeBell /> Waiter</a>
          <a href="#/kitchen"><ChefHat /> Kitchen</a>
          <a href="#/owner"><LayoutDashboard /> Owner</a>
        </nav>
        <p className="muted">
          This is a demo. Orders stay in this browser, so open the screens as tabs on one device to see them work
          together. Staff login comes with the shared database.
        </p>
      </div>
    </main>
  )
}
