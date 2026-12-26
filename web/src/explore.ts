import type { Index } from './data'
import { decimal, euroMillions, euroShort, integer, power, ratio, searchKey, signed } from './format'
import { msg } from './i18n'
import { leagueName } from './leagues'
import { countryName } from './countries'
import { CUP_IDS, POSITIONS, type CupId, type Explore, type IndexEntry, type Position, type UefaTournaments } from './types'

/** Daha az oynayanın 90 dakikalık ortalaması ve Güç İndeksi değişimi yanıltıcıdır; bu sıralamalarda sona kalır. */
export const MIN_MINUTES = 270
/** Bir haftada bundan büyük değişim maçlardan değil, oynamadan kulüp değiştirmekten gelir; form sayılmaz. */
export const MAX_FORM = 100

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

/** Takımlarda en az ve en çok Güç İndeksi seçenekleri */
export const POWERS = [1300, 1400, 1500, 1600, 1700, 1800, 1900]
/** UEFA durumu: herhangi bir kupa, tek kupa ya da hiçbiri */
export const CUP_FILTERS = ['any', ...CUP_IDS, 'none'] as const

export const FILTER_KEYS = ['q', 'pos', 'age', 'value', 'nat', 'cup', 'pmin', 'pmax', 'sort', 'dir'] as const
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
  form: { of: (p: PlayerRow) => (p.minutes >= MIN_MINUTES && Math.abs(p.elo_delta_7d ?? 0) <= MAX_FORM ? p.elo_delta_7d : null) },
  total: { of: (p: PlayerRow) => goalsAssists(p) },
  ga: { of: (p: PlayerRow) => (p.minutes >= MIN_MINUTES ? p.ga_per_90 : null) },
  age: { of: (p: PlayerRow) => p.age },
}
export type PlayerSort = keyof typeof PLAYER_SORTS

/** Bu sezonun gol ve asist toplamı. Dosyada iki ondalıklı ortalama vardır; toplam ondan kayıpsız geri bulunur (test denetler). */
export function goalsAssists(p: Pick<PlayerRow, 'ga_per_90' | 'minutes'>): number {
  return Math.round(((p.ga_per_90 ?? 0) * p.minutes) / 90)
}

/** Sıralama ölçütünün ekranda ve kartta yazılan değeri */
export function metricText(p: PlayerRow, key: PlayerSort): string {
  const value = PLAYER_SORTS[key].of(p)
  if (value === null) return '—'
  switch (key) {
    case 'value': return euroMillions(value)
    case 'power': return power(value)
    case 'impact': return decimal(value)
    case 'form': return signed(value) ?? decimal(0)
    case 'total': return integer(value)
    case 'ga': return ratio(value)
    case 'age': return String(value)
  }
}

const LINE_KEYS = { att: 'ATT', mid: 'MID', def: 'DEF', gk: 'GK' } as const
export const TEAM_SORTS = {
  power: { of: (t: TeamRow) => t.elo as number | null },
  value: { of: (t: TeamRow) => t.market_value_eur as number | null },
  att: { of: (t: TeamRow) => t.lines.ATT as number | null },
  mid: { of: (t: TeamRow) => t.lines.MID as number | null },
  def: { of: (t: TeamRow) => t.lines.DEF as number | null },
  gk: { of: (t: TeamRow) => t.lines.GK as number | null },
  form: { of: (t: TeamRow) => t.elo_delta_7d },
  age: { of: (t: TeamRow) => t.avg_age },
}
export type TeamSort = keyof typeof TEAM_SORTS | 'position'

const teamMetric = (sort: TeamSort, position: string): ((t: TeamRow) => number | null) =>
  sort === 'position' ? (t) => t.positions[position as Position] ?? null : TEAM_SORTS[sort].of

