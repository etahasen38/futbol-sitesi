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

export interface TeamRecord extends TeamStats {
  elo_history: { date: string; elo: number }[]
}

/** Takım kaydı ile puan durumundaki satırı birlikte */
export type Team = TeamRecord & Omit<Standing, 'team_id'>

export interface RecentMatch {
  date: string
  competition: string
  opponent: string
  opponent_elo: number
  minutes: number
  goals: number
  assists: number
  elo_delta: number | null
  value_delta: number | null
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
  age: number | null
  minutes_season: number
  goals_season: number
  assists_season: number
  minutes_uefa: number
  player_elo: number
  elo_delta_7d: number | null
  impact_elo: number
  attack_impact_elo: number
  defense_impact_elo: number
  market_value_eur: number
  value_delta_7d: number | null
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
}

export interface LeagueFile {
  id: string
  name: string
  country: string
  season: number
  last_updated: string
  standings: Standing[]
  teams: TeamRecord[]
  fixtures: Fixture[]
  players: Player[]
}

export interface UefaRankings {
  last_updated: string
  teams: (TeamStats & { rank: number; league: string })[]
  players: {
    rank: number
    id: string
    name: string
    team_id: string
    team: string
    league: string
    primary_position: Position
    age: number | null
    player_elo: number
    elo_delta_7d: number | null
    impact_elo: number
    market_value_eur: number
  }[]
}
