import type { CupFixture, CupOutcome, CupStage, PositionalStrength, Tournament } from '../types'
import {
  clamp, createRandom, DEFAULT_ITERATIONS, draw, expectedGoals, poissonCdf, squadChanges,
  type Change, type Modifications, type SimPlayer, type Squad,
} from './engine'

// Kurallar ve sayılar pipeline/uefa.py ile aynıdır.
const EXTRA_TIME_SHARE = 1 / 3
const TOP8 = 8
const PLAYOFF = 24

export interface CupInput {
  tournament: Tournament
  /** Senaryoda adı geçen oyuncular */
  players: SimPlayer[]
  /** Kadrosu değişen takımların depth_chart'ı: `leagues/{team.league}.json` */
  squads: Squad[]
  modifications: Modifications
  iterations?: number
  seed?: number
}

export interface CupTeamResult {
  teamId: string
  change: Change
  strength: { before: PositionalStrength; after: PositionalStrength } | null
  baseline: CupOutcome
  scenario: CupOutcome
  delta: CupOutcome
}

const KEYS = ['expected_points', 'top8_prob', 'playoff_prob', 'eliminated_prob', 'final_prob', 'title_prob'] as const

/** Lig aşamasının kalanını ve eleme turlarını `iterations` kez oynatır. */
export function simulateTournament(
  { teams, fixtures, goal_averages, standings, league_phase_complete }: Tournament, changes: Map<string, Change>, iterations: number, seed: number,
): Map<string, CupOutcome> {
  const n = teams.length
  const index = new Map(teams.map((t, i) => [t.id, i]))
  const random = createRandom(seed)
  const middle = (goal_averages.home + goal_averages.away) / 2

  // [ev, deplasman] çiftlerinin gol dağılımları; ilk gerektiğinde hesaplanır
  const pair = (averages: { home: number; away: number }) => {
    const cache: ([Float64Array, Float64Array] | undefined)[] = []
    return (h: number, a: number): [number, number] => {
      let cdfs = cache[h * n + a]
      if (!cdfs) {
        const g = expectedGoals(teams[h]!, teams[a]!, averages, changes.get(teams[h]!.id), changes.get(teams[a]!.id))
        cdfs = cache[h * n + a] = [poissonCdf(g.lambda_home), poissonCdf(g.lambda_away)]
      }
      return [draw(cdfs[0], random()), draw(cdfs[1], random())]
    }
  }
  const scaled = (home: number, away: number, share: number) => ({ home: home * share, away: away * share })
  const normal = pair(goal_averages)
  const extra = pair(scaled(goal_averages.home, goal_averages.away, EXTRA_TIME_SHARE))
  const neutral = pair(scaled(middle, middle, 1))
  const neutralExtra = pair(scaled(middle, middle, EXTRA_TIME_SHARE))

  /** İki maçlı eşleşme: `first` ilk maçın, `second` rövanşın ev sahibi. Her zaman aynı sayıda rastgele sayı kullanır. */
  const tie = (first: number, second: number, legs: CupFixture[] = []): number => {
    const played = legs.filter((f) => f.status === 'FINISHED')
    const [h1, a1] = normal(first, second)
    const [h2, a2] = normal(second, first)
    const [h3, a3] = extra(second, first)
    const coin = random() < 0.5
    const shootout = played.find((f) => f.advances)
    if (shootout) return index.get(shootout.advances === 'home' ? shootout.home_team_id : shootout.away_team_id)!
    let gap = played[0] ? played[0].home_goals! - played[0].away_goals! : h1 - a1
    gap += played[1] ? played[1].away_goals! - played[1].home_goals! : a2 - h2
    if (gap === 0 && played.length < 2) gap = a3 - h3
    return gap > 0 || (gap === 0 && coin) ? first : second
  }

  const league = fixtures.filter((f) => f.stage === 'league-phase')
  const games = league.map((f) => ({ f, h: index.get(f.home_team_id)!, a: index.get(f.away_team_id)! }))
  /** Kurası tamamen çekilmiş turun eşleşmeleri, yoksa null */
  const known = (stage: CupStage, count: number) => {
    const ties = new Map<string, CupFixture[]>()
    for (const f of fixtures.filter((x) => x.stage === stage).sort((a, b) => a.date.localeCompare(b.date))) {
      const key = [f.home_team_id, f.away_team_id].sort().join()
      ties.set(key, [...(ties.get(key) ?? []), f])
    }
    return ties.size === count
      ? [...ties.values()].map((legs) => ({ legs, first: index.get(legs[0]!.home_team_id)!, second: index.get(legs[0]!.away_team_id)! }))
      : null
  }
  const playoffs = known('knockout-round-playoffs', 8)
  const last16 = known('round-of-16', 8)
  const quarters = known('quarterfinals', 4)
  const semis = known('semifinals', 2)
  const final = known('final', 1)

  // Eşitlik sırası: puan, averaj, atılan gol, deplasman golü, galibiyet, deplasman galibiyeti, rakiplerin puanı, kura
  const table = Array.from({ length: 7 }, () => new Int32Array(n))
  const points = table[0]!
  const opponentPoints = table[6]!
  const base = table.map(() => new Int32Array(n))
  const add = (t: Int32Array[], h: number, a: number, hg: number, ag: number) => {
    t[0]![h]! += hg > ag ? 3 : hg === ag ? 1 : 0
    t[0]![a]! += ag > hg ? 3 : hg === ag ? 1 : 0
    t[1]![h]! += hg - ag
    t[1]![a]! += ag - hg
    t[2]![h]! += hg
    t[2]![a]! += ag
    t[3]![a]! += ag
    t[4]![h]! += Number(hg > ag)
    t[4]![a]! += Number(ag > hg)
    t[5]![a]! += Number(ag > hg)
  }
  for (const { f, h, a } of games) if (f.status === 'FINISHED') add(base, h, a, f.home_goals!, f.away_goals!)
  const remaining = games.filter(({ f }) => f.status !== 'FINISHED')

  const lot = new Float64Array(n)
  const place = new Map(standings.map((r) => [r.team_id, r.position]))
  const order = teams.map((_, i) => i)
  const compare = (x: number, y: number) => {
    for (const t of table) if (t[x] !== t[y]) return t[y]! - t[x]!
    return lot[y]! - lot[x]!
  }
  const slot = new Int32Array(n) // bracket'taki yer; eleyen takım elediğinin yerini devralır
  const total = KEYS.map(() => new Float64Array(n))
  const [sumPoints, top8, playoff, eliminated, finals, titles] = total as [Float64Array, Float64Array, Float64Array, Float64Array, Float64Array, Float64Array]

  /** Bilinen turun galipleri, tuttukları yere göre sıralı */
  const playKnown = (ties: NonNullable<typeof playoffs>) => {
    const winners = ties.map(({ legs, first, second }) => ({ team: tie(first, second, legs), place: Math.min(slot[first]!, slot[second]!) }))
    for (const w of winners) slot[w.team] = w.place
    return winners.sort((x, y) => x.place - y.place).map((w) => w.team)
  }
  /** Üst sıradaki takım rövanşı evinde oynar. */
  const seeded = (team: number, opponent: number) => {
    const winner = tie(opponent, team)
    slot[winner] = slot[team]!
    return winner
  }
  const shuffle = (x: number, y: number): [number, number] => (random() < 0.5 ? [y, x] : [x, y])

  for (let s = 0; s < iterations; s++) {
    table.forEach((t, k) => t.set(base[k]!))
    for (const { h, a } of remaining) {
      const [hg, ag] = normal(h, a)
      add(table, h, a, hg, ag)
    }
    for (const { h, a } of games) {
      opponentPoints[h]! += points[a]!
      opponentPoints[a]! += points[h]!
    }
    // Lig aşaması bittiyse sıra kesindir, kura çekilmez.
    for (let i = 0; i < n; i++) lot[i] = league_phase_complete ? -place.get(teams[i]!.id)! : random()
    order.sort(compare)
    order.forEach((t, rank) => {
      slot[t] = rank
      sumPoints[t]! += points[t]!
      ;(rank < TOP8 ? top8 : rank < PLAYOFF ? playoff : eliminated)[t]!++
    })

    const through: number[] = playoffs ? playKnown(playoffs) : []
    if (!playoffs) for (let k = 0; k < 4; k++) {
      const [x, y] = shuffle(order[23 - 2 * k]!, order[22 - 2 * k]!)
      through.push(seeded(order[8 + 2 * k]!, x), seeded(order[9 + 2 * k]!, y))
    }
    const eight: number[] = last16 ? playKnown(last16) : []
    if (!last16) for (let k = 0; k < 4; k++) {
      const [x, y] = shuffle(through[6 - 2 * k]!, through[7 - 2 * k]!)
      eight.push(seeded(order[2 * k]!, x), seeded(order[2 * k + 1]!, y))
    }
    let four: number[]
    if (quarters) four = playKnown(quarters)
    else {
      const low = shuffle(eight[6]!, eight[7]!)
      const mid = shuffle(eight[4]!, eight[5]!)
      four = [seeded(eight[0]!, low[0]), seeded(eight[1]!, low[1]), seeded(eight[2]!, mid[0]), seeded(eight[3]!, mid[1])]
    }
    let two: number[]
    if (semis) two = playKnown(semis)
    else {
      const [x, y] = shuffle(four[2]!, four[3]!)
      two = [seeded(four[0]!, x), seeded(four[1]!, y)]
    }
    const [x, y] = two as [number, number]
    finals[x]!++
    finals[y]!++
    const [xg, yg] = neutral(x, y)
    const [xe, ye] = neutralExtra(x, y)
    const coin = random() < 0.5
    const done = final?.[0]!.legs[0]
    let champion = (xg - yg || xe - ye || (coin ? 1 : -1)) > 0 ? x : y
    if (done?.status === 'FINISHED') {
      const gap = done.home_goals! - done.away_goals! || (done.advances === 'home' ? 1 : done.advances === 'away' ? -1 : coin ? 1 : -1)
      champion = index.get(gap > 0 ? done.home_team_id : done.away_team_id)!
    }
    titles[champion]!++
  }
  return new Map(teams.map((t, i) => [t.id, Object.fromEntries(KEYS.map((k, j) => [k, total[j]![i]! / iterations])) as unknown as CupOutcome]))
}

