import { LEAGUES, type LeagueRules } from '../leagues'
import type { DepthChart, Fixture, PositionalStrength, Team } from '../types'
import { changeSquad, type Change, type SimPlayer, type SquadChange } from './strength'

export type { Change, SimPlayer }

export const DEFAULT_ITERATIONS = 5000

/**
 * Kadro değişikliğinin yarattığı Elo farkının gollere etkisi: log(lambda_home / lambda_away)
 * her Elo puanında bu kadar değişir. 2022-2026 arası Süper Lig ve Premier League maçlarından tahmin edildi.
 */
export const LOG_GOAL_RATIO_PER_ELO = 0.0035

const MAX_GOALS = 15

export interface Modifications {
  removedPlayerIds: string[]
  transferredPlayers: { playerId: string; toTeamId: string }[]
  /** 'average': ayrılan her oyuncunun yerine ortalama bir oyuncu eklenir. Yoksa takım kalan kadrosuyla oynar. */
  fill?: 'average'
}

/** Mevki derinliği bilinen takım. Yoksa oyuncuların etkileri düz toplanır. */
export type Squad = { id: string; depth_chart?: DepthChart }
export type SimTeam = Pick<Team, 'id' | 'elo' | 'attack_rating' | 'defense_rating' | 'points' | 'position' | keyof Outcome> & Squad

