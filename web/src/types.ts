// docs/DATA_CONTRACT.md ile birebir aynı olmalı.

export const POSITIONS = ['GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST'] as const
export type Position = (typeof POSITIONS)[number]

export interface LeagueInfo {
  id: string
  name: string
  country: string
  file: string
  team_count: number
  player_count: number
  avg_elo: number
  total_market_value_eur: number
}

export interface Meta {
  schema_version: string
  last_updated: string
  season: number
  first_season: number
  leagues: LeagueInfo[]
  uefa_competitions: { id: string; name: string; k_factor: number }[]
  total_teams: number
  total_players: number
  total_matches: number
}

export interface IndexEntry {
  id: string
  name: string
  type: 'team' | 'player'
  /** Oyuncunun takımının kimliği; takımlarda null */
  team: string | null
  league: string
  position: Position | null
  elo: number
  market_value_eur: number
}

export interface Standing {
  position: number
  team_id: string
  played: number
  won: number
  drawn: number
  lost: number
  goals_for: number
  goals_against: number
  goal_difference: number
  points: number
  expected_points: number
  title_prob: number
  top4_prob: number
  relegation_prob: number
}

interface TeamStats {
  id: string
  name: string
  elo: number
  elo_delta_7d: number | null
  attack_rating: number
  defense_rating: number
  total_market_value_eur: number
  avg_age: number | null
  squad_size: number
}

/** 0-100; 50 = on ligin ortalama ilk 11 oyuncusu. null yalnızca oyuncusu olmayan milli takım mevkilerinde */
export type Score = number | null
export const LINES = ['GK', 'DEF', 'MID', 'ATT'] as const
export type Line = (typeof LINES)[number]

export interface PositionStrength {
  score: Score
  /** İlk 11'in skoru */
  starters: Score
  /** Sıradaki yedeğin skoru */
  depth: Score
  /** Takımın bu mevkide genelde oynattığı kişi sayısı; 0: mevkiyi kullanmıyor */
  slots: number
}

export interface PositionalStrength {
  lines: Record<Line, Score>
  positions: Record<Position, PositionStrength>
}

export interface DepthEntry {
  id: string
  /** Oyuncunun bu mevkideki Elo'su */
  elo: number
}

export interface DepthChart {
  /** Mevkide yedek kalmayınca oynayacak kişinin Elo'su */
  emergency_elo: number
  /** Takımın ortalama oyuncu seviyesi */
  average_elo: number
  /** Aynı Elo farkının takımda ne kadar iş gördüğü */
  level: number
  positions: Record<Position, { slots: number; starters: DepthEntry[]; reserves: DepthEntry[] }>
}

export interface TeamRecord extends TeamStats {
  positional_strength: PositionalStrength
  depth_chart: DepthChart
  elo_history: { date: string; elo: number }[]
}

/** Takım kaydı ile puan durumundaki satırı birlikte */
export type Team = TeamRecord & Omit<Standing, 'team_id'>

export interface RecentMatch {
  date: string
  competition: string
  opponent: string
  /** Milli maçta null */
  opponent_elo: number | null
  minutes: number
  goals: number
  assists: number
  elo_delta: number | null
  value_delta: number | null
}

export interface MatchTotals {
  matches: number
  minutes: number
  goals: number
  assists: number
}

/** Bu sezonun lig ve UEFA maçları birlikte */
export interface SeasonStats extends MatchTotals {
  ga: number
  goals_per_90: number | null
  assists_per_90: number | null
  ga_per_90: number | null
  avg_minutes: number | null
  yellow_cards: number
  red_cards: number
  /** Yalnızca GK, CB, LB ve RB için */
  clean_sheets: number | null
  by_competition: { league: MatchTotals; uefa: MatchTotals; /** Toplamlara girmez */ international: MatchTotals }
  /** Aynı mevkide 0-99; 270 dakikanın altında null */
  percentiles: Record<'elo_pct' | 'attack_impact_pct' | 'defense_impact_pct' | 'ga_per_90_pct' | 'minutes_pct', number> | null
}

export interface Player {
  id: string
  name: string
  team_id: string
  primary_position: Position
  secondary_positions: Position[]
  /** true: oyuncu hiç ilk 11'de başlamadı, mevki kadro grubundan tahmin edildi */
  position_estimated: boolean
  /** true: dış lig takımından geldi, kapsamdaki geçmişi kısa olabilir */
  is_external_uefa: boolean
  /** Milli takımının adı, NationalTeam.name ile aynı yazımla */
  nationality: string | null
  age: number | null
  minutes_season: number
  goals_season: number
  assists_season: number
  minutes_uefa: number
  player_elo: number
  /** Etki ve mevki gücü hesabında: az oynayanda yedek seviyesine çekilir */
  effective_elo: number
  elo_delta_7d: number | null
  impact_elo: number
  attack_impact_elo: number
  defense_impact_elo: number
  /** Süre payı ve güven; What-If etkiyi yeni kadroya göre bununla hesaplar */
  impact_weight: number
  market_value_eur: number
  value_delta_7d: number | null
  season_stats: SeasonStats
  history: { date: string; elo: number; market_value_eur: number }[]
  recent_matches: RecentMatch[]
}

