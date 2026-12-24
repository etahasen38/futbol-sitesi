// docs/DATA_CONTRACT.md ile birebir aynı olmalı.

export interface Team {
  id: string
  name: string
  league: string
  elo: number
  elo_delta_7d: number | null
  attack_rating: number
  defense_rating: number
  played: number
  points: number
  expected_points: number
  title_prob: number
  top4_prob: number
  relegation_prob: number
  last_updated: string
}

export interface Player {
  id: string
  name: string
  team_id: string
  position: 'GK' | 'DEF' | 'MID' | 'FWD'
  age: number | null
  minutes_season: number
  player_elo: number
  elo_delta_7d: number | null
  impact_elo: number
  market_value_eur: number
  value_delta_7d: number | null
}

export interface Fixture {
  id: string
  league: string
  date: string
  home_team_id: string
  away_team_id: string
  status: 'FINISHED' | 'SCHEDULED'
  home_goals: number | null
  away_goals: number | null
}
