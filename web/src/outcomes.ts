import { decimal, percent } from './format'
import type { Outcome } from './sim/engine'
import type { CupOutcome } from './types'

/** Simülasyon sonucunun ekranda ve kartta gösterilen bir sütunu */
export interface OutcomeColumn<K extends string = string> {
  key: K
  label: string
  /** Dar sütun için */
  short: string
  format: (value: number) => string
  /** Farkın ekrandaki birimi: olasılıklar yüzde puanı olur */
  scale: number
  /** 1: artması iyi, -1: artması kötü, 0: ikisi de değil */
  good: 1 | -1 | 0
}

const chance = <K extends string>(key: K, label: string, short = label, good: 1 | -1 | 0 = 1): OutcomeColumn<K> =>
  ({ key, label, short, format: percent, scale: 100, good })
const POINTS: OutcomeColumn<'expected_points'> = {
  key: 'expected_points', label: 'Beklenen puan', short: 'Puan', format: decimal, scale: 1, good: 1,
}

export const LEAGUE_OUTCOMES: OutcomeColumn<keyof Outcome>[] = [
  POINTS, chance('title_prob', 'Şampiyonluk', 'Şamp.'), chance('top4_prob', 'İlk 4'), chance('relegation_prob', 'Düşme', 'Düşme', -1),
]
/** Play-off'un artması, ilk 8'den düşen takımda kötü, elenecek takımda iyidir. */
const CUP_OUTCOMES: OutcomeColumn<keyof CupOutcome>[] = [
  POINTS, chance('top8_prob', 'İlk 8'), chance('playoff_prob', 'Play-off', 'Play-off', 0), chance('title_prob', 'Şampiyonluk', 'Şamp.'),
]
const CUP_KNOCKOUT: OutcomeColumn<keyof CupOutcome>[] = [chance('title_prob', 'Şampiyonluk', 'Şamp.'), chance('final_prob', 'Final')]

/** Lig aşaması bittiyse puan, ilk 8 ve play-off artık değişmez. */
export const cupOutcomes = (leaguePhaseComplete: boolean) => (leaguePhaseComplete ? CUP_KNOCKOUT : CUP_OUTCOMES)

export interface OutcomeRow<K extends string = string> {
  teamId: string
  baseline: Record<K, number>
  scenario: Record<K, number>
  delta: Record<K, number>
}
