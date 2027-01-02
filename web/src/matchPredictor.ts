import type { League } from './data'
import { CUP_IDS, type CupFixture, type CupQualifier, type CupStage, type Fixture, type PositionalStrength, type Position, type Team, type UefaTournaments } from './types'
import { expectedGoals, goalAverages, type Change, type GoalAverages } from './sim/engine'
import { forecast, playerWeights, simulateMatch, type Forecast, type MatchSimulation, type Scorer } from './sim/match'
import { LEAGUES } from './leagues'

/**
 * Maç tahminleri. Yöntem DATA_CONTRACT.md'nin 7. bölümündedir; sezon ve turnuva simülasyonları da aynı
 * beklenen gol formülünü kullanır, bu yüzden maç sayfasındaki ihtimaller onlarla çelişmez.
 */

/** Bir Elo puanı farkın her iki takımın beklenen golüne etkisi; pipeline/config.py UEFA_ELO_TO_GOALS ile aynı */
const ELO_TO_GOALS = 0.0019

type Rated = Pick<Team, 'attack_rating' | 'defense_rating'>

/** Yalnızca Elo'su bilinen takımın katsayıları; iki takım karşılaşınca geriye Elo farkı kalır. */
const byElo = (elo: number): Rated => ({
  attack_rating: Math.exp(ELO_TO_GOALS * (elo - 1500)), defense_rating: Math.exp(-ELO_TO_GOALS * (elo - 1500)) })

export interface MatchTeam {
  id: string
  name: string
  /** Bugünkü Güç İndeksi; elemede kalmış ve turnuvada olmayan takımda maç öncesi değer */
  elo: number | null
}

export interface Match {
  fixture: Fixture & Partial<Pick<CupFixture, 'stage' | 'extra_time' | 'advances'>>
  /** 'TUR-1', 'UCL', 'UCL-Q' */
  competition: string
  stage: CupStage | null
  home: MatchTeam
  away: MatchTeam
  averages: GoalAverages
  /** Gelecek maçta takımların bugünkü katsayıları */
  ratings: { home: Rated; away: Rated } | null
}

export interface SquadChanges {
  home?: Change
  away?: Change
}

/**
 * Gelecek maçta bugünkü güçlerle, oynanmış maçta o günkü Elo'larla tahmin.
 * Hükmen sonuçlanan maçın Elo kaydı yoktur, tahmini de olmaz.
 */
export function predict(match: Match, changes: SquadChanges = {}): Forecast | null {
  const goals = matchGoals(match, changes)
  return goals && forecast(goals.home, goals.away)
}

export function matchGoals({ ratings, fixture, averages }: Match, changes: SquadChanges): Forecast['goals'] | null {
  const { home_elo, away_elo } = fixture
  const teams = ratings ?? (home_elo && away_elo ? { home: byElo(home_elo), away: byElo(away_elo) } : null)
  if (!teams) return null
  const goals = expectedGoals(teams.home, teams.away, averages, changes.home, changes.away)
  return { home: goals.lambda_home, away: goals.lambda_away }
}

/**
 * Maçı 10.000 kez oynatır. `squads`: takımların oyuncuları (bilinmeyende null), `out`: oynamayanlar.
 * Çıkan oyuncu hem `changes` ile beklenen golü değiştirir hem de gol ve asist listesinden düşer.
 */
export function simulate(match: Match, squads: { home: Scorer[] | null; away: Scorer[] | null }, changes: SquadChanges = {}, out: ReadonlySet<string> = new Set()): MatchSimulation | null {
  const goals = matchGoals(match, changes)
  const weights = (players: Scorer[] | null) => players && playerWeights(players, out)
  return goals && simulateMatch({ goals, home: weights(squads.home), away: weights(squads.away), seed: match.fixture.id })
}

type CustomTeam = Pick<Team, 'id' | 'name' | 'elo' | keyof Rated>

/** Takvimde olmayan maç: aynı ligde lig maçının, farklı liglerde UEFA maçının hesabı uygulanır. */
export function customMatch(home: CustomTeam, away: CustomTeam, competition: string, averages: GoalAverages, sameLeague: boolean, date: string): Match {
  const rated = (t: CustomTeam) => (sameLeague ? t : byElo(t.elo))
  return {
    fixture: { id: `${home.id}-${away.id}`, date, home_team_id: home.id, away_team_id: away.id, status: 'SCHEDULED',
      home_goals: null, away_goals: null, home_elo: null, away_elo: null, elo_change: null },
    competition, stage: null, home, away, averages, ratings: { home: rated(home), away: rated(away) },
  }
}

