import { POSITIONS, type Position, type PositionalStrength, type Score } from './types'

export const TONES = [
  { min: 80, name: 'elite', color: 'var(--color-score-5)' },
  { min: 65, name: 'strong', color: 'var(--color-score-4)' },
  { min: 50, name: 'good', color: 'var(--color-score-3)' },
  { min: 35, name: 'fair', color: 'var(--color-score-2)' },
  { min: 0, name: 'weak', color: 'var(--color-score-1)' },
] as const

/** Skorun rengi ve düzeyi (adı msg.tone'da); skor yoksa null */
export const tone = (score: Score) => (score === null ? null : TONES.find((t) => Math.round(score) >= t.min)!)

/** Takımın kendi içindeki en güçlü ve en zayıf iki mevkisi. Kullanmadığı mevkiler sayılmaz. */
export function links({ positions }: PositionalStrength): { strong: Position[]; weak: Position[] } {
  const order = POSITIONS.filter((p) => positions[p].slots > 0 && positions[p].score !== null)
    .sort((a, b) => positions[b].score! - positions[a].score!)
  if (order.length < 5) return { strong: [], weak: [] }
  return { strong: order.slice(0, 2), weak: order.slice(-2).reverse() }
}

/** İki skorun farkı, ekranda yazan tam sayılar üzerinden: 63 → 54 her zaman −9'dur. */
export const scoreChange = (before: Score, after: Score) =>
  before === null || after === null ? 0 : Math.round(after) - Math.round(before)
