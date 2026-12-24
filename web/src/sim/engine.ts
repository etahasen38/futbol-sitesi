import { LEAGUES, type LeagueRules } from '../leagues'
import type { Fixture, Player, Team } from '../types'

export const DEFAULT_ITERATIONS = 5000

/**
 * Kadro değişikliğinin yarattığı Elo farkının gollere etkisi: log(lambda_home / lambda_away)
 * her Elo puanında bu kadar değişir. 2022-2026 arası iki ligin maçlarından tahmin edildi.
 */
export const LOG_GOAL_RATIO_PER_ELO = 0.0035

const MAX_GOALS = 15

export interface Modifications {
  removedPlayerIds: string[]
  transferredPlayers: { playerId: string; toTeamId: string }[]
}

export interface SimInput {
  teams: Team[]
  players: Player[]
  fixtures: Fixture[]
  league: string
  modifications: Modifications
  iterations?: number
  seed?: number
}

export interface Outcome {
  expected_points: number
  title_prob: number
  top4_prob: number
  relegation_prob: number
}

export interface TeamResult {
  teamId: string
  baselineElo: number
  scenarioElo: number
  baseline: Outcome
  scenario: Outcome
  /** senaryo - baseline */
  delta: Outcome
}

export interface SimResult {
  league: string
  iterations: number
  teams: TeamResult[]
}

export interface GoalAverages {
  home: number
  away: number
}

/** Oynanmış maçların ev ve deplasman gol ortalaması. Ev sahibi avantajı bu farktan gelir. */
export function goalAverages(fixtures: Fixture[]): GoalAverages {
  const done = fixtures.filter((f) => f.status === 'FINISHED')
  if (done.length === 0) return { home: 1.5, away: 1.2 } // pipeline/simulate.py ile aynı
  return {
    home: done.reduce((s, f) => s + f.home_goals!, 0) / done.length,
    away: done.reduce((s, f) => s + f.away_goals!, 0) / done.length,
  }
}

type Rated = Pick<Team, 'attack_rating' | 'defense_rating'>

/**
 * DATA_CONTRACT.md'deki beklenen gol formülü; üstüne kadro değişikliğinin Elo farkı eklenir.
 * `eloShift` = ev sahibinin Elo değişimi - deplasmanın Elo değişimi.
 */
export function expectedGoals(home: Rated, away: Rated, averages: GoalAverages, eloShift = 0) {
  const factor = Math.exp((LOG_GOAL_RATIO_PER_ELO * eloShift) / 2)
  return {
    lambda_home: averages.home * home.attack_rating * away.defense_rating * factor,
    lambda_away: (averages.away * away.attack_rating * home.defense_rating) / factor,
  }
}

/** Kadro değişikliklerinin takım Elo'larına etkisi: {takım: Elo farkı}. */
export function eloChanges(players: Player[], teams: Team[], mods: Modifications): Map<string, number> {
  const byId = new Map(players.map((p) => [p.id, p]))
  const teamIds = new Set(teams.map((t) => t.id))
  const changes = new Map<string, number>()
  const add = (team: string, elo: number) => changes.set(team, (changes.get(team) ?? 0) + elo)
  const find = (id: string) => {
    const player = byId.get(id)
    if (!player) throw new Error(`Bilinmeyen oyuncu: ${id}`)
    return player
  }

  const removed = new Set(mods.removedPlayerIds)
  for (const id of removed) {
    const p = find(id)
    add(p.team_id, -p.impact_elo)
  }
  // Aynı oyuncu iki kez transfer edilirse sonuncusu, hem çıkarılıp hem transfer edilirse çıkarma geçerlidir.
  const transfers = new Map(mods.transferredPlayers.map((t) => [t.playerId, t.toTeamId]))
  for (const [id, toTeamId] of transfers) {
    const p = find(id)
    if (!teamIds.has(toTeamId)) throw new Error(`Bilinmeyen takım: ${toTeamId}`)
    if (removed.has(id) || p.team_id === toTeamId) continue
    add(p.team_id, -p.impact_elo)
    add(toTeamId, p.impact_elo)
  }
  return changes
}