function leagueMatches(league: League, averages = goalAverages(league.fixtures)): Match[] {
  const teams = new Map(league.teams.map((t) => [t.id, t]))
  return league.fixtures.map((fixture) => {
    const home = teams.get(fixture.home_team_id)!
    const away = teams.get(fixture.away_team_id)!
    return { fixture, competition: league.id, stage: null, home, away, averages, ratings: fixture.status === 'SCHEDULED' ? { home, away } : null }
  })
}

/** Haftanın maçları, tarih sırasında; oynanmamışlar 1/X/2 ihtimalleriyle */
export const roundMatches = (league: League, round: number): { match: Match; forecast: Forecast | null }[] =>
  leagueMatches({ ...league, fixtures: league.fixtures.filter((f) => f.round === round) }, goalAverages(league.fixtures))
    .sort((a, b) => a.fixture.date.localeCompare(b.fixture.date))
    .map((match) => ({ match, forecast: match.ratings && predict(match) }))

function cupMatches({ tournaments, qualifiers }: UefaTournaments): Match[] {
  const main = tournaments.flatMap((t) => {
    const teams = new Map(t.teams.map((x) => [x.id, x]))
    const middle = (t.goal_averages.home + t.goal_averages.away) / 2
    return t.fixtures.map((fixture): Match => {
      const home = teams.get(fixture.home_team_id)!
      const away = teams.get(fixture.away_team_id)!
      return {
        fixture, competition: t.id, stage: fixture.stage, home, away,
        // Final tarafsız sahadadır.
        averages: fixture.stage === 'final' ? { home: middle, away: middle } : t.goal_averages,
        ratings: fixture.status === 'SCHEDULED' ? { home, away } : null,
      }
    })
  })
  const elos = new Map(tournaments.flatMap((t) => t.teams.map((x) => [x.id, x.elo] as const)))
  const early = qualifiers.map((fixture: CupQualifier): Match => ({
    fixture, competition: fixture.competition, stage: null,
    home: { id: fixture.home_team_id, name: fixture.home_name, elo: elos.get(fixture.home_team_id) ?? fixture.home_elo },
    away: { id: fixture.away_team_id, name: fixture.away_name, elo: elos.get(fixture.away_team_id) ?? fixture.away_elo },
    averages: tournaments.find((t) => fixture.competition === `${t.id}-Q`)?.goal_averages ?? goalAverages([]),
    ratings: null,
  }))
  return [...main, ...early]
}

/** Maç kimliğinden yarışması: "ucl-q-2026-…" → { code: 'UCL', cup: true }. Tanınmayan kimlikte null. */
export function matchCompetition(id: string): { code: string; cup: boolean } | null {
  const code = /^([a-z]{3}-\d|[a-z]{3,4})(-q)?-\d{4}-./.exec(id)?.[1]?.toUpperCase() ?? ''
  const cup = CUP_IDS.some((c) => c === code)
  return cup || code in LEAGUES ? { code, cup } : null
}

export const allMatches = (source: League | UefaTournaments): Match[] => ('tournaments' in source ? cupMatches(source) : leagueMatches(source))
export const findMatch = (id: string, source: League | UefaTournaments): Match | undefined => allMatches(source).find((m) => m.fixture.id === id)

/** 0 (çok kolay) - 4 (çok zor): takımın ekranda yazan (tam sayı) kazanma yüzdesine göre, saha ve rakip birlikte */
export const difficulty = (win: number) => [65, 50, 35, 20].filter((limit) => Math.round(win * 100) < limit).length

export type Result = 'G' | 'B' | 'M'

export interface TeamMatch {
  match: Match
  id: string
  date: string
  atHome: boolean
  opponent: MatchTeam
  /** Oynanmamış maçta null */
  result: Result | null
  /** Maçın takımın Güç İndeksi'ne getirdiği değişim */
  change: number | null
  /** Yalnızca gelecek maçta */
  forecast: Forecast | null
  difficulty: number | null
}

