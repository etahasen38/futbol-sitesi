import { decimal, euroMillions, integer, ratio, signed } from './format'
import { msg } from './i18n'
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

const rowOf = (a: Player, b: Player) =>
  (label: string, value: (p: Player) => number | null, text: (p: Player) => string, ranked = true): CompareRow => {
    const [x, y] = [value(a), value(b)]
    const texts: [string, string] = [text(a), text(b)]
    const tie = x === null || y === null || texts[0] === texts[1]
    return { label, text: texts, better: !ranked || tie ? null : x > y ? 0 : 1 }
  }

export function compareRows(a: Player, b: Player): CompareRow[] {
  const row = rowOf(a, b)
  return [
    row(msg.metric.power, (p) => p.player_elo, (p) => String(Math.round(p.player_elo))),
    row(msg.metric.value, (p) => p.market_value_eur, (p) => euroMillions(p.market_value_eur)),
    row(msg.metric.impact, (p) => p.impact_elo, (p) => decimal(p.impact_elo)),
    row(msg.compare.last6Power, (p) => trend(p, 'elo_delta'), (p) => {
      const t = trend(p, 'elo_delta')
      return t === null ? '—' : signed(t) ?? '0'
    }),
    row(msg.compare.last6Value, (p) => trend(p, 'value_delta'), (p) => signedEuro(trend(p, 'value_delta'))),
    row(msg.common.age, (p) => p.age, (p) => (p.age === null ? msg.compare.unknown : String(p.age)), false),
  ]
}

/** Bu sezonun lig ve UEFA maçları birlikte. */
export function seasonRows(a: Player, b: Player): CompareRow[] {
  const row = rowOf(a, b)
  const count = (key: 'matches' | 'minutes' | 'goals' | 'assists') => (p: Player) => p.season_stats[key]
  const whole = (key: Parameters<typeof count>[0]) => (p: Player) => integer(p.season_stats[key])
  return [
    row(msg.common.matches, count('matches'), whole('matches'), false),
    row(msg.common.minutes, count('minutes'), whole('minutes'), false),
    row(msg.common.goals, count('goals'), whole('goals')),
    row(msg.common.assists, count('assists'), whole('assists')),
    row(msg.metric.ga90, (p) => p.season_stats.ga_per_90, (p) => (p.season_stats.ga_per_90 === null ? '—' : ratio(p.season_stats.ga_per_90))),
  ]
}