/** Takım ölçütünün ekranda ve kartta yazılan değeri. Skorlar sitenin her yerindeki gibi tam sayıdır. */
export function teamMetricText(t: TeamRow, sort: TeamSort, position: string): string {
  const value = teamMetric(sort, position)(t)
  if (value === null) return '—'
  switch (sort) {
    case 'power': return power(value)
    case 'value': return euroMillions(value)
    case 'form': return signed(value) ?? decimal(0)
    case 'age': return decimal(value)
    default: return integer(value)
  }
}

export const sortLabel = (key: PlayerSort) => ({
  value: msg.explore.marketValue, power: msg.metric.power, impact: msg.metric.impact,
  form: msg.explore.form, total: msg.explore.total, ga: msg.metric.ga90, age: msg.common.age,
})[key]

export function teamSortLabel(key: TeamSort, position: string): string {
  switch (key) {
    case 'power': return msg.metric.power
    case 'value': return msg.metric.squadValue
    case 'form': return msg.explore.form
    case 'age': return msg.explore.averageAge
    case 'position': return msg.explore.positionScore(position)
    default: return msg.strength.lineScore(msg.lines[LINE_KEYS[key]])
  }
}

export const playerSort = (f: Filters): PlayerSort => (Object.keys(PLAYER_SORTS) as PlayerSort[]).find((k) => k === f.sort) ?? 'value'
/** Yaşta gençler, öteki ölçütlerde büyük değerler başta */
export const defaultDescending = (sort: PlayerSort | TeamSort) => sort !== 'age'
export const descending = (f: Filters) => (f.dir === 'asc' || f.dir === 'desc' ? f.dir === 'desc' : f.sort !== 'age')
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

/** Değeri olmayan iki yönde de sonda; eşitlikte daha değerli olan önde. */
const ranked = <T extends { market_value_eur: number }>(rows: T[], of: (row: T) => number | null, down: boolean) =>
  rows.sort((a, b) => {
    const [x, y] = [of(a), of(b)]
    if (x === null || y === null) return Number(x === null) - Number(y === null) || b.market_value_eur - a.market_value_eur
    return (down ? y - x : x - y) || b.market_value_eur - a.market_value_eur
  })

/** Bu sezon lig aşamasında oynadığı UEFA kupası */
export const teamCups = (tournaments: UefaTournaments['tournaments']): Map<string, CupId> =>
  new Map(tournaments.flatMap((t) => t.standings.map((s) => [s.team_id, t.id] as const)))

export function filterPlayers(rows: PlayerRow[], league: string, f: Filters, teamName: (id: string) => string): PlayerRow[] {
  const q = searchKey(f.q.trim())
  const { of } = PLAYER_SORTS[playerSort(f)]
  return ranked(rows.filter((p) => (!league || p.league === league)
    && (!f.pos || p.position === f.pos || p.secondary_positions.some((s) => s === f.pos))
    && within(AGES, f.age, p.age) && within(VALUES, f.value, p.market_value_eur)
    && (!f.nat || p.nationality === f.nat)
    && (!q || searchKey(`${p.name} ${teamName(p.team)}`).includes(q))), of, descending(f))
}

export const TOP = 10
/** Karta giren ilk oyuncular. Ölçütte verisi olmayan, "yükselenler"de yükselmemiş, "en çok gol"de golü olmayan oyuncu karta girmez. */
export function topPlayers(sorted: PlayerRow[], f: Filters): PlayerRow[] {
  const sort = playerSort(f)
  const down = descending(f)
  const { of } = PLAYER_SORTS[sort]
  return sorted.filter((p) => {
    const value = of(p)
    if (value === null) return false
    if (sort === 'form') return signed(value) !== null && value > 0 === down
    return !down || value > 0 || (sort !== 'total' && sort !== 'ga')
  }).slice(0, TOP)
}