/** Lig simülatöründeki gibi: baseline dosyadaki değerlerdir, senaryo buna iki simülasyonun farkını ekler. */
export function runCupWhatIf(input: CupInput): CupTeamResult[] {
  const { tournament, iterations = DEFAULT_ITERATIONS, seed = 2026 } = input
  const squads = squadChanges(input.players, input.modifications, input.squads)
  const changes = new Map([...squads].map(([id, s]) => [id, s.change]))
  const changed = tournament.teams.some((t) => changes.has(t.id))
  const before = changed ? simulateTournament(tournament, new Map(), iterations, seed) : null
  const after = changed ? simulateTournament(tournament, changes, iterations, seed) : null
  return tournament.standings.map((row) => {
    const each = (value: (k: (typeof KEYS)[number]) => number) =>
      Object.fromEntries(KEYS.map((k) => [k, value(k)])) as unknown as CupOutcome
    const baseline = each((k) => row[k])
    const scenario = each((k) => {
      const value = baseline[k] + (after?.get(row.team_id)![k] ?? 0) - (before?.get(row.team_id)![k] ?? 0)
      return k === 'expected_points' ? value : clamp(value)
    })
    return {
      teamId: row.team_id,
      change: changes.get(row.team_id) ?? { attack: 0, defense: 0 },
      strength: squads.get(row.team_id)?.strength ?? null,
      baseline, scenario, delta: each((k) => scenario[k] - baseline[k]),
    }
  })
}
