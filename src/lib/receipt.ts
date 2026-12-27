import { brand } from '../brand'
import { mergeLines, placeName } from './engine'
import { dateTime, money } from './format'
import { dishText, t } from './lang'
import type { Bill, Settings } from './types'

/** Dots across an 80 mm roll. The receipt is sent as a picture, so ₹ and Hindi print on any ESC/POS printer. */
const WIDTH = 576
const PAD = 8
type Row = { left?: string; right?: string; center?: string; size: number; font?: string; gap?: number; rule?: boolean }

export const onAndroid = /Android/.test(navigator.userAgent)

function rows(bill: Bill, settings: Settings, demo: boolean): Row[] {
  const list: Row[] = [{ center: brand.name, size: 68, font: 'Marcellus', gap: 6 }]
  const center = (text: string, size = 26) => text && list.push({ center: t(text), size })
  const pair = (left: string, right: string, size = 32, gap = 4) => list.push({ left: t(left), right, size, gap })
  if (settings.address) list.push({ center: settings.address, size: 26 })
  center(settings.phone && `Phone ${settings.phone}`)
  center(settings.gstin && `GSTIN ${settings.gstin}`)
  list.push({ size: 0, rule: true })
  center(`Bill ${bill.no}, ${placeName(bill.orders[0])}`, 34)
  center(dateTime(bill.paidAt), 28)
  list.push({ size: 0, rule: true })
  for (const l of mergeLines(bill.orders)) list.push({ left: `${l.qty} × ${dishText(l.name)}`, right: money(l.price * l.qty), size: 32, gap: 6 })
  list.push({ size: 0, rule: true })
  if (bill.discount || bill.tax) pair('Subtotal', money(bill.subtotal))
  if (bill.discount) pair('Discount', `−${money(bill.discount)}`)
  if (bill.tax) pair('Tax', money(bill.tax))
  pair(`Paid by ${bill.method}`, money(bill.amount), 46, 10)
  center(demo ? 'Demo receipt' : settings.receiptNote, 28)
  return list
}

function wrap(c: CanvasRenderingContext2D, text: string, max: number) {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    const longer = line ? `${line} ${word}` : word
    if (line && c.measureText(longer).width > max) {
      lines.push(line)
      line = word
    } else line = longer
  }
  return [...lines, line]
}

/** Lays the rows out, and paints them when the canvas is already tall enough. Returns the height. */
function draw(c: CanvasRenderingContext2D, list: Row[]) {
  let y = 4
  for (const r of list) {
    if (r.rule) {
      for (let x = PAD; x < WIDTH - PAD; x += 14) c.fillRect(x, y + 10, 8, 3)
      y += 24
      continue
    }
    c.font = `${r.font ? 400 : 700} ${r.size}px ${r.font ? `${r.font}, ` : ''}Mukta, sans-serif`
    const high = Math.round(r.size * 1.25)
    const put = (text: string, align: CanvasTextAlign, x: number, line: number, max?: number) => {
      c.textAlign = align
      c.fillText(text, x, y + line * high + r.size * 0.95, max)
      if (!r.font) return
      // The sign lettering has hairlines a thermal head would lose.
      c.lineWidth = 1.5
      c.strokeText(text, x, y + line * high + r.size * 0.95, max)
    }
    const side = r.right ? c.measureText(r.right).width + 20 : 0
    const lines = wrap(c, r.center ?? r.left ?? '', WIDTH - 2 * PAD - side)
    lines.forEach((text, i) => (r.center ? put(text, 'center', WIDTH / 2, i, WIDTH - 2 * PAD) : put(text, 'left', PAD, i, WIDTH - 2 * PAD - side)))
    if (r.right) put(r.right, 'right', WIDTH - PAD, 0)
    y += lines.length * high + (r.gap ?? 0)
  }
  return Math.ceil(y) + 8
}

/** The whole job for the printer: reset, the picture in short bands, then feed past the blade and cut. */
async function job(list: Row[]) {
  const text = list.map((r) => `${r.left ?? ''}${r.center ?? ''}${r.right ?? ''}`).join('')
  await Promise.all([document.fonts.load('700 32px Mukta', text), document.fonts.load('400 68px Marcellus', text)]).catch(() => {})
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = 1
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  canvas.height = draw(c, list)
  c.fillStyle = '#fff'
  c.fillRect(0, 0, WIDTH, canvas.height)
  c.fillStyle = c.strokeStyle = '#000'
  draw(c, list)
  const { data } = c.getImageData(0, 0, WIDTH, canvas.height)
  const across = WIDTH / 8
  const out = [0x1b, 0x40]
  for (let top = 0; top < canvas.height; top += 128) {
    const high = Math.min(128, canvas.height - top)
    out.push(0x1d, 0x76, 0x30, 0, across, 0, high, 0)
    for (let y = top; y < top + high; y++)
      for (let b = 0; b < across; b++) {
        let byte = 0
        for (let bit = 0; bit < 8; bit++) if (data[(y * WIDTH + b * 8 + bit) * 4] < 150) byte |= 0x80 >> bit
        out.push(byte)
      }
  }
  out.push(0x1d, 0x56, 66, 16)
  return btoa(out.map((n) => String.fromCharCode(n)).join(''))
}

/** Prints at once through the RawBT app, with no print window. Android opens its store page if the app is missing. */
export async function printNow(bill: Bill, settings: Settings, demo: boolean) {
  const a = document.createElement('a')
  a.href = `intent:base64,${await job(rows(bill, settings, demo))}#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;`
  a.click()
}
