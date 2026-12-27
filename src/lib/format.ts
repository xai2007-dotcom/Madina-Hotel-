export const money = (n: number) => '₹' + n.toLocaleString('en-IN')
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

const IST = 'Asia/Kolkata'
const show = (t: number, o: Intl.DateTimeFormatOptions) => new Date(t).toLocaleString('en-IN', { timeZone: IST, ...o })
export const clock = (t: number) => show(t, { hour: 'numeric', minute: '2-digit' })
export const dateTime = (t: number) => show(t, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

/** Day number in Indian time, so "today" is the hotel's day on any device. */
export const dayOf = (t: number) => Math.floor((t + 19_800_000) / 86_400_000)
export const dayLabel = (day: number, o: Intl.DateTimeFormatOptions, lang = 'en-IN') => new Date(day * 86_400_000).toLocaleString(lang, { timeZone: IST, ...o })