export interface SimInput {
  /** Yalnızca simüle edilen ligin takımları */
  teams: SimTeam[]
  /** Senaryoda adı geçen oyuncular; başka ligden de olabilir */
  players: SimPlayer[]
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

/** Simülasyonun ligde verdiği bütün sayılar; ilk dördü puan durumu dosyasında da vardır */
export interface SeasonOutcome extends Outcome {
  /** Ligden Avrupa kupalarına giden sıralarda bitirme ihtimali (`europeanPlaces`) */
  europe_prob: number
  /** Ortalama sıra */
  position: number
  goal_difference: number
}

export interface TeamResult {
  teamId: string
  baselineElo: number
  scenarioElo: number
  change: Change
  /** Yalnızca kadrosu değişen takımda: mevki ve hat güçlerinin önceki ve sonraki hali */
  strength: { before: PositionalStrength; after: PositionalStrength } | null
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

const NONE: Change = { attack: 0, defense: 0 }

/**
 * DATA_CONTRACT.md'deki beklenen gol formülü. Hücum değişimi takımın attığı golü, savunma değişimi
 * yediği golü etkiler; toplam etki tek Elo farkı kullanılsaydı olacağı kadardır.
 */
export function expectedGoals(home: Rated, away: Rated, averages: GoalAverages, homeChange = NONE, awayChange = NONE) {
  const factor = (own: Change, other: Change) => Math.exp(LOG_GOAL_RATIO_PER_ELO * (own.attack - other.defense))
  return {
    lambda_home: averages.home * home.attack_rating * away.defense_rating * factor(homeChange, awayChange),
    lambda_away: averages.away * away.attack_rating * home.defense_rating * factor(awayChange, homeChange),
  }
}

/** Kadro değişikliklerinin takımlara etkisi. Yalnızca değişen takımlar bulunur. */
export function squadChanges(players: SimPlayer[], mods: Modifications, squads: Squad[]): Map<string, SquadChange> {
  const byId = new Map(players.map((p) => [p.id, p]))
  const moves = new Map<string, { out: SimPlayer[]; incoming: SimPlayer[] }>()
  const at = (team: string) => {
    if (!moves.has(team)) moves.set(team, { out: [], incoming: [] })
    return moves.get(team)!
  }
  const find = (id: string) => {
    const player = byId.get(id)
    if (!player) throw new Error(`Bilinmeyen oyuncu: ${id}`)
    return player
  }

  const removed = new Set(mods.removedPlayerIds)
  for (const id of removed) {
    const p = find(id)
    at(p.team_id).out.push(p)
  }
  // Aynı oyuncu iki kez transfer edilirse sonuncusu, hem çıkarılıp hem transfer edilirse çıkarma geçerlidir.
  const transfers = new Map(mods.transferredPlayers.map((t) => [t.playerId, t.toTeamId]))
  for (const [id, toTeamId] of transfers) {
    const p = find(id)
    if (removed.has(id) || p.team_id === toTeamId) continue
    at(p.team_id).out.push(p)
    at(toTeamId).incoming.push(p)
  }
  const charts = new Map(squads.map((s) => [s.id, s.depth_chart]))
  return new Map([...moves].map(([team, { out, incoming }]) => [team, changeSquad(charts.get(team), out, incoming, mods.fill === 'average')]))
}

/** Küçük ve hızlı, tohumlu rastgele sayı üreteci (mulberry32). */
export function createRandom(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** cdf[k] = P(gol <= k) */
export function poissonCdf(lambda: number): Float64Array {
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

export function draw(cdf: Float64Array, u: number): number {
  let k = 0
  while (k < MAX_GOALS && u > cdf[k]!) k++
  return k
}

/** Bir ligin kalan maçlarını `iterations` kez oynatır. `changes`: kadro değişikliklerinin takımlara etkisi. */
export function simulateSeason(
  teams: SimTeam[],
  allFixtures: Fixture[],
  changes: Map<string, Change>,
  rules: LeagueRules,
  iterations: number,
  seed: number,
  averages = goalAverages(allFixtures),
): Map<string, SeasonOutcome> {
  const n = teams.length
  const index = new Map(teams.map((t, i) => [t.id, i]))
  const headToHead = rules.tiebreak === 'head_to_head'
  const byWins = rules.tiebreak === 'wins'
  const fixtures = [...allFixtures].sort((a, b) => a.date.localeCompare(b.date))

  // Oynanmış maçlar her simülasyonda aynıdır. Puan, silinen puanları içerdiği için puan durumundan gelir.
  const basePoints = Int32Array.from(teams, (t) => t.points)
  const baseGd = new Int32Array(n)
  const baseGf = new Int32Array(n)
  const baseWins = new Int32Array(n)
  const basePairPts = new Int32Array(n * n) // [takım * n + rakip]: aralarındaki maçlarda alınan puan
  const basePairGd = new Int32Array(n * n)

  const points = new Int32Array(n)
  const gd = new Int32Array(n)
  const gf = new Int32Array(n)
  const wins = new Int32Array(n)
  const pairPts = new Int32Array(n * n)
  const pairGd = new Int32Array(n * n)

  const cdfs = (h: number, a: number) => {
    const goals = expectedGoals(teams[h]!, teams[a]!, averages, changes.get(teams[h]!.id), changes.get(teams[a]!.id))
    return { h, a, homeCdf: poissonCdf(goals.lambda_home), awayCdf: poissonCdf(goals.lambda_away) }
  }
  const remaining: ReturnType<typeof cdfs>[] = []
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
      baseWins[h]! += Number(hg > ag)
      baseWins[a]! += Number(ag > hg)
      basePairPts[h * n + a]! += hg > ag ? 3 : hg === ag ? 1 : 0
      basePairPts[a * n + h]! += ag > hg ? 3 : hg === ag ? 1 : 0
      basePairGd[h * n + a]! += hg - ag
      basePairGd[a * n + h]! += ag - hg
    } else {
      remaining.push(cdfs(h, a))
    }
  }

  // Bölünen lig: üst ve alt yarı kendi içinde birer maç daha yapar, alt yarı üst yarıyı geçemez.
  const beforeSplit = rules.splitAfter ? (n * rules.splitAfter) / 2 : Infinity
  const splitKnown = fixtures.length > beforeSplit // bölünme fikstürü açıklandı
  const upper = new Int32Array(n)
  if (splitKnown) {
    // İlk bölümde yarılar kesinleşmiştir; aynı yarıdakiler bölünmeden sonra yalnızca birbirleriyle oynar.
    const table = new Map(teams.map((t) => [t.id, 0]))
    for (const f of fixtures.slice(0, beforeSplit)) {
      if (f.status !== 'FINISHED') continue
      const gap = f.home_goals! - f.away_goals!
      table.set(f.home_team_id, table.get(f.home_team_id)! + (gap > 0 ? 3 : gap === 0 ? 1 : 0) * 1000 + gap)
      table.set(f.away_team_id, table.get(f.away_team_id)! + (gap < 0 ? 3 : gap === 0 ? 1 : 0) * 1000 - gap)
    }
    const top = [...table].sort((x, y) => y[1] - x[1]).slice(0, n / 2)
    for (const [id] of top) upper[index.get(id)!] = 1
  }
  const simulateSplit = rules.splitAfter !== undefined && !splitKnown
  const pairings = simulateSplit
    ? Array.from({ length: n * n }, (_, k) => cdfs(Math.floor(k / n), k % n))
    : []

  const random = createRandom(seed)
  const lot = new Float64Array(n) // her şey eşitse kura
  const miniPts = new Int32Array(n)
  const miniGd = new Int32Array(n)
  const order = Array.from({ length: n }, (_, i) => i)
  const compare = (x: number, y: number) =>
    upper[y]! - upper[x]! ||
    points[y]! - points[x]! ||
    miniPts[y]! - miniPts[x]! ||
    miniGd[y]! - miniGd[x]! ||
    (byWins ? wins[y]! - wins[x]! : 0) ||
    gd[y]! - gd[x]! ||
    gf[y]! - gf[x]! ||
    lot[y]! - lot[x]!

  const sumPoints = new Float64Array(n)
  const sumGd = new Float64Array(n)
  const sumRank = new Float64Array(n)
  const europe = new Int32Array(n)
  const titles = new Int32Array(n)
  const top4 = new Int32Array(n)
  const relegated = new Int32Array(n)

  const play = ({ h, a, homeCdf, awayCdf }: ReturnType<typeof cdfs>) => {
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
    if (byWins) {
      wins[h]! += Number(hg > ag)
      wins[a]! += Number(ag > hg)
    }
    if (headToHead) {
      pairPts[h * n + a]! += hp
      pairPts[a * n + h]! += ap
      pairGd[h * n + a]! += hg - ag
      pairGd[a * n + h]! += ag - hg
    }
  }

  for (let s = 0; s < iterations; s++) {
    points.set(basePoints)
    gd.set(baseGd)
    gf.set(baseGf)
    if (headToHead) {
      pairPts.set(basePairPts)
      pairGd.set(basePairGd)
    }
    if (byWins) wins.set(baseWins)
    for (const match of remaining) play(match)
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
    if (simulateSplit) {
      upper.fill(0)
      order.sort(compare)
      const table = [...order]
      for (let i = 0; i < n; i++) upper[table[i]!] = Number(i < n / 2)
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < (i < n / 2 ? n / 2 : n); j++) {
          const x = table[i]!
          const y = table[j]!
          play(pairings[random() < 0.5 ? x * n + y : y * n + x]!)
        }
      }
    }
    order.sort(compare)
    for (let rank = 0; rank < n; rank++) {
      const t = order[rank]!
      sumPoints[t]! += points[t]!
      sumGd[t]! += gd[t]!
      sumRank[t]! += rank + 1
      if (rank < rules.europeanPlaces) europe[t]!++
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
    europe_prob: europe[i]! / iterations,
    position: sumRank[i]! / iterations,
    goal_difference: sumGd[i]! / iterations,
  }]))
}

