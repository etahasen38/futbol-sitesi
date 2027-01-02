import type { Index, League } from './data'
import { LEAGUES, LINE_POSITIONS } from './leagues'
import { customMatch, matchGoals, type Match } from './matchPredictor'
import type { GoalAverages, SimTeam } from './sim/engine'
import { lineupWeights, playerWeights, simulateMatch, type MatchSimulation } from './sim/match'
import { score, SECONDARY_WEIGHT } from './sim/strength'
import { LINES, POSITIONS, type Player, type Position, type PositionalStrength, type Team } from './types'

/** Kadro Kur: kullanıcının dizdiği 11 oyuncudan takım gücü, maç ve lig simülasyonu girdileri. */

export interface Slot {
  position: Position
  /** Sahadaki yer, yüzde olarak; PITCH_SPOTS ile aynı düzen (hücum yukarı) */
  x: number
  y: number
}

const slot = (position: Position, x: number, y: number): Slot => ({ position, x, y })
const GK = slot('GK', 50, 92)
const BACK_FOUR = [GK, slot('LB', 13, 71), slot('CB', 37, 77), slot('CB', 63, 77), slot('RB', 87, 71)]
const BACK_THREE = [GK, slot('CB', 25, 73), slot('CB', 50, 76), slot('CB', 75, 73)]
const TWO_STRIKERS = [slot('ST', 35, 15), slot('ST', 65, 15)]

export const FORMATIONS = {
  '4-3-3': [...BACK_FOUR, slot('DM', 50, 61), slot('CM', 28, 49), slot('CM', 72, 49), slot('LW', 15, 25), slot('ST', 50, 14), slot('RW', 85, 25)],
  '4-2-3-1': [...BACK_FOUR, slot('DM', 35, 58), slot('CM', 65, 58), slot('LW', 15, 31), slot('AM', 50, 37), slot('RW', 85, 31), slot('ST', 50, 13)],
  '4-4-2': [...BACK_FOUR, slot('LW', 13, 42), slot('DM', 37, 50), slot('CM', 63, 50), slot('RW', 87, 42), ...TWO_STRIKERS],
  '4-3-1-2': [...BACK_FOUR, slot('DM', 50, 60), slot('CM', 24, 50), slot('CM', 76, 50), slot('AM', 50, 36), ...TWO_STRIKERS],
  '3-5-2': [...BACK_THREE, slot('LB', 12, 52), slot('DM', 50, 59), slot('CM', 33, 44), slot('CM', 67, 44), slot('RB', 88, 52), ...TWO_STRIKERS],
  '3-4-3': [...BACK_THREE, slot('LB', 12, 53), slot('DM', 37, 54), slot('CM', 63, 54), slot('RB', 88, 53), slot('LW', 16, 25), slot('ST', 50, 14), slot('RW', 84, 25)],
  '5-3-2': [...BACK_THREE, slot('LB', 11, 62), slot('RB', 89, 62), slot('DM', 50, 58), slot('CM', 28, 44), slot('CM', 72, 44), ...TWO_STRIKERS],
} satisfies Record<string, Slot[]>
export type Formation = keyof typeof FORMATIONS
export const FORMATION_NAMES = Object.keys(FORMATIONS) as Formation[]

export const SIZE = 11
export const NAME_LIMIT = 24
/** Kurulan takımın simülasyonlardaki kimliği; gerçek takım kimliklerinde alt çizgi yoktur. */
export const BUILT_ID = '_built'

/** Adreste duran her şey; bağlantı paylaşılınca aynı kadro açılır. */
export interface Lineup {
  formation: Formation
  /** Boşsa varsayılan ad gösterilir */
  name: string
  /** FORMATIONS[formation] sırasıyla oyuncu kimliği; boş yerde null */
  players: (string | null)[]
}

export const EMPTY: Lineup = { formation: '4-3-3', name: '', players: Array<null>(SIZE).fill(null) }

/** Kaleye yalnızca kaleci, sahaya kaleci dışındakiler konur. */
export const fits = (player: Position | null, place: Position) => player !== null && (player === 'GK') === (place === 'GK')

export function readLineup(query: URLSearchParams, index: Index): Lineup {
  const formation = FORMATION_NAMES.find((f) => f === query.get('f')) ?? EMPTY.formation
  const ids = (query.get('xi') ?? '').split(',')
  const seen = new Set<string>()
  return {
    formation,
    name: (query.get('name') ?? '').trim().slice(0, NAME_LIMIT),
    players: FORMATIONS[formation].map(({ position }, i) => {
      const entry = index.byId.get(ids[i] ?? '')
      if (entry?.type !== 'player' || !fits(entry.position, position) || seen.has(entry.id)) return null
      seen.add(entry.id)
      return entry.id
    }),
  }
}

