import { decimal, percent } from './format'
import type { Outcome } from './sim/engine'
import type { CupOutcome } from './types'

export type OutcomeKey = keyof Outcome | keyof CupOutcome

/** Simülasyon sonucunun ekranda ve kartta gösterilen bir sütunu; adı msg.outcome'dadır. */
export interface OutcomeColumn<K extends OutcomeKey = OutcomeKey> {
  key: K
  format: (value: number) => string
  /** Farkın ekrandaki birimi: olasılıklar yüzde puanı olur */
  scale: number
  /** 1: artması iyi, -1: artması kötü, 0: ikisi de değil */
  good: 1 | -1 | 0
}

const chance = <K extends OutcomeKey>(key: K, good: 1 | -1 | 0 = 1): OutcomeColumn<K> => ({ key, format: percent, scale: 100, good })
const POINTS: OutcomeColumn<'expected_points'> = { key: 'expected_points', format: decimal, scale: 1, good: 1 }

export const LEAGUE_OUTCOMES: OutcomeColumn<keyof Outcome>[] = [POINTS, chance('title_prob'), chance('top4_prob'), chance('relegation_prob', -1)]
/** Play-off'un artması, ilk 8'den düşen takımda kötü, elenecek takımda iyidir. */
const CUP_OUTCOMES: OutcomeColumn<keyof CupOutcome>[] = [POINTS, chance('top8_prob'), chance('playoff_prob', 0), chance('title_prob')]
const CUP_KNOCKOUT: OutcomeColumn<keyof CupOutcome>[] = [chance('title_prob'), chance('final_prob')]

/** Lig aşaması bittiyse puan, ilk 8 ve play-off artık değişmez. */
export const cupOutcomes = (leaguePhaseComplete: boolean) => (leaguePhaseComplete ? CUP_KNOCKOUT : CUP_OUTCOMES)

export interface OutcomeRow<K extends OutcomeKey = OutcomeKey> {
  teamId: string
  baseline: Record<K, number>
  scenario: Record<K, number>
  delta: Record<K, number>
}