const join = (parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ')
const quoted = (f: Filters) => f.q.trim() && `“${f.q.trim()}”`

/** Kartın başlığı ve alt satırı, etkin filtrelerden: "Süper Lig · En Yüksek Etki Puanı" */
export function topTitle(league: string, f: Filters): { title: string; note: string } {
  const sort = playerSort(f)
  const position = POSITIONS.find((p) => p === f.pos)
  const age = AGES.find((a) => a.key === f.age)
  const value = VALUES.find((v) => v.key === f.value)
  return {
    title: join([
      league && leagueName(league), f.nat && countryName(f.nat), age && msg.top.ages[age.key],
      msg.top.titles[sort][descending(f) ? 'desc' : 'asc'](position ? msg.top.positions[position] : ''),
    ]),
    note: join([
      !league && msg.top.allLeagues, value && `${msg.explore.marketValue}: ${valueLabel(value)}`, quoted(f),
      sort === 'form' && msg.common.sevenDaysHint, (sort === 'total' || sort === 'ga') && msg.top.season,
      (sort === 'form' || sort === 'ga') && msg.top.minimum(MIN_MINUTES),
    ]),
  }
}

export function filterTeams(rows: TeamRow[], league: string, f: Filters, cups: ReadonlyMap<string, CupId> = new Map()): TeamRow[] {
  const q = searchKey(f.q.trim())
  const [low, high] = [Number(f.pmin) || 0, Number(f.pmax) || Infinity]
  const inCup = (id: string) => f.cup === 'any' ? cups.has(id) : f.cup === 'none' ? !cups.has(id) : cups.get(id) === f.cup
  return ranked(rows.filter((t) => (!league || t.league === league)
    && (!f.pos || (t.positions[f.pos as Position] ?? null) !== null)
    && within(TEAM_AGES, f.age, t.avg_age) && within(TEAM_VALUES, f.value, t.market_value_eur)
    && Math.round(t.elo) >= low && Math.round(t.elo) <= high
    && (!f.cup || inCup(t.id))
    && (!f.nat || t.nations.has(f.nat)) && (!q || searchKey(t.name).includes(q))), teamMetric(teamSort(f), f.pos), descending(f))
}

/** Karta giren ilk takımlar; form kartına yalnızca o yönde değişenler girer. */
export function topTeams(sorted: TeamRow[], f: Filters): TeamRow[] {
  const sort = teamSort(f)
  const of = teamMetric(sort, f.pos)
  return sorted.filter((t) => {
    const value = of(t)
    return value !== null && (sort !== 'form' || (signed(value) !== null && value > 0 === descending(f)))
  }).slice(0, TOP)
}

/** "Avrupa · En Güçlü Hücum Hatları" */
export function topTeamTitle(league: string, f: Filters): { title: string; note: string } {
  const sort = teamSort(f)
  const position = POSITIONS.find((p) => p === f.pos)
  const cup = CUP_FILTERS.find((c) => c === f.cup)
  const age = TEAM_AGES.find((a) => a.key === f.age)
  const value = TEAM_VALUES.find((v) => v.key === f.value)
  const direction = descending(f) ? 'desc' : 'asc'
  return {
    title: join([
      league && leagueName(league), cup && cup !== 'none' && msg.explore.cups[cup], !league && (!cup || cup === 'none') && msg.top.europe,
      sort === 'position' ? msg.top.teamPosition[direction](msg.positions[position!]) : msg.top.teams[sort][direction],
    ]),
    note: join([
      !league && msg.top.allLeagues, cup === 'none' && msg.explore.cups.none, sort !== 'position' && position && `${msg.common.position}: ${msg.positions[position]}`,
      (f.pmin || f.pmax) && `${msg.metric.power}: ${msg.top.between(f.pmin, f.pmax)}`,
      value && `${msg.metric.squadValue}: ${valueLabel(value)}`, age && `${msg.explore.squadAge}: ${msg.explore.teamAges[age.key]}`,
      f.nat && msg.explore.nationPlayers(countryName(f.nat)), quoted(f), sort === 'form' && msg.common.sevenDaysHint,
    ]),
  }
}
