export const money = (n: number) => '₹' + n.toLocaleString('en-IN')
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

const IST = 'Asia/Kolkata'
const show = (t: number, o: Intl.DateTimeFormatOptions) => new Date(t).toLocaleString('en-IN', { timeZone: IST, ...o })
export const clock = (t: number) => show(t, { hour: 'numeric', minute: '2-digit' })
export const dateTime = (t: number) => show(t, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

/** Day number in Indian time, so "today" is the hotel's day on any device. */
export const dayOf = (t: number) => Math.floor((t + 19_800_000) / 86_400_000)
export const dayLabel = (day: number, o: Intl.DateTimeFormatOptions, lang = 'en-IN') => new Date(day * 86_400_000).toLocaleString(lang, { timeZone: IST, ...o })

/** A delivery day and time, with the weekday. */
export const dueTime = (t: number) => show(t, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
/** Indian date and time for date and time fields, and back. */
export const toFields = (t: number) => new Date(t + 19_800_000).toISOString().slice(0, 16).split('T') as [string, string]
export const fromFields = (date: string, time: string) => Date.parse(`${date}T${time}:00+05:30`)