/** Oyuncuyu yere koyar. Zaten 11'deyse iki yer değişir; `id` null ise yer boşalır. */
export function place(lineup: Lineup, at: number, id: string | null): Lineup {
  const players = [...lineup.players]
  const from = id ? players.indexOf(id) : -1
  if (from >= 0) players[from] = players[at]!
  players[at] = id
  return { ...lineup, players }
}

const lineOf = (p: Position) => LINES.find((l) => LINE_POSITIONS[l].includes(p))!

/** Dizilişi değiştirir ve kimseyi dışarıda bırakmaz: önce aynı mevki, sonra aynı hat, en son boş kalan yerler dolar. */
export function changeFormation(lineup: Lineup, formation: Formation): Lineup {
  const from = FORMATIONS[lineup.formation]
  const to = FORMATIONS[formation]
  const players = Array<string | null>(SIZE).fill(null)
  const waiting = lineup.players.flatMap((id, i) => (id ? [{ id, position: from[i]!.position as Position }] : []))
  const rules: ((a: Position, b: Position) => boolean)[] = [(a, b) => a === b, (a, b) => lineOf(a) === lineOf(b), (a, b) => fits(a, b)]
  for (const match of rules) {
    to.forEach(({ position }, i) => {
      if (players[i]) return
      const k = waiting.findIndex((w) => match(w.position, position))
      if (k >= 0) players[i] = waiting.splice(k, 1)[0]!.id
    })
  }
  return { ...lineup, formation, players }
}

export type Fit = 'natural' | 'secondary' | 'line' | 'foreign'
/**
 * Oyuncunun o yerdeki seviyesi, kendi takımının yedek seviyesi ile kendi seviyesi arasındadır. Yan mevki payı
 * sim/strength.ts ile aynıdır; hiç oynamadığı mevkilerdeki paylar ölçüm değil, varsayımdır.
 */
const FIT_WEIGHT: Record<Fit, number> = { natural: 1, secondary: SECONDARY_WEIGHT, line: 0.7, foreign: 0.5 }

export function fitOf(player: Pick<Player, 'primary_position' | 'secondary_positions'>, position: Position): Fit {
  if (player.primary_position === position) return 'natural'
  if (player.secondary_positions.includes(position)) return 'secondary'
  return lineOf(player.primary_position) === lineOf(position) ? 'line' : 'foreign'
}

export interface Picked {
  player: Player
  position: Position
  fit: Fit
  /** Oyuncunun bu yerdeki seviyesi */
  elo: number
}

function levelAt(player: Player, position: Position, floor: number): number {
  const base = Math.min(floor, player.effective_elo)
  return base + FIT_WEIGHT[fitOf(player, position)] * (player.effective_elo - base)
}

/** Dizilen oyuncular, ligleri inmiş olmalı. */
export function pickedPlayers(lineup: Lineup, index: Index, leagues: ReadonlyMap<string, League>): (Picked | null)[] {
  return FORMATIONS[lineup.formation].map(({ position }, i) => {
    const league = leagues.get(index.byId.get(lineup.players[i] ?? '')?.league ?? '')
    const player = league?.players.find((p) => p.id === lineup.players[i])
    if (!league || !player) return null
    const floor = league.teams.find((t) => t.id === player.team_id)?.depth_chart.emergency_elo ?? player.effective_elo
    return { player, position, fit: fitOf(player, position), elo: levelAt(player, position, floor) }
  })
}

/**
 * Takımın Güç İndeksi, ilk 11'inin ortalama seviyesinden. On ligin 180 takımında ölçüldü (2 Ocak 2027): R² 0,963,
 * tipik sapma 35 puan. Sapma, oyuncuların toplamından görünmeyen şeylerdir (uyum, teknik ekip, yedekler);
 * kurulan takımda bilinmediği için katılmaz.
 */
export const TEAM_ELO = { at: 1700, base: 1682, slope: 1.123 }
export const teamElo = (average: number) => TEAM_ELO.base + TEAM_ELO.slope * (average - TEAM_ELO.at)

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

/** Yalnızca ilk 11'den mevki ve hat skorları (yedek yok). Kullanılmayan mevkiyi, orayı yan mevki olarak oynayan doldurur. */
function strengthOf(at: Record<Position, { slots: number; elos: number[] }>): PositionalStrength {
  const positions = {} as PositionalStrength['positions']
  for (const p of POSITIONS) {
    const value = at[p].elos.length ? score(mean(at[p].elos)) : null
    positions[p] = { score: value, starters: value, depth: null, slots: at[p].slots }
  }
  const lines = {} as PositionalStrength['lines']
  for (const line of LINES) {
    const elos = LINE_POSITIONS[line].filter((p) => at[p].slots > 0).flatMap((p) => at[p].elos)
    lines[line] = elos.length ? score(mean(elos)) : null
  }
  return { lines, positions }
}

export interface Built {
  elo: number
  strength: PositionalStrength
  value: number
  /** Kimsenin yaşı bilinmiyorsa null */
  age: number | null
  unknownAges: number
  count: number
  complete: boolean
}