/** Takımın bu sezonki lig ve UEFA maçları: oynananlar en yeniden, gelecekler en yakından başlar. */
export function teamMatches(teamId: string, league: League | null, cups: UefaTournaments): { played: TeamMatch[]; upcoming: TeamMatch[] } {
  const all = [...(league ? leagueMatches(league) : []), ...cupMatches(cups)]
    .filter((m) => m.home.id === teamId || m.away.id === teamId)
    .sort((a, b) => a.fixture.date.localeCompare(b.fixture.date))
    .map((match): TeamMatch => {
      const { fixture: f, home, away } = match
      const atHome = home.id === teamId
      const done = f.status === 'FINISHED'
      const gap = done ? (f.home_goals! - f.away_goals!) * (atHome ? 1 : -1) : 0
      const next = done ? null : predict(match)
      return {
        match, id: f.id, date: f.date, atHome, opponent: atHome ? away : home,
        result: done ? (gap > 0 ? 'G' : gap < 0 ? 'M' : 'B') : null,
        change: f.elo_change === null ? null : f.elo_change * (atHome ? 1 : -1),
        forecast: next, difficulty: next && difficulty(atHome ? next.home : next.away),
      }
    })
  return { played: all.filter((m) => m.result).reverse(), upcoming: all.filter((m) => !m.result) }
}

export const AREAS = ['left', 'right', 'centre', 'midfield', 'goal'] as const
export interface Insight {
  /** Üstün olan taraf */
  side: 'home' | 'away'
  /** Alan, üstün tarafın kendi yönüyle: 'left' onun sol kanadıdır */
  area: (typeof AREAS)[number]
  clear: boolean
  own: number
  other: number
}

const EDGE = 6
const CLEAR_EDGE = 14
const DUELS: { area: Insight['area']; own: Position[]; other: Position[] }[] = [
  { area: 'left', own: ['LW', 'LB'], other: ['RW', 'RB'] },
  { area: 'right', own: ['RW', 'RB'], other: ['LW', 'LB'] },
  { area: 'centre', own: ['ST'], other: ['CB'] },
  { area: 'midfield', own: ['DM', 'CM', 'AM'], other: ['DM', 'CM', 'AM'] },
  { area: 'goal', own: ['GK'], other: ['GK'] },
]

const mean = ({ positions }: PositionalStrength, list: Position[]) => {
  // Takımın kullanmadığı mevki sayılmaz.
  const used = list.flatMap((p) => (positions[p].slots > 0 && positions[p].score !== null ? [positions[p].score!] : []))
  return used.length ? Math.round(used.reduce((s, x) => s + x, 0) / used.length) : null
}

export const MATCHUPS = ['homeAttack', 'awayAttack', 'midfield', 'homeLeft', 'homeRight'] as const
export interface Matchup {
  key: (typeof MATCHUPS)[number]
  home: number | null
  away: number | null
  winner: 'home' | 'away' | null
  clear: boolean
}

/** Sahada karşılaşan hatlar: hücum savunmaya, orta saha orta sahaya, kanat rakibin karşı kanadına karşı */
export function matchups(home: PositionalStrength, away: PositionalStrength): Matchup[] {
  const line = (s: PositionalStrength, key: 'DEF' | 'MID' | 'ATT') => (s.lines[key] === null ? null : Math.round(s.lines[key]))
  const [left, right]: Position[][] = [['LW', 'LB'], ['RW', 'RB']]
  const pairs: [Matchup['key'], number | null, number | null][] = [
    ['homeAttack', line(home, 'ATT'), line(away, 'DEF')],
    ['awayAttack', line(home, 'DEF'), line(away, 'ATT')],
    ['midfield', line(home, 'MID'), line(away, 'MID')],
    ['homeLeft', mean(home, left!), mean(away, right!)],
    ['homeRight', mean(home, right!), mean(away, left!)],
  ]
  return pairs.map(([key, a, b]) => {
    const gap = a === null || b === null ? 0 : a - b
    return { key, home: a, away: b, winner: gap >= EDGE ? 'home' : gap <= -EDGE ? 'away' : null, clear: Math.abs(gap) >= CLEAR_EDGE }
  })
}

/** Sahada karşı karşıya gelen bölgelerden farkın en büyük olduğu en çok üçü; belirgin fark yoksa boş. */
export function insights(home: PositionalStrength, away: PositionalStrength): Insight[] {
  return ([['home', home, away], ['away', away, home]] as const)
    .flatMap(([side, a, b]) => DUELS.flatMap(({ area, own, other }): Insight[] => {
      const [x, y] = [mean(a, own), mean(b, other)]
      return x === null || y === null || x - y < EDGE ? [] : [{ side, area, clear: x - y >= CLEAR_EDGE, own: x, other: y }]
    }))
    .sort((a, b) => b.own - b.other - (a.own - a.other))
    .slice(0, 3)
}
