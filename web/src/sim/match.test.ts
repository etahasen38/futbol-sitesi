import { describe, expect, it } from 'vitest'
import type { Position } from '../types'
import { forecast, playerWeights, scoreTable, simulateMatch, type Scorer } from './match'

const SIZE = 13
const player = (id: string, primary_position: Position, minutes: number, goals = 0, assists = 0): Scorer =>
  ({ id, primary_position, season_stats: { minutes, goals, assists } })

describe('skor dağılımı', () => {
  it('ortalama goller korunur, iki takımın golleri hafifçe birlikte artar', () => {
    const table = scoreTable(1.7, 0.9)
    const mean = (f: (h: number, a: number) => number) => table.reduce((s, p, k) => s + p * f(Math.floor(k / SIZE), k % SIZE), 0)
    expect(mean(() => 1)).toBeCloseTo(1, 10)
    expect(mean((h) => h)).toBeCloseTo(1.7, 4)
    expect(mean((_, a) => a)).toBeCloseTo(0.9, 4)
    expect(mean((h, a) => (h - 1.7) * (a - 0.9))).toBeCloseTo(0.02, 4)
  })
  it('golsüz maç elle hesapla aynıdır, golü beklenmeyen takım gol atmaz', () => {
    // e^-(λ1 + λ2 + λ3) = e^-(1.68 + 0.88 + 0.02)
    expect(forecast(1.7, 0.9, 200).scores.find((s) => !s.home && !s.away)!.prob).toBeCloseTo(Math.exp(-2.58), 8)
    const q = forecast(1, 0)
    expect([q.home, q.away, q.bothScore]).toEqual([expect.closeTo(1 - Math.exp(-1), 6), 0, 0])
  })
  it('bütün ihtimaller aynı skorlardan çıkar', () => {
    const f = forecast(1.7, 0.9, 200)
    const sum = (test: (h: number, a: number) => boolean) => f.scores.filter((s) => test(s.home, s.away)).reduce((t, s) => t + s.prob, 0)
    expect(f.home + f.draw + f.away).toBeCloseTo(1, 10)
    expect(sum((h, a) => h > a)).toBeCloseTo(f.home, 10)
    expect(f.over.map((x) => x.toFixed(8))).toEqual([2, 3, 4].map((n) => sum((h, a) => h + a >= n).toFixed(8)))
    expect(sum((_, a) => a === 0)).toBeCloseTo(f.cleanSheet.home, 10)
    expect(sum((h, a) => h > 0 && a > 0)).toBeCloseTo(f.bothScore, 10)
    expect(Object.values(f.margins).reduce((a, b) => a + b)).toBeCloseTo(1, 10)
    expect(forecast(1.7, 0.9).scores).toHaveLength(6)
  })
})

describe('maçın 10.000 kez oynatılması', () => {
  const squad = [player('st', 'ST', 1500, 12, 2), player('lw', 'LW', 1400, 5, 8), player('cb', 'CB', 1600, 1), player('gk', 'GK', 1800), player('sub', 'ST', 300, 1)]
  const weights = playerWeights(squad)
  const run = (seed = 'a') => simulateMatch({ goals: { home: 1.8, away: 1.1 }, home: weights, away: null, seed })

  it('hesaplanan ihtimallerden en çok binde bir sapar', () => {
    const [sim, exact] = [run(), forecast(1.8, 1.1)]
    expect(sim.iterations).toBe(10_000)
    for (const k of ['home', 'draw', 'away', 'bothScore'] as const) expect(Math.abs(sim[k] - exact[k])).toBeLessThan(0.001)
    sim.over.forEach((x, i) => expect(Math.abs(x - exact.over[i]!)).toBeLessThan(0.001))
  })
  it('aynı maç aynı sonucu verir', () => {
    expect(run()).toEqual(run())
    expect(run('b').players).not.toEqual(run().players)
  })
  it('gol ihtimali formülle uyuşur, kadrosu bilinmeyen takımda aday yoktur', () => {
    const sim = run()
    const total = weights.reduce((s, w) => s + w.goals, 0)
    // Oyuncunun golleri de Poisson dağılır: 1 - e^-(λ × pay × 0.97)
    for (const [i, w] of weights.entries()) expect(Math.abs(sim.players.home![i]!.goal - (1 - Math.exp(-1.8 * 0.97 * (w.goals / total))))).toBeLessThan(0.02)
    expect(sim.players.away).toBeNull()
    expect(sim.firstGoal.home + sim.firstGoal.away + sim.firstGoal.none).toBeCloseTo(1, 10)
    expect(sim.firstGoal.home).toBeGreaterThan(sim.firstGoal.away)
  })
  it('oynamayanın süresi aynı hattaki oyuncuya geçer', () => {
    const many = [...squad, ...Array.from({ length: 12 }, (_, i) => player(`m${i}`, 'CM', 900))]
    const of = (list: ReturnType<typeof playerWeights>, id: string) => list.find((w) => w.id === id)
    const without = playerWeights(many, new Set(['st']))
    expect(of(without, 'st')).toBeUndefined()
    expect(of(without, 'sub')!.goals).toBeGreaterThan(of(playerWeights(many), 'sub')!.goals)
    expect(of(without, 'cb')).toEqual(of(playerWeights(many), 'cb'))
  })
  it('sezon başında, kimse oynamamışken de çalışır', () => {
    const w = playerWeights([player('a', 'ST', 0), player('b', 'CB', 0)])
    expect(w[0]!.goals).toBeGreaterThan(w[1]!.goals)
  })
})
