import { ArrowRight, BookOpen, ChefHat, ConciergeBell, Download, LayoutDashboard } from 'lucide-react'
import { useState } from 'react'
import { brand } from '../brand'
import { tableList } from '../lib/engine'
import { install, useInstall } from '../lib/install'
import { useHotel } from '../lib/store'
import { LangPicker, Sheet } from '../ui/common'

/** The logo's pot. The lid lifts and lets steam out on load, and again on every tap. */
function Pot() {
  const [taps, setTaps] = useState(0)
  return (
    <button className="pot" aria-label="Lift the lid" onClick={() => setTaps(taps + 1)}>
      <img src="./logo-pot.png" alt="" />
      <img key={taps} className="lid" src="./logo-lid.png" alt="" />
      <svg key={`steam${taps}`} className="steam" viewBox="0 0 100 60" aria-hidden="true">
        <path d="M12 58c-8-12 8-17 0-30s7-15 1-26" />
        <path d="M24 46c-7-10 7-14 0-24s6-12 1-20" />
        <path d="M76 46c-7-10 7-14 0-24s6-12 1-20" />
        <path d="M88 58c-8-12 8-17 0-30s7-15 1-26" />
      </svg>
    </button>
  )
}

function InstallButton() {
  const { state } = useInstall()
  const [steps, setSteps] = useState(false)
  if (state === 'installed') return null
  const apple = /iPhone|iPad|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1
  return (
    <>
      <button className="installer" onClick={async () => !(await install()) && setSteps(true)}>
        <Download />
        <span>Install the app<small>Opens from your home screen, full screen</small></span>
      </button>
      {steps && (
        <Sheet title="Install the app" onClose={() => setSteps(false)}>
          <ol className="steps">
            {apple ? (
              <>
                <li>Open this page in Safari.</li>
                <li>Tap the Share button.</li>
                <li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li>
              </>
            ) : (
              <>
                <li>Open this page in Chrome. It does not install from inside WhatsApp or Instagram.</li>
                <li>Tap the <b>⋮</b> menu.</li>
                <li>Choose <b>Install app</b> or <b>Add to Home screen</b>.</li>
              </>
            )}
          </ol>
        </Sheet>
      )}
    </>
  )
}

export function Home({ badTable }: { badTable: boolean }) {
  const hotel = useHotel()
  return (
    <main className="home">
      <div className="signboard">
        <LangPicker named />
        <Pot />
        <h1>
          {brand.name}
          <span lang={brand.localLang}>{brand.localName}</span>
        </h1>
        <address translate="no">{hotel.settings.address}</address>
      </div>
      <div className="wrap doors">
        {badTable && <p className="note">That table does not exist. Please ask a waiter.</p>}
        <nav aria-label="Staff sections">
          <a className="door owner" href="#/owner">
            <LayoutDashboard />
            <span><b>Owner</b>Sales, bills, menu and staff</span>
            <ArrowRight className="arrow" />
          </a>
          <a className="door" href="#/waiter">
            <ConciergeBell />
            <span><b>Waiter</b>Take orders</span>
          </a>
          <a className="door" href="#/kitchen">
            <ChefHat />
            <span><b>Kitchen</b>Cook and serve</span>
          </a>
        </nav>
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
        <div className="extras">
          <a href="#/menu"><BookOpen /> <span>See the menu<small>For guests</small></span></a>
          <InstallButton />
        </div>
      </div>
    </main>
  )
}
