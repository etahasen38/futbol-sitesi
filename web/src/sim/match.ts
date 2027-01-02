import { LINE_POSITIONS } from '../leagues'
import { LINES, type Player, type Position } from '../types'
import { createRandom } from './engine'

/**
 * Tek maçın simülasyonu. Goller çift değişkenli Poisson dağılımından gelir: iki takımın golleri küçük bir ortak
 * bileşeni paylaşır. Beklenen goller dışarıdan (matchPredictor.ts) verilir, böylece sezon simülasyonuyla çelişmez.
 * Sabitlerin nasıl ölçüldüğü docs/DATA_CONTRACT.md'nin 7. bölümündedir.
 */
export const MATCH_ITERATIONS = 10_000
/** İki takımın ortak gol bileşeni (λ3); on ligin 17.911 maçında olabilirliği en yüksek yapan değer */
const SHARED_GOALS = 0.02
/** Skor tablosu bu gole kadar hesaplanır; ötesinin payı yok denecek kadar azdır. */
const MAX_GOALS = 12
const SIZE = MAX_GOALS + 1
export const TOP_SCORES = 6

export const GOAL_LINES = [1.5, 2.5, 3.5] as const
/** Ev sahibinin farkı: 2+ farkla kazanır, 1 farkla kazanır, berabere, 1 farkla kaybeder, 2+ farkla kaybeder */
export const MARGINS = ['home2', 'home1', 'draw', 'away1', 'away2'] as const

export interface Forecast {
  home: number
  draw: number
  away: number
  goals: { home: number; away: number }
  /** En olası skorlar, olasılığa göre */
  scores: { home: number; away: number; prob: number }[]
  /** GOAL_LINES sırasıyla: toplam golün çizgiyi aşma ihtimali */
  over: [number, number, number]
  bothScore: number
  /** Takımın gol yememe ihtimali */
  cleanSheet: { home: number; away: number }
  margins: Record<(typeof MARGINS)[number], number>
}

/** Skorların olasılıkları: [ev golü * SIZE + deplasman golü], toplamı 1 */
export function scoreTable(home: number, away: number): Float64Array {
  const shared = Math.min(SHARED_GOALS, home / 2, away / 2)
  const poisson = (lambda: number) => {
    const p = new Float64Array(SIZE)
    p[0] = Math.exp(-lambda)
    for (let k = 1; k < SIZE; k++) p[k] = (p[k - 1]! * lambda) / k
    return p
  }
  const [h, a, both] = [poisson(home - shared), poisson(away - shared), poisson(shared)]
  const table = new Float64Array(SIZE * SIZE)
  let total = 0
  for (let i = 0; i < SIZE; i++) {
    for (let j = 0; j < SIZE; j++) {
      let p = 0
      for (let k = 0; k <= Math.min(i, j); k++) p += both[k]! * h[i - k]! * a[j - k]!
      table[i * SIZE + j] = p
      total += p
    }
  }
  return table.map((p) => p / total)
}

/** Skor dağılımından ekrandaki bütün ihtimaller */
function describe(table: Float64Array, goals: Forecast['goals'], top: number): Forecast {
  const cells = Array.from(table, (prob, k) => ({ home: Math.floor(k / SIZE), away: k % SIZE, prob }))
  const sum = (test: (h: number, a: number) => boolean) => cells.reduce((s, c) => (test(c.home, c.away) ? s + c.prob : s), 0)
  const margins = {
    home2: sum((h, a) => h - a >= 2), home1: sum((h, a) => h - a === 1), draw: sum((h, a) => h === a),
    away1: sum((h, a) => a - h === 1), away2: sum((h, a) => a - h >= 2),
  }
  return {
    home: margins.home2 + margins.home1, draw: margins.draw, away: margins.away1 + margins.away2, goals, margins,
    scores: cells.sort((x, y) => y.prob - x.prob).slice(0, top),
    over: GOAL_LINES.map((line) => sum((h, a) => h + a > line)) as Forecast['over'],
    bothScore: sum((h, a) => h > 0 && a > 0),
    cleanSheet: { home: sum((_, a) => a === 0), away: sum((h) => h === 0) },
  }
}