export interface Fixture {
  id: string
  date: string
  home_team_id: string
  away_team_id: string
  status: 'FINISHED' | 'SCHEDULED'
  home_goals: number | null
  away_goals: number | null
  /** Maç öncesi Elo'lar; oynanmamış ve hükmen maçta null */
  home_elo: number | null
  away_elo: number | null
  /** Maçın ev sahibine getirdiği Elo değişimi; deplasmanınki eksisidir */
  elo_change: number | null
}

export interface LeagueFixture extends Fixture {
  /** Maçın haftası; pipeline takvimden hesaplar */
  round: number
}

/** [oyuncu id, ad, mevki (sonradan girende null), dakika, gol, asist, kendi kalesine, sarı, kırmızı, Elo değişimi, değer değişimi (milyon euro)] */
export type MatchPlayer = [string, string, Position | null, number, number, number, number, number, number, number | null, number | null]

export interface MatchPlayers {
  last_updated: string
  matches: { id: string; home: MatchPlayer[]; away: MatchPlayer[] }[]
}

export interface LeagueFile {
  id: string
  name: string
  country: string
  season: number
  last_updated: string
  /** Son başlayan hafta */
  current_round: number
  standings: Standing[]
  teams: TeamRecord[]
  fixtures: LeagueFixture[]
  players: Player[]
}

/** Bir haftanın ya da sezonun listesindeki oyuncu; adı ve mevkisi arama dosyasındadır */
export interface Mover {
  id: string
  team_id: string
  minutes: number
  goals: number
  assists: number
  /** Dönemin sonundaki değerler */
  elo: number
  elo_delta: number | null
  market_value_eur: number
  value_delta: number | null
}

export type MoverLists = Record<'elo_up' | 'elo_down' | 'value_up' | 'value_down', Mover[]>

/** Takımın haftanın sonundaki durumu; `_delta` alanları hafta başına göredir */
export interface WeekTeam {
  team_id: string
  position: number
  played: number
  goals_for: number
  goals_against: number
  goal_difference: number
  points: number
  /** Son 5 maç, en yenisi sonda: "GGBMG" */
  form: string
  elo: number
  elo_delta: number
  title_prob: number
  title_prob_delta: number
}

export interface Week {
  round: number
  first_day: string
  last_day: string
  complete: boolean
  teams: WeekTeam[]
  players: MoverLists
}

export interface WeeklyFile {
  last_updated: string
  current_round: number
  rounds: Week[]
  season: MoverLists
}

export interface SeasonMovers {
  last_updated: string
  players: MoverLists
}

/** Liste filtrelerinin arama dosyasında bulunmayan alanları; kayıtlar IndexEntry ile `id` üzerinden eşlenir. */
export interface Explore {
  last_updated: string
  teams: {
    id: string
    elo_delta_7d: number | null
    avg_age: number | null
    lines: Record<Line, number>
    /** Takımın kullanmadığı mevkide null */
    positions: Record<Position, Score>
  }[]
  players: {
    id: string
    secondary_positions: Position[]
    position_estimated: boolean
    nationality: string | null
    age: number | null
    elo_delta_7d: number | null
    impact_elo: number
    minutes: number
    ga_per_90: number | null
  }[]
}

export const CUP_IDS = ['UCL', 'UEL', 'UECL'] as const
export type CupId = (typeof CUP_IDS)[number]

export const CUP_STAGES = ['league-phase', 'knockout-round-playoffs', 'round-of-16', 'quarterfinals', 'semifinals', 'final'] as const
export type CupStage = (typeof CUP_STAGES)[number]

export interface CupFixture extends Fixture {
  stage: CupStage
  extra_time: boolean
  /** Penaltılarla turu geçen taraf */
  advances: 'home' | 'away' | null
}

/** On ligden bir takımın oynadığı eleme; oynanmamışsa Elo'lar bugünkü değerlerdir */
export interface CupQualifier extends Omit<CupFixture, 'stage'> {
  competition: `${CupId}-Q`
  home_name: string
  away_name: string
}

export interface CupOutcome {
  expected_points: number
  top8_prob: number
  playoff_prob: number
  eliminated_prob: number
  final_prob: number
  title_prob: number
}

export interface CupTeam {
  id: string
  name: string
  /** On ligden biri değilse null; oyuncu verisi yoktur */
  league: string | null
  elo: number
  attack_rating: number
  defense_rating: number
  positional_strength: PositionalStrength | null
}

export interface Tournament {
  id: CupId
  name: string
  goal_averages: { home: number; away: number }
  league_phase_complete: boolean
  standings: (Omit<Standing, 'title_prob' | 'top4_prob' | 'relegation_prob'> & CupOutcome)[]
  teams: CupTeam[]
  fixtures: CupFixture[]
}

export interface UefaTournaments {
  last_updated: string
  season: number
  tournaments: Tournament[]
  qualifiers: CupQualifier[]
}

export interface NationalTeam {
  rank: number
  id: string
  name: string
  confederation: 'UEFA' | 'CONMEBOL' | 'CAF' | 'AFC' | 'CONCACAF' | 'OFC'
  /** Kulüp Elo'suyla aynı ölçekte değildir */
  elo: number
  matches: number
  squad_value_eur: number
  player_pool: number
  call_ups: number
  call_ups_covered: number
  positional_strength: PositionalStrength
  elo_history: { date: string; elo: number }[]
  squad: {
    id: string
    name: string
    team_id: string
    league: string
    position: Position
    player_elo: number
    market_value_eur: number
    called_up: boolean
  }[]
}

export interface NationalTeams {
  last_updated: string
  teams: NationalTeam[]
}