/** Dizilen oyuncularla takımın özeti; 11 dolmadan da hesaplanır. Kimse yoksa null. */
export function summarizeLineup(picked: (Picked | null)[]): Built | null {
  const chosen = picked.filter((p) => p !== null)
  if (chosen.length === 0) return null
  const at = Object.fromEntries(POSITIONS.map((position) => {
    const here = chosen.filter((p) => p.position === position).map((p) => p.elo)
    if (here.length) return [position, { slots: here.length, elos: here }]
    const spare = chosen.filter((p) => p.player.primary_position === position || p.player.secondary_positions.includes(position))
      .map((p) => (p.player.primary_position === position ? p.player.effective_elo : p.elo))
    return [position, { slots: 0, elos: spare.length ? [Math.max(...spare)] : [] }]
  })) as Record<Position, { slots: number; elos: number[] }>
  const ages = chosen.flatMap((p) => p.player.age ?? [])
  return {
    elo: teamElo(mean(chosen.map((p) => p.elo))), strength: strengthOf(at),
    value: chosen.reduce((s, p) => s + p.player.market_value_eur, 0),
    age: ages.length ? mean(ages) : null, unknownAges: chosen.length - ages.length,
    count: chosen.length, complete: chosen.length === SIZE,
  }
}

/** Gerçek takımın yalnızca ilk 11'inin skorları; yedeği olmayan kurma takımla aynı ölçüde karşılaştırılır. */
export function starterStrength({ depth_chart: chart }: Pick<Team, 'depth_chart'>): PositionalStrength {
  return strengthOf(Object.fromEntries(POSITIONS.map((p) => {
    const { slots, starters } = chart.positions[p]
    return [p, { slots, elos: starters.map((s) => s.elo) }]
  })) as Record<Position, { slots: number; elos: number[] }>)
}

export interface BuiltMatch {
  match: Match
  sim: MatchSimulation
  /** İki takımın ilk 11 skorları */
  strength: { home: PositionalStrength; away: PositionalStrength }
}

/** Kurulan takımın gerçek bir takımla maçı; farklı liglerin takımları gibi, UEFA maçının hesabıyla. */
export function playMatch({ name, built, picked, opponent, opponentPlayers, atHome, averages, date }: {
  name: string; built: Built; picked: Picked[]; opponent: Team; opponentPlayers: Player[]; atHome: boolean; averages: GoalAverages; date: string
}): BuiltMatch {
  // Farklı liglerin maçında yalnızca Elo kullanılır; lig içi katsayılar boş bırakılır.
  const own = { id: BUILT_ID, name, elo: built.elo, attack_rating: 1, defense_rating: 1 }
  const match = atHome ? customMatch(own, opponent, 'UCL', averages, false, date) : customMatch(opponent, own, 'UCL', averages, false, date)
  const ownWeights = lineupWeights(picked.map(({ player, position }) => ({ id: player.id, primary_position: position, season_stats: player.season_stats })))
  const otherWeights = playerWeights(opponentPlayers)
  const sides = <T,>(mine: T, other: T) => (atHome ? { home: mine, away: other } : { home: other, away: mine })
  const sim = simulateMatch({
    goals: matchGoals(match, {})!, ...sides(ownWeights, otherWeights), seed: `${match.fixture.id}-${picked.map((p) => p.player.id).join()}`,
  })
  return { match, sim, strength: sides(built.strength, starterStrength(opponent)) }
}

/**
 * Lig içi hücum ve savunma katsayıları, lig ortalamasından Elo farkıyla (log ölçeğinde, puan başına). Aynı 180 takımda
 * ölçüldü: R² 0,81. Savunmanınki küçüktür, çünkü yayımlanan savunma katsayıları ortalamaya daha yakındır.
 */
export const LEAGUE_RATING = { attack: 0.0019, defense: -0.00156 }

/** Ligde `replaced` takımının yerine kurulan takım: fikstürü onunki, gücü kurulanınki. */
export function replaceTeam(teams: Team[], replaced: string, built: Built): SimTeam {
  const gap = built.elo - mean(teams.map((t) => t.elo))
  const { elo_history: _, ...team } = teams.find((t) => t.id === replaced)!
  return {
    ...team, elo: built.elo, depth_chart: undefined,
    attack_rating: Math.exp(LEAGUE_RATING.attack * gap), defense_rating: Math.exp(LEAGUE_RATING.defense * gap),
  }
}

const SUFFIX = /\s+(Jr\.?|Junior|Júnior|Filho|Neto)$/i
/** Sahada yazan kısa ad: "Virgil van Dijk" → "van Dijk", "Vinícius Júnior" → "Vinícius" */
export function shortName(name: string): string {
  const base = name.replace(SUFFIX, '')
  return base === name ? name.split(' ').slice(1).join(' ') || name : base
}

export const knownLeague = (code: string | null) => (code && code in LEAGUES ? code : null)