/** Küçük ve hızlı, tohumlu rastgele sayı üreteci (mulberry32). */
function createRandom(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** cdf[k] = P(gol <= k) */
function poissonCdf(lambda: number): Float64Array {
  const cdf = new Float64Array(MAX_GOALS + 1)
  let p = Math.exp(-lambda)
  let sum = p
  cdf[0] = sum
  for (let k = 1; k <= MAX_GOALS; k++) {
    p *= lambda / k
    sum += p
    cdf[k] = sum
  }
  return cdf
}

function draw(cdf: Float64Array, u: number): number {
  let k = 0
  while (k < MAX_GOALS && u > cdf[k]!) k++
  return k
}

/** Bir ligin kalan maçlarını `iterations` kez oynatır. `changes`: kadro değişikliğinin takım Elo'suna etkisi. */
export function simulateSeason(
  teams: Team[],
  fixtures: Fixture[],
  changes: Map<string, number>,
  rules: LeagueRules,
  iterations: number,
  seed: number,
): Map<string, Outcome> {
  const n = teams.length
  const index = new Map(teams.map((t, i) => [t.id, i]))
  const headToHead = rules.tiebreak === 'head_to_head'

  // Oynanmış maçlar her simülasyonda aynıdır. Puan, silinen puanları içerdiği için teams.json'dan gelir.
  const basePoints = Int32Array.from(teams, (t) => t.points)
  const baseGd = new Int32Array(n)
  const baseGf = new Int32Array(n)
  const basePairPts = new Int32Array(n * n) // [takım * n + rakip]: aralarındaki maçlarda alınan puan
  const basePairGd = new Int32Array(n * n)

  const points = new Int32Array(n)
  const gd = new Int32Array(n)
  const gf = new Int32Array(n)
  const pairPts = new Int32Array(n * n)
  const pairGd = new Int32Array(n * n)

  const averages = goalAverages(fixtures)
  const remaining: { h: number; a: number; homeCdf: Float64Array; awayCdf: Float64Array }[] = []
  for (const f of fixtures) {
    const h = index.get(f.home_team_id)!
    const a = index.get(f.away_team_id)!
    if (f.status === 'FINISHED') {
      const hg = f.home_goals!
      const ag = f.away_goals!
      baseGd[h]! += hg - ag
      baseGd[a]! += ag - hg
      baseGf[h]! += hg
      baseGf[a]! += ag
      basePairPts[h * n + a]! += hg > ag ? 3 : hg === ag ? 1 : 0
      basePairPts[a * n + h]! += ag > hg ? 3 : hg === ag ? 1 : 0
      basePairGd[h * n + a]! += hg - ag
      basePairGd[a * n + h]! += ag - hg
    } else {
      const { lambda_home, lambda_away } = expectedGoals(
        teams[h]!, teams[a]!, averages,
        (changes.get(f.home_team_id) ?? 0) - (changes.get(f.away_team_id) ?? 0))
      remaining.push({ h, a, homeCdf: poissonCdf(lambda_home), awayCdf: poissonCdf(lambda_away) })
    }
  }

  const random = createRandom(seed)
  const lot = new Float64Array(n) // her şey eşitse kura
  const miniPts = new Int32Array(n)
  const miniGd = new Int32Array(n)
  const order = Array.from({ length: n }, (_, i) => i)
  const compare = (x: number, y: number) =>
    points[y]! - points[x]! ||
    miniPts[y]! - miniPts[x]! ||
    miniGd[y]! - miniGd[x]! ||
    gd[y]! - gd[x]! ||
    gf[y]! - gf[x]! ||
    lot[y]! - lot[x]!

  const sumPoints = new Float64Array(n)
  const titles = new Int32Array(n)
  const top4 = new Int32Array(n)
  const relegated = new Int32Array(n)

  for (let s = 0; s < iterations; s++) {
    points.set(basePoints)
    gd.set(baseGd)
    gf.set(baseGf)
    if (headToHead) {
      pairPts.set(basePairPts)
      pairGd.set(basePairGd)
    }
    for (const { h, a, homeCdf, awayCdf } of remaining) {
      const hg = draw(homeCdf, random())
      const ag = draw(awayCdf, random())
      const hp = hg > ag ? 3 : hg === ag ? 1 : 0
      const ap = ag > hg ? 3 : hg === ag ? 1 : 0
      points[h]! += hp
      points[a]! += ap
      gd[h]! += hg - ag
      gd[a]! += ag - hg
      gf[h]! += hg
      gf[a]! += ag
      if (headToHead) {
        pairPts[h * n + a]! += hp
        pairPts[a * n + h]! += ap
        pairGd[h * n + a]! += hg - ag
        pairGd[a * n + h]! += ag - hg
      }
    }
    for (let i = 0; i < n; i++) lot[i] = random()
    if (headToHead) {
      // Puanı eşit takımların yalnızca kendi aralarındaki maçları
      for (let i = 0; i < n; i++) {
        miniPts[i] = 0
        miniGd[i] = 0
        for (let j = 0; j < n; j++) {
          if (j !== i && points[j] === points[i]) {
            miniPts[i]! += pairPts[i * n + j]!
            miniGd[i]! += pairGd[i * n + j]!
          }
        }
      }
    }
    order.sort(compare)
    for (let rank = 0; rank < n; rank++) {
      const t = order[rank]!
      sumPoints[t]! += points[t]!
      if (rank === 0) titles[t]!++
      if (rank < 4) top4[t]!++
      if (rank >= n - rules.relegationSlots) relegated[t]!++
    }
  }

  return new Map(teams.map((t, i) => [t.id, {
    expected_points: sumPoints[i]! / iterations,
    title_prob: titles[i]! / iterations,
    top4_prob: top4[i]! / iterations,
    relegation_prob: relegated[i]! / iterations,
  }]))
}

const clamp = (x: number) => Math.min(1, Math.max(0, x))

/**
 * Baseline ve senaryoyu karşılaştırır.
 *
 * Baseline, teams.json'daki değerlerin kendisidir; böylece Lig Tablosu ile birebir aynıdır.
 * Senaryo = baseline + iki simülasyonun farkı. İki simülasyon da aynı rastgele sayıları kullanır,
 * fark bu yüzden şansı değil kadro değişikliğini gösterir.
 */
export function runWhatIf(input: SimInput): SimResult {
  const { league, modifications, iterations = DEFAULT_ITERATIONS, seed = 2026 } = input
  const rules = LEAGUES[league]
  if (!rules) throw new Error(`Bilinmeyen lig: ${league}`)
  const teams = input.teams.filter((t) => t.league === league)
  const fixtures = input.fixtures.filter((f) => f.league === league)

  const changes = eloChanges(input.players, input.teams, modifications)
  const changed = teams.some((t) => changes.get(t.id))
  const before = changed ? simulateSeason(teams, fixtures, new Map(), rules, iterations, seed) : null
  const after = changed ? simulateSeason(teams, fixtures, changes, rules, iterations, seed) : null

  return {
    league,
    iterations,
    teams: teams.map((t) => {
      const baseline: Outcome = {
        expected_points: t.expected_points,
        title_prob: t.title_prob,
        top4_prob: t.top4_prob,
        relegation_prob: t.relegation_prob,
      }
      const b = before?.get(t.id) ?? baseline
      const a = after?.get(t.id) ?? baseline
      const scenario: Outcome = {
        expected_points: baseline.expected_points + a.expected_points - b.expected_points,
        title_prob: clamp(baseline.title_prob + a.title_prob - b.title_prob),
        top4_prob: clamp(baseline.top4_prob + a.top4_prob - b.top4_prob),
        relegation_prob: clamp(baseline.relegation_prob + a.relegation_prob - b.relegation_prob),
      }
      return {
        teamId: t.id,
        baselineElo: t.elo,
        scenarioElo: t.elo + (changes.get(t.id) ?? 0),
        baseline,
        scenario,
        delta: {
          expected_points: scenario.expected_points - baseline.expected_points,
          title_prob: scenario.title_prob - baseline.title_prob,
          top4_prob: scenario.top4_prob - baseline.top4_prob,
          relegation_prob: scenario.relegation_prob - baseline.relegation_prob,
        },
      }
    }),
  }
}