/** Beklenen gollerden ihtimaller, simülasyonsuz; listelerdeki kısa tahminler için */
export const forecast = (home: number, away: number, top = TOP_SCORES): Forecast => describe(scoreTable(home, away), { home, away }, top)

/** Mevkinin 90 dakikadaki ortalama golü ve asisti; on ligde 2026/27 sezonunun ilk yarısı */
const GOAL_RATE: Record<Position, number> = { GK: 0.001, CB: 0.047, LB: 0.061, RB: 0.06, DM: 0.069, CM: 0.104, AM: 0.272, LW: 0.23, RW: 0.229, ST: 0.466 }
const ASSIST_RATE: Record<Position, number> = { GK: 0.007, CB: 0.03, LB: 0.1, RB: 0.101, DM: 0.097, CM: 0.097, AM: 0.188, LW: 0.209, RW: 0.194, ST: 0.135 }
/** Oyuncunun kendi ortalamasına, mevkisinin bu kadar maçlık ortalaması katılır; az maçta uç değer çıkmaz. */
const GOAL_PRIOR = 15
const ASSIST_PRIOR = 25
const ASSISTED = 0.7
const OWN_GOALS = 0.03

export type Scorer = Pick<Player, 'id' | 'primary_position'> & { season_stats: Pick<Player['season_stats'], 'minutes' | 'goals' | 'assists'> }

export interface PlayerWeight {
  id: string
  goals: number
  assists: number
}

/**
 * Takımın gollerini ve asistlerini oyunculara dağıtan ağırlıklar: beklenen süre × 90 dakikalık ortalama.
 * Oynamayan oyuncunun süresi aynı hattaki takım arkadaşlarına geçer.
 */
export function playerWeights(players: Scorer[], out: ReadonlySet<string> = new Set()): PlayerWeight[] {
  // +1: sezonun ilk maçından önce herkes eşit sayılır.
  const total = players.reduce((s, p) => s + p.season_stats.minutes + 1, 0)
  const share = new Map(players.map((p) => [p.id, Math.min(1, (11 * (p.season_stats.minutes + 1)) / total)]))
  for (const line of LINES) {
    const group = players.filter((p) => LINE_POSITIONS[line].includes(p.primary_position))
    const inside = group.filter((p) => !out.has(p.id))
    let missing = group.reduce((s, p) => s + (out.has(p.id) ? share.get(p.id)! : 0), 0)
    // Kimse maçın tamamından fazla oynayamaz; artan süre kalanlara geçer.
    for (let round = 0; round < 5 && missing > 1e-6; round++) {
      const open = inside.filter((p) => share.get(p.id)! < 1)
      const sum = open.reduce((s, p) => s + share.get(p.id)!, 0)
      if (!sum) break
      const extra = missing
      for (const p of open) {
        const now = share.get(p.id)!
        const next = Math.min(1, now + (extra * now) / sum)
        share.set(p.id, next)
        missing -= next - now
      }
    }
  }
  return players.filter((p) => !out.has(p.id)).map((p) => weigh(p, share.get(p.id)!))
}

/** `share`: oyuncunun maçın ne kadarında sahada olacağı */
function weigh({ id, primary_position: position, season_stats: s }: Scorer, share: number): PlayerWeight {
  const games = s.minutes / 90
  return {
    id,
    goals: (share * (s.goals + GOAL_PRIOR * GOAL_RATE[position])) / (games + GOAL_PRIOR),
    assists: (share * (s.assists + ASSIST_PRIOR * ASSIST_RATE[position])) / (games + ASSIST_PRIOR),
  }
}

/** İlk 11'i belli takım (Kadro Kur): herkes maçın tamamında oynar. */
export const lineupWeights = (players: Scorer[]): PlayerWeight[] => players.map((p) => weigh(p, 1))

