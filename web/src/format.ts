const nf = (digits: number) =>
  new Intl.NumberFormat('tr-TR', { minimumFractionDigits: digits, maximumFractionDigits: digits })
const one = nf(1)
const two = nf(2)
const zero = nf(0)

export const decimal = (x: number) => one.format(Math.round(x * 10) / 10 || 0).replace('-', '−')
export const ratio = (x: number) => two.format(x)
/** Averaj: +12, 0, −3 */
export const goalDifference = (x: number) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x)
/** Güç İndeksi: 1793 */
export const power = (x: number) => String(Math.round(x))
export const integer = (x: number) => zero.format(x)

export function percent(p: number): string {
  if (p > 0 && p < 0.001) return '<%0,1'
  if (p < 1 && p > 0.999) return '>%99,9'
  return `%${one.format(p * 100)}`
}

/** Dar sütun için tam sayı: %18, <%1 */
export function percentShort(p: number): string {
  if (p > 0 && p < 0.01) return '<%1'
  if (p < 1 && p > 0.99) return '>%99'
  return `%${zero.format(p * 100)}`
}

/** İşaretli fark; yuvarlanınca sıfır kalıyorsa null. */
export function signed(x: number): string | null {
  const text = one.format(Math.abs(x))
  return text === one.format(0) ? null : `${x > 0 ? '+' : '−'}${text}`
}

export const euroMillions = (x: number) => `€${(x < 1e6 ? two : one).format(x / 1e6)}M`
/** Grafik ekseni için: €40M, €2,5M */
export const euroShort = (x: number) => `€${String(Math.round(x / 1e4) / 100).replace('.', ',')}M`

export const collator = new Intl.Collator('tr')

/** Aramada "Gundogan" yazan "Gündoğan"ı da bulsun. */
export const searchKey = (s: string) =>
  s.replace(/[ıİ]/g, 'i').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** İndirilen dosyanın adı için: "Arda Güler" -> "arda-guler" */
export const fileSlug = (...names: string[]) => searchKey(names.join(' ')).replace(/[^a-z0-9]+/g, '-')

/** "2026-12-24" ya da tam zaman; gün UTC olarak yazılmışsa kaymaz. */
export function shortDate(iso: string, year = false): string {
  return new Date(iso).toLocaleDateString('tr-TR', {
    day: 'numeric', month: 'short', ...(year && { year: 'numeric' }), ...(iso.length === 10 && { timeZone: 'UTC' }) })
}
export const monthYear = (iso: string) =>
  new Date(iso).toLocaleDateString('tr-TR', { month: 'short', year: 'numeric', timeZone: 'UTC' })