export const clamp = (x: number) => Math.min(1, Math.max(0, x))

/**
 * Baseline ve senaryoyu karşılaştırır.
 *
 * Baseline, puan durumundaki değerlerin kendisidir; böylece lig sayfası ile birebir aynıdır.
 * Senaryo = baseline + iki simülasyonun farkı. İki simülasyon da aynı rastgele sayıları kullanır,
 * fark bu yüzden şansı değil kadro değişikliğini gösterir.
 */
export function runWhatIf(input: SimInput): SimResult {
  const { league, modifications, teams, fixtures, iterations = DEFAULT_ITERATIONS, seed = 2026 } = input
  const rules = LEAGUES[league]
  if (!rules) throw new Error(`Bilinmeyen lig: ${league}`)

  const squads = squadChanges(input.players, modifications, teams)
  const changes = new Map([...squads].map(([id, s]) => [id, s.change]))
  const changed = teams.some((t) => changes.has(t.id))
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
      const { attack, defense } = changes.get(t.id) ?? NONE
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
        scenarioElo: t.elo + attack + defense,
        change: { attack, defense },
        strength: squads.get(t.id)?.strength ?? null,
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

/** Sezonu ilk haftadan oynatan simülasyonun girdisi */
export interface ReplayInput extends SimInput {
  replay: true
  /** Gerçek takımın yerine aynı kimlikle oynayacak takımlar. `teams` gerçek takımlar kalır, karşılaştırma onlarla yapılır. */
  teamOverrides?: SimTeam[]
}

/** Ortalama puana göre dizilmiş tablodaki yer ve ortalama puan */
export interface ReplayPlace {
  rank: number
  points: number
}

export interface ReplayRow {
  teamId: string
  /** Bugüne kadar oynanmış maçlar; `pointsDelta` ve `rankDelta` simülasyon eksi gerçek, artı daha iyi */
  toDate: ReplayPlace & {
    played: number
    actualRank: number
    actualPoints: number
    pointsDelta: number
    rankDelta: number
    /** Kadro değişikliği olmadan */
    before: ReplayPlace
  }
  /** Bütün sezon */
  season: { rank: number; outcome: SeasonOutcome; before: SeasonOutcome }
}

/**
 * Oynanmış sonuçları siler, sezonu takımların bugünkü gücüyle ilk haftadan oynatır.
 *
 * Gol ortalaması gerçek maçlardan gelir, silinen puanlar geçerli kalır. Değişiklikli ve değişikliksiz sezon aynı
 * rastgele sayıları kullanır. Bölünen ligde (İskoçya) yarılar her simülasyonda yeniden belirlenir; bugüne kadarki
 * tablo ise gerçekten oynanmış eşleşmelerdir ve bölünmesiz sıralanır.
 */
export function runReplay(input: ReplayInput): ReplayRow[] {
  const { league, modifications, teams, fixtures, teamOverrides = [], iterations = DEFAULT_ITERATIONS, seed = 2026 } = input
  const rules = LEAGUES[league]
  if (!rules) throw new Error(`Bilinmeyen lig: ${league}`)

  const averages = goalAverages(fixtures)
  const played = new Map(teams.map((t) => [t.id, 0]))
  const earned = new Map(teams.map((t) => [t.id, 0]))
  const done = fixtures.filter((f) => f.status === 'FINISHED')
  for (const f of done) {
    const gap = f.home_goals! - f.away_goals!
    for (const [id, diff] of [[f.home_team_id, gap], [f.away_team_id, -gap]] as const) {
      played.set(id, played.get(id)! + 1)
      earned.set(id, earned.get(id)! + (diff > 0 ? 3 : diff === 0 ? 1 : 0))
    }
  }
  const reset = (f: Fixture): Fixture => ({ ...f, status: 'SCHEDULED', home_goals: null, away_goals: null })
  const start = (list: SimTeam[]) => list.map((t) => ({ ...t, points: penalty.get(t.id)! }))
  const penalty = new Map(teams.map((t) => [t.id, t.points - earned.get(t.id)!]))

  const regular = rules.splitAfter ? (teams.length * rules.splitAfter) / 2 : fixtures.length
  const whole = [...fixtures].sort((a, b) => a.date.localeCompare(b.date)).slice(0, regular).map(reset)
  const soFar = done.map(reset)

  const overrides = new Map(teamOverrides.map((t) => [t.id, t]))
  const changes = new Map([...squadChanges(input.players, modifications, teams)].map(([id, s]) => [id, s.change]))
  const original = start(teams)
  const altered = start(teams.map((t) => overrides.get(t.id) ?? t))
  const changed = teams.some((t) => changes.has(t.id) || overrides.has(t.id))

  const run = (list: Fixture[], leagueRules: LeagueRules) => {
    const before = simulateSeason(original, list, new Map(), leagueRules, iterations, seed, averages)
    return { before, after: changed ? simulateSeason(altered, list, changes, leagueRules, iterations, seed, averages) : before }
  }
  const toDate = run(soFar, { ...rules, splitAfter: undefined })
  const season = run(whole, rules)
  const ranks = (result: Map<string, SeasonOutcome>) =>
    new Map([...result].sort(([, a], [, b]) => b.expected_points - a.expected_points || b.goal_difference - a.goal_difference).map(([id], i) => [id, i + 1]))
  const rank = { now: ranks(toDate.after), nowBefore: ranks(toDate.before), end: ranks(season.after) }

  return teams.map(({ id, points: actualPoints, position: actualRank }) => {
    const points = toDate.after.get(id)!.expected_points
    return {
      teamId: id,
      toDate: {
        rank: rank.now.get(id)!, points, played: played.get(id)!, actualRank, actualPoints,
        pointsDelta: points - actualPoints, rankDelta: actualRank - rank.now.get(id)!,
        before: { rank: rank.nowBefore.get(id)!, points: toDate.before.get(id)!.expected_points },
      },
      season: { rank: rank.end.get(id)!, outcome: season.after.get(id)!, before: season.before.get(id)! },
    }
  })
}
