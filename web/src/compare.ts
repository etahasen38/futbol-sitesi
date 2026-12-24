import { decimal, euroMillions, integer, signed } from './format'
import type { Player } from './types'

export interface CompareRow {
  label: string
  text: [string, string]
  /** Yüksek olan taraf; eşitse ya da kıyaslanmıyorsa null */
  better: 0 | 1 | null
}

/** Son maçlardaki toplam değişim; hiç maç yoksa null. */
export const trend = (p: Player, key: 'elo_delta' | 'value_delta') =>
  p.recent_matches.some((m) => m[key] !== null) ? p.recent_matches.reduce((sum, m) => sum + (m[key] ?? 0), 0) : null

const signedEuro = (x: number | null) =>
  x === null ? '—' : x === 0 ? '€0' : `${x > 0 ? '+' : '−'}${euroMillions(Math.abs(x))}`

export function compareRows(a: Player, b: Player): CompareRow[] {
  const row = (label: string, value: (p: Player) => number | null, text: (p: Player) => string, ranked = true): CompareRow => {
    const [x, y] = [value(a), value(b)]
    const texts: [string, string] = [text(a), text(b)]
    const tie = x === null || y === null || texts[0] === texts[1]
    return { label, text: texts, better: !ranked || tie ? null : x > y ? 0 : 1 }
  }
  return [
    row('Oyuncu Elo', (p) => p.player_elo, (p) => String(Math.round(p.player_elo))),
    row('Tahmini değer', (p) => p.market_value_eur, (p) => euroMillions(p.market_value_eur)),
    row('Hücum etkisi (Elo)', (p) => p.attack_impact_elo, (p) => decimal(p.attack_impact_elo)),
    row('Savunma etkisi (Elo)', (p) => p.defense_impact_elo, (p) => decimal(p.defense_impact_elo)),
    row('Son 6 maç, Elo', (p) => trend(p, 'elo_delta'), (p) => {
      const t = trend(p, 'elo_delta')
      return t === null ? '—' : signed(t) ?? '0'
    }),
    row('Son 6 maç, değer', (p) => trend(p, 'value_delta'), (p) => signedEuro(trend(p, 'value_delta'))),
    row('Yaş', (p) => p.age, (p) => (p.age === null ? 'Bilinmiyor' : String(p.age)), false),
    row('Lig golü / asisti', (p) => p.goals_season + p.assists_season, (p) => `${p.goals_season} / ${p.assists_season}`),
    row('Lig dakikası', (p) => p.minutes_season, (p) => integer(p.minutes_season), false),
  ]
}