export interface PlayerChance {
  id: string
  /** En az bir gol atma ve en az bir asist yapma ihtimali */
  goal: number
  assist: number
}

export interface MatchSimulation extends Forecast {
  iterations: number
  /** İlk golü atan taraf; `none`: golsüz */
  firstGoal: { home: number; away: number; none: number }
  /** Kadrosu bilinmeyen takımda null */
  players: { home: PlayerChance[] | null; away: PlayerChance[] | null }
}

export interface MatchInput {
  goals: Forecast['goals']
  /** Kadrosu bilinmeyen takımda null */
  home: PlayerWeight[] | null
  away: PlayerWeight[] | null
  /** Aynı maç her açılışta aynı sonucu versin diye maçın kimliği */
  seed: string
  iterations?: number
}

function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

/** Bir takımın gollerini oyunculara yazar ve kaç maçta gol ya da asist yaptıklarını sayar. */
function scorers(weights: PlayerWeight[] | null, random: () => number) {
  if (!weights?.length) return null
  const cumulative = (key: 'goals' | 'assists') => {
    let sum = 0
    return Float64Array.from(weights, (w) => (sum += w[key]))
  }
  const pick = (cdf: Float64Array) => {
    const u = random() * cdf[cdf.length - 1]!
    let i = 0
    while (i < cdf.length - 1 && u >= cdf[i]!) i++
    return i
  }
  const [goals, assists] = [cumulative('goals'), cumulative('assists')]
  const scored = new Int32Array(weights.length)
  const assisted = new Int32Array(weights.length)
  // Oyuncu bir maçta bir kez sayılır: son gol ve asist yaptığı maçın numarası tutulur.
  const lastGoal = new Int32Array(weights.length)
  const lastAssist = new Int32Array(weights.length)
  return {
    play(match: number, count: number) {
      for (let g = 0; g < count; g++) {
        if (random() < OWN_GOALS) continue
        const scorer = pick(goals)
        if (lastGoal[scorer] !== match) scored[scorer]!++
        lastGoal[scorer] = match
        if (random() >= ASSISTED) continue
        const helper = pick(assists)
        if (helper === scorer) continue
        if (lastAssist[helper] !== match) assisted[helper]!++
        lastAssist[helper] = match
      }
    },
    result: (n: number): PlayerChance[] => weights.map((w, i) => ({ id: w.id, goal: scored[i]! / n, assist: assisted[i]! / n })),
  }
}

/**
 * Maçı `iterations` kez oynatır. Skorlar tabakalı çekilir (her 1/n'lik dilimden bir maç): 10.000 maçta ihtimaller
 * gerçek dağılımdan en çok on binde birkaç sapar, listelerdeki tahminle aynı görünür ve kadro değişikliğinin
 * farkı şanstan değil kadrodan gelir.
 */
export function simulateMatch({ goals, home, away, seed, iterations: n = MATCH_ITERATIONS }: MatchInput): MatchSimulation {
  const table = scoreTable(goals.home, goals.away)
  const random = createRandom(hash(seed))
  const sides = { home: scorers(home, random), away: scorers(away, random) }
  const counts = new Float64Array(table.length)
  const first = { home: 0, away: 0, none: 0 }
  let cell = 0
  let upTo = table[0]!
  for (let match = 1; match <= n; match++) {
    const u = (match - 1 + random()) / n
    while (u > upTo && cell < table.length - 1) upTo += table[++cell]!
    counts[cell]!++
    const h = Math.floor(cell / SIZE)
    const a = cell % SIZE
    sides.home?.play(match, h)
    sides.away?.play(match, a)
    // Gollerin sırası rastgeledir.
    first[h + a === 0 ? 'none' : random() * (h + a) < h ? 'home' : 'away']++
  }
  return {
    ...describe(counts.map((c) => c / n), goals, TOP_SCORES),
    iterations: n,
    firstGoal: { home: first.home / n, away: first.away / n, none: first.none / n },
    players: { home: sides.home?.result(n) ?? null, away: sides.away?.result(n) ?? null },
  }
}
