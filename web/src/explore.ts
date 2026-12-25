import type { Index } from './data'
import { euroShort, searchKey } from './format'
import { msg } from './i18n'
import type { Explore, IndexEntry } from './types'

/** Daha az oynayanın 90 dakikalık ortalaması yanıltıcıdır; bu sıralamada sona kalır. */
export const MIN_MINUTES = 270

export type PlayerRow = IndexEntry & Explore['players'][number] & { team: string }
export type TeamRow = IndexEntry & Explore['teams'][number] & {
  /** Kadrodaki oyuncu sayısı, uyruğa göre */
  nations: Map<string, number>
}

export interface Range<K extends string = string> {
  key: K
  from: number
  to: number
}
const range = <K extends string>(key: K, from: number, to = Infinity): Range<K> => ({ key, from, to })

// Aralıkların adları msg.explore'da
export const AGES = [range('u21', 0, 22), range('u23', 0, 24), range('24-29', 24, 30), range('30', 30)]
export const TEAM_AGES = [range('24', 0, 24), range('24-26', 24, 26), range('26', 26)]
export const VALUES = [range('1', 0, 1e6), range('1-5', 1e6, 5e6), range('5-20', 5e6, 20e6), range('20-50', 20e6, 50e6), range('50', 50e6)]
export const TEAM_VALUES = [range('50', 0, 50e6), range('50-150', 50e6, 150e6), range('150-400', 150e6, 400e6), range('400', 400e6)]

export const valueLabel = ({ from, to }: Range) =>
  from === 0 ? msg.explore.below(euroShort(to)) : to === Infinity ? msg.explore.above(euroShort(from)) : `${euroShort(from)} – ${euroShort(to)}`

export const FILTER_KEYS = ['q', 'pos', 'age', 'value', 'nat', 'sort'] as const
/** Boş yazı: filtre yok */
export type Filters = Record<(typeof FILTER_KEYS)[number], string>

export const readFilters = (query: URLSearchParams) =>
  Object.fromEntries(FILTER_KEYS.map((k) => [k, query.get(k) ?? ''])) as Filters

const within = (ranges: Range[], key: string, value: number | null) => {
  const r = ranges.find((x) => x.key === key)
  return !r || (value !== null && value >= r.from && value < r.to)
}

export const PLAYER_SORTS = {
  value: { of: (p: PlayerRow) => p.market_value_eur },
  power: { of: (p: PlayerRow) => p.elo },
  impact: { of: (p: PlayerRow) => p.impact_elo },
  ga: { of: (p: PlayerRow) => (p.minutes >= MIN_MINUTES ? p.ga_per_90 : null) },
}
export type PlayerSort = keyof typeof PLAYER_SORTS

export const TEAM_SORTS = {
  power: { of: (t: TeamRow) => t.elo as number | null },
  value: { of: (t: TeamRow) => t.market_value_eur as number | null },
}
export type TeamSort = keyof typeof TEAM_SORTS | 'position'

export const sortLabel = (key: PlayerSort | keyof typeof TEAM_SORTS, view: 'players' | 'teams') => ({
  value: view === 'teams' ? msg.metric.squadValue : msg.explore.marketValue, power: msg.metric.power, impact: msg.metric.impact, ga: msg.metric.ga90,
})[key]

export const playerSort = (f: Filters): PlayerSort => (Object.keys(PLAYER_SORTS) as PlayerSort[]).find((k) => k === f.sort) ?? 'value'
/** Mevki seçilince takımlar, başka sıralama istenmedikçe o mevkinin skoruna göre sıralanır. */
export const teamSort = (f: Filters): TeamSort =>
  (Object.keys(TEAM_SORTS) as TeamSort[]).find((k) => k === f.sort) ?? (f.pos ? 'position' : 'power')

export function joinRows(index: Index, explore: Explore): { players: PlayerRow[]; teams: TeamRow[] } {
  const players = explore.players.flatMap((x): PlayerRow[] => {
    const entry = index.byId.get(x.id)
    return entry ? [{ ...entry, ...x, team: entry.team! }] : []
  })
  const nations = new Map<string, Map<string, number>>()
  for (const { team, nationality } of players) {
    if (!nationality) continue
    if (!nations.has(team)) nations.set(team, new Map())
    const count = nations.get(team)!
    count.set(nationality, (count.get(nationality) ?? 0) + 1)
  }
  const teams = explore.teams.flatMap((x): TeamRow[] => {
    const entry = index.byId.get(x.id)
    return entry ? [{ ...entry, ...x, nations: nations.get(x.id) ?? new Map() }] : []
  })
  return { players, teams }
}

/** Büyükten küçüğe; değeri olmayan sona. */
const ranked = <T,>(rows: T[], of: (row: T) => number | null) =>
  rows.sort((a, b) => (of(b) ?? -Infinity) - (of(a) ?? -Infinity) || 0)

export function filterPlayers(rows: PlayerRow[], league: string, f: Filters, teamName: (id: string) => string): PlayerRow[] {
  const q = searchKey(f.q.trim())
  const { of } = PLAYER_SORTS[playerSort(f)]
  return ranked(rows.filter((p) => (!league || p.league === league)
    && (!f.pos || p.position === f.pos || p.secondary_positions.some((s) => s === f.pos))
    && within(AGES, f.age, p.age) && within(VALUES, f.value, p.market_value_eur)
    && (!f.nat || p.nationality === f.nat)
    && (!q || searchKey(`${p.name} ${teamName(p.team)}`).includes(q))), of)
}

export function filterTeams(rows: TeamRow[], league: string, f: Filters): TeamRow[] {
  const q = searchKey(f.q.trim())
  const position = f.pos as keyof TeamRow['positions']
  const sort = teamSort(f)
  const of = sort === 'position' ? (t: TeamRow) => t.positions[position] ?? null : TEAM_SORTS[sort].of
  return ranked(rows.filter((t) => (!league || t.league === league)
    && (!f.pos || (t.positions[position] ?? null) !== null)
    && within(TEAM_AGES, f.age, t.avg_age) && within(TEAM_VALUES, f.value, t.market_value_eur)
    && (!f.nat || t.nations.has(f.nat)) && (!q || searchKey(t.name).includes(q))), of)
}
