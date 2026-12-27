import { msg } from './i18n'

const formats = new Map<string, Intl.NumberFormat>()
/** Seçili dilin yazımıyla: 1.234,5 ya da 1,234.5 */
function number(x: number, digits: number): string {
  const key = msg.locale + digits
  let format = formats.get(key)
  if (!format) formats.set(key, format = new Intl.NumberFormat(msg.locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }))
  return format.format(x)
}

export const decimal = (x: number) => number(Math.round(x * 10) / 10 || 0, 1).replace('-', '−')
export const ratio = (x: number) => number(x, 2)
/** Averaj: +12, 0, −3 */
export const goalDifference = (x: number) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x)
/** Güç İndeksi: 1793 */
export const power = (x: number) => String(Math.round(x))
export const integer = (x: number) => number(x, 0)

export function percent(p: number): string {
  if (p > 0 && p < 0.001) return `<${msg.percent(number(0.1, 1))}`
  if (p < 1 && p > 0.999) return `>${msg.percent(number(99.9, 1))}`
  return msg.percent(number(p * 100, 1))
}

/** Dar sütun için tam sayı: %18, <%1 */
export function percentShort(p: number): string {
  if (p > 0 && p < 0.01) return `<${msg.percent('1')}`
  if (p < 1 && p > 0.99) return `>${msg.percent('99')}`
  return msg.percent(number(p * 100, 0))
}

/** İşaretli fark; yuvarlanınca sıfır kalıyorsa null. */
export function signed(x: number): string | null {
  const text = number(Math.abs(x), 1)
  return text === number(0, 1) ? null : `${x > 0 ? '+' : '−'}${text}`
}

/** Yüzde puanı farkı: +%4,2 ya da −3.1%. Yuvarlanınca sıfır kalıyorsa null. */
export function signedPercent(p: number): string | null {
  const text = number(Math.abs(p) * 100, 1)
  return text === number(0, 1) ? null : `${p > 0 ? '+' : '−'}${msg.percent(text)}`
}

export const euroMillions = (x: number) => `€${number(x / 1e6, x < 1e6 ? 2 : 1)}M`
/** Grafik ekseni için: €40M, €2,5M */
export const euroShort = (x: number) => `€${new Intl.NumberFormat(msg.locale, { maximumFractionDigits: 2 }).format(x / 1e6)}M`

export const collator = new Intl.Collator('tr')

/** Aramada "Gundogan" yazan "Gündoğan"ı da bulsun. */
export const searchKey = (s: string) =>
  s.replace(/[ıİ]/g, 'i').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** İndirilen dosyanın adı için: "Arda Güler" -> "arda-guler" */
export const fileSlug = (...names: string[]) => searchKey(names.join(' ')).replace(/[^a-z0-9]+/g, '-')

export const clock = (iso: string) => new Date(iso).toLocaleTimeString(msg.locale, { hour: '2-digit', minute: '2-digit' })
export const lower = (s: string) => s.toLocaleLowerCase(msg.locale)

/** "2026-12-24" ya da tam zaman; gün UTC olarak yazılmışsa kaymaz. */
export function shortDate(iso: string, year = false): string {
  return new Date(iso).toLocaleDateString(msg.locale, {
    day: 'numeric', month: 'short', ...(year && { year: 'numeric' }), ...(iso.length === 10 && { timeZone: 'UTC' }) })
}
export const monthYear = (iso: string) =>
  new Date(iso).toLocaleDateString(msg.locale, { month: 'short', year: 'numeric', timeZone: 'UTC' })
