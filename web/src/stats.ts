import { expectedGoals, goalAverages, matchProbabilities } from './sim/engine'
import type { League } from './data'
import type { Player, Team } from './types'

export interface Movers {
  up: Player[]
  down: Player[]
}

// pipeline/config.py EXTERNAL_MIN_MINUTES ile aynı
const EXTERNAL_MIN_MINUTES = 270

/** Son 7 günde en çok yükselen ve düşen oyuncular. */
export function movers(players: Player[], by: 'elo' | 'value', count = 5): Movers {
  const change = (p: Player) => (by === 'elo' ? p.elo_delta_7d : p.value_delta_7d) ?? 0
  // Oynamadan geçen gün de Elo'yu biraz oynatır; listeye yalnızca bu hafta sahaya çıkanlar girer.
  const latest = players.reduce((d, p) => {
    const last = p.history.at(-1)?.date ?? ''
    return last > d ? last : d
  }, '')
  const from = latest && new Date(Date.parse(latest) - 7 * 86_400_000).toISOString().slice(0, 10)
  const played = players.filter((p) => (p.recent_matches[0]?.date ?? '') >= from
    && (!p.is_external_uefa || p.minutes_season + p.minutes_uefa >= EXTERNAL_MIN_MINUTES))
  const sorted = played.filter((p) => change(p) !== 0).sort((a, b) => change(b) - change(a))
  return {
    up: sorted.filter((p) => change(p) > 0).slice(0, count),
    down: sorted.filter((p) => change(p) < 0).reverse().slice(0, count),
  }
}

/** Oyuncunun ligindeki Elo sırası: bütün oyuncular ve aynı asıl mevkidekiler arasında. */
export function playerRanks(player: Player, players: Player[]) {
  const rank = (group: Player[]) => ({ place: 1 + group.filter((p) => p.player_elo > player.player_elo).length, of: group.length })
  return { league: rank(players), position: rank(players.filter((p) => p.primary_position === player.primary_position)) }
}

export const DIFFICULTY = ['Çok kolay', 'Kolay', 'Orta', 'Zor', 'Çok zor'] as const

export interface UpcomingMatch {
  id: string
  date: string
  home: boolean
  opponent: Team
  /** 0 (çok kolay) - 4 (çok zor): rakibin ligdeki Elo sırasına göre */
  difficulty: number
  win: number
  draw: number
  loss: number
}

export function upcomingMatches(league: League, teamId: string, count = 5): UpcomingMatch[] {
  const teams = new Map(league.teams.map((t) => [t.id, t]))
  const averages = goalAverages(league.fixtures)
  const strongest = [...league.teams].sort((a, b) => a.elo - b.elo).filter((t) => t.id !== teamId)
  return league.fixtures
    .filter((f) => f.status === 'SCHEDULED' && (f.home_team_id === teamId || f.away_team_id === teamId))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, count)
    .map((f) => {
      const home = teams.get(f.home_team_id)!
      const away = teams.get(f.away_team_id)!
      const atHome = home.id === teamId
      const opponent = atHome ? away : home
      const goals = expectedGoals(home, away, averages)
      const p = matchProbabilities(goals.lambda_home, goals.lambda_away)
      return {
        id: f.id, date: f.date, home: atHome, opponent,
        difficulty: Math.floor((strongest.indexOf(opponent) / strongest.length) * 5),
        win: atHome ? p.home : p.away, draw: p.draw, loss: atHome ? p.away : p.home,
      }
    })
}

export interface FormMatch {
  id: string
  opponent: string
  /** Takımın kendi golü önce yazılır: "2-1" */
  score: string
  result: 'G' | 'B' | 'M'
}

/** Her takımın ligde oynadığı son maçlar, en yenisi sonda. */
export function recentForm(league: League, count = 5): Map<string, FormMatch[]> {
  const names = new Map(league.teams.map((t) => [t.id, t.name]))
  const form = new Map<string, FormMatch[]>(league.teams.map((t) => [t.id, []]))
  const played = league.fixtures.filter((f) => f.status === 'FINISHED').sort((a, b) => a.date.localeCompare(b.date))
  for (const f of played) {
    const add = (team: string, opponent: string, own: number, other: number) => form.get(team)?.push({
      id: f.id, opponent: names.get(opponent) ?? opponent, score: `${own}-${other}`,
      result: own > other ? 'G' : own < other ? 'M' : 'B' })
    add(f.home_team_id, f.away_team_id, f.home_goals!, f.away_goals!)
    add(f.away_team_id, f.home_team_id, f.away_goals!, f.home_goals!)
  }
  return new Map([...form].map(([team, matches]) => [team, matches.slice(-count)]))
}
