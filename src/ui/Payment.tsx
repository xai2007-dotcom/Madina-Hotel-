import { Printer } from 'lucide-react'
import { useEffect, useState } from 'react'
import { brand } from '../brand'
import { billTotals, PAY } from '../lib/engine'
import { money } from '../lib/format'
import { onAndroid, printNow } from '../lib/receipt'
import { billSlip, type SlipRow } from '../lib/slip'
import { getBills, useHotel } from '../lib/store'
import type { Bill, PayMethod } from '../lib/types'
import { Print, Sheet } from './common'
import { Qr } from './Qr'

export const Methods = ({ value, onChange, title = 'How did they pay?' }: { value?: PayMethod; onChange: (m: PayMethod) => void; title?: string }) => (
  <fieldset className="methods">
    <legend>{title}</legend>
    {PAY.map((m) => (
      <label key={m}>
        <input type="radio" name="method" checked={value === m} onChange={() => onChange(m)} /> {m}
      </label>
    ))}
  </fieldset>
)

/** A code the guest scans to pay exactly this amount. */
export function UpiCode({ amount, about }: { amount: number; about: string }) {
  const { upiId } = useHotel().settings
  if (amount <= 0) return null
  if (!upiId) return <p className="muted">Add your UPI ID in Settings to show a payment QR here.</p>
  const upi = `upi://pay?${new URLSearchParams({ pa: upiId, pn: brand.name, am: amount.toFixed(2), cu: 'INR', tn: about }).toString().replaceAll('+', '%20')}`
  return (
    <div className="qr">
      <Qr text={upi} label={`UPI payment of ${money(amount)} to ${upiId}`} />
      <p>{money(amount)} to {upiId}</p>
    </div>
  )
}

/** Discount, how they paid, and the button that records the money. */
export function Payment({ subtotal, about, busy, onPaid, was, missing, slip }: {
  subtotal: number
  /** Shown to the guest in their UPI app. */
  about: string
  busy: boolean
  /** What still has to be filled in. */
  missing?: string
  /** The bill being corrected, to start from its values. */
  was?: { discount: number; method?: PayMethod }
  /** The bill to hand over before they pay. Offered again here once a discount changes it. */
  slip?: (totals: ReturnType<typeof billTotals>) => SlipRow[]
  onPaid: (method: PayMethod, discount: number, amount: number) => void
}) {
  const { taxPercent } = useHotel().settings
  const [method, setMethod] = useState(was?.method)
  const [discountText, setDiscountText] = useState(was?.discount ? String(was.discount) : '')
  const [discountUnit, setDiscountUnit] = useState<'₹' | '%'>('₹')
  const discount = discountUnit === '%' ? Math.round((subtotal * Number(discountText)) / 100) : Number(discountText)
  const bill = billTotals(subtotal, discount, taxPercent)
  const valid = discount <= subtotal
  return (
    <>
      <div className="discount">
        <label className="field">Discount
          <input inputMode="numeric" placeholder="0" value={discountText} onChange={(e) => setDiscountText(e.target.value.replace(/\D/g, '').slice(0, 5))} />
        </label>
        <select aria-label="Discount in" value={discountUnit} onChange={(e) => setDiscountUnit(e.target.value as '₹' | '%')}>
          <option>₹</option>
          <option>%</option>
        </select>
      </div>
      <Totals bill={bill} taxPercent={taxPercent} />
      <div className="row total"><span>To collect</span><b>{valid ? money(bill.amount) : '–'}</b></div>
      {slip && valid && bill.discount > 0 && <PrintSlip slip={() => slip(bill)} label="Print bill" />}
      <Methods value={method} onChange={setMethod} />
      {method === 'UPI' && valid && <UpiCode amount={bill.amount} about={about} />}
      <p className="muted">Check that the money has arrived first. The app only records it.</p>
      <button className="primary" disabled={!method || !valid || !!missing || busy} onClick={() => onPaid(method!, discount, bill.amount)}>
        {!valid ? 'Discount is more than the bill' : missing ? missing : method ? `Record ${money(bill.amount)} by ${method}` : 'Choose how they paid'}
      </button>
    </>
  )
}

/** Once the money is recorded: how much, how they paid, and the receipt that says so. */
export function Paid({ title, id, amount, method, done, onClose }: {
  title: string
  id: string
  amount: number
  method: PayMethod
  /** The button that closes this. */
  done: string
  onClose: () => void
}) {
  const { settings, demo } = useHotel()
  // The server gives the bill its number, so the receipt is read back. null: it did not come.
  const [bill, setBill] = useState<Bill | null>()
  useEffect(() => {
    getBills(null, 10).then((list) => setBill(list.find((b) => b.id === id) ?? null), () => setBill(null))
  }, [id])
  return (
    <Sheet title={title} onClose={onClose}>
      <p className="big">{money(amount)} by {method}</p>
      {bill ? <PrintSlip slip={() => billSlip(bill, settings, demo)} /> : <p>{bill === null ? 'The receipt did not load. Print it from History.' : 'Getting the receipt…'}</p>}
      <p className="muted">The bill is saved in History.</p>
      <button className="primary" onClick={onClose}>{done}</button>
    </Sheet>
  )
}

/** Subtotal, discount and tax, shown only when they change the amount. */
export function Totals({ bill, taxPercent }: { bill: Pick<Bill, 'subtotal' | 'discount' | 'tax'>; taxPercent?: number }) {
  if (!bill.discount && !bill.tax) return null
  return (
    <>
      <div className="row"><span>Subtotal</span><span>{money(bill.subtotal)}</span></div>
      {bill.discount > 0 && <div className="row"><span>Discount</span><span>−{money(bill.discount)}</span></div>}
      {bill.tax > 0 && <div className="row"><span>Tax{taxPercent ? ` ${taxPercent}%` : ''}</span><span>{money(bill.tax)}</span></div>}
    </>
  )
}

/** On Android the receipt goes straight to the printer. Elsewhere, or for a PDF, the phone's print window opens. */
export function PrintSlip({ slip, label = 'Print receipt' }: { slip: () => SlipRow[]; label?: string }) {
  const [busy, setBusy] = useState(false)
  const [inWindow, setInWindow] = useState(false)
  const print = async () => {
    setBusy(true)
    // A second tap while the first is on its way would print twice.
    setTimeout(() => setBusy(false), 3000)
    try {
      await printNow(slip())
    } catch {
      setInWindow(true)
    }
  }
  return (
    <div className="printing-row">
      {onAndroid ? (
        <>
          <button className="go" disabled={busy} onClick={print}><Printer size={18} /> {label}</button>
          <button className="quiet" onClick={() => setInWindow(true)}>PDF or other printer</button>
        </>
      ) : (
        <button onClick={() => setInWindow(true)}><Printer size={18} /> {label}</button>
      )}
      {inWindow && (
        <Print onDone={() => setInWindow(false)}>
          <div className="receipt" translate="no">
            <h1>{brand.name}</h1>
            {slip().map((r, i) =>
              r.kind === 'rule' ? <hr key={i} /> : r.kind === 'center' ? <p key={i} className={r.size}>{r.text}</p> : (
                <div key={i} className={r.big ? 'row total' : 'row'}><span>{r.left}</span><b>{r.right}</b></div>
              ),
            )}
          </div>
        </Print>
      )}
    </div>
  )
}
