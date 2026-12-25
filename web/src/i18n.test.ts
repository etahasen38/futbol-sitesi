import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { countryName } from './countries'
import { VALUES, valueLabel } from './explore'
import { decimal, euroMillions, percent, percentShort, shortDate } from './format'
import { initialLang, LANGUAGES, setMessages } from './i18n'
import { competitionName } from './leagues'

afterEach(() => setMessages('tr'))

/** İç içe sözlüğü "bölüm.anahtar" listesine açar; örnek değerle çağrılan işlevler de metne döner. */
function flatten(value: unknown, path = ''): [string, string][] {
  if (typeof value === 'function') return [[path, String(value('X', 'Y', 'Z'))]]
  if (typeof value === 'object' && value !== null) return Object.entries(value).flatMap(([k, v]) => flatten(v, `${path}.${k}`))
  return [[path, String(value)]]
}
const tr = flatten(LANGUAGES.tr)
const en = flatten(LANGUAGES.en)

describe('dil', () => {
  it('ilk açılışta tarayıcının dili, sonra seçilen dil kullanılır', () => {
    expect(initialLang(null, ['tr-TR', 'en'])).toBe('tr')
    expect(initialLang(null, ['TR'])).toBe('tr')
    expect(initialLang(null, ['de-DE', 'tr'])).toBe('en')
    expect(initialLang(null, [])).toBe('en')
    expect(initialLang('en', ['tr-TR'])).toBe('en')
    expect(initialLang('tr', ['en-US'])).toBe('tr')
    expect(initialLang('xx', ['tr'])).toBe('tr')
  })

  it('iki sözlük aynı anahtarları taşır, boş metin yoktur', () => {
    expect(en.map(([k]) => k)).toEqual(tr.map(([k]) => k))
    expect([...tr, ...en].filter(([, text]) => !text.trim())).toEqual([])
  })

  it('İngilizce sözlükte Türkçe metin kalmaz', () => {
    expect(en.filter(([, text]) => /[çğışÇĞİŞ]/.test(text))).toEqual([])
  })

  it('bileşenlerde sözlük dışında metin yazılmaz', () => {
    const files = ['components', 'pages', 'card'].flatMap((dir) =>
      readdirSync(join(import.meta.dirname, dir)).map((name) => join(import.meta.dirname, dir, name)))
    const code = (file: string) => readFileSync(file, 'utf-8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/ .*/g, '')
    expect([...files, join(import.meta.dirname, 'App.tsx')].filter((f) => /[çğıöşüÇĞİÖŞÜ]/.test(code(f)))).toEqual([])
  })

  it('sayı, yüzde, tarih ve adlar seçili dilde yazılır', () => {
    const sample = () => [decimal(-1234.5), percent(0.625), percentShort(0.004), euroMillions(56.8e6), shortDate('2026-12-24', true),
      competitionName('UCL'), countryName('Germany'), valueLabel(VALUES[0]!)]
    expect(sample()).toEqual(['−1.234,5', '%62,5', '<%1', '€56,8M', '24 Ara 2026', 'Şampiyonlar Ligi', 'Almanya', '€1M altı'])
    setMessages('en')
    expect(sample()).toEqual(['−1,234.5', '62.5%', '<1%', '€56.8M', '24 Dec 2026', 'Champions League', 'Germany', 'Under €1M'])
  })
})
