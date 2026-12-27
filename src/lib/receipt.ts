import { brand } from '../brand'
import type { SlipRow } from './slip'

/** Dots across an 80 mm roll. The receipt is sent as a picture, so ₹ and Hindi print on any ESC/POS printer. */
const WIDTH = 576
const PAD = 8
type Row = { left?: string; right?: string; center?: string; size: number; font?: string; gap?: number; rule?: boolean }

export const onAndroid = /Android/.test(navigator.userAgent)

const rows = (slip: SlipRow[]): Row[] => [
  { center: brand.name, size: 68, font: 'Marcellus', gap: 6 },
  ...slip.map((r): Row => {
    if (r.kind === 'rule') return { size: 0, rule: true }
    if (r.kind === 'center') return { center: r.text, size: r.size === 'big' ? 34 : r.size === 'small' ? 26 : 28 }
    return { left: r.left, right: r.right, size: r.big ? 44 : 32, gap: r.big ? 10 : 6 }
  }),
]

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
export async function printNow(slip: SlipRow[]) {
  const a = document.createElement('a')
  a.href = `intent:base64,${await job(rows(slip))}#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;`
  a.click()
}
