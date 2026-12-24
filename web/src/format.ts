const nf = (digits: number) =>
  new Intl.NumberFormat('tr-TR', { minimumFractionDigits: digits, maximumFractionDigits: digits })
const one = nf(1)
const two = nf(2)
const zero = nf(0)

export const decimal = (x: number) => one.format(Math.round(x * 10) / 10 || 0).replace('-', '−')
export const integer = (x: number) => zero.format(x)

export function percent(p: number): string {
  if (p > 0 && p < 0.001) return '<%0,1'
  if (p < 1 && p > 0.999) return '>%99,9'
  return `%${one.format(p * 100)}`
}

/** İşaretli fark; yuvarlanınca sıfır kalıyorsa null. */
export function signed(x: number): string | null {
  const text = one.format(Math.abs(x))
  return text === one.format(0) ? null : `${x > 0 ? '+' : '−'}${text}`
}

export const euroMillions = (x: number) => `€${(x < 1e6 ? two : one).format(x / 1e6)}M`

export const collator = new Intl.Collator('tr')

/** Aramada "Gundogan" yazan "Gündoğan"ı da bulsun. */
export const searchKey = (s: string) =>
  s.replace(/[ıİ]/g, 'i').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
