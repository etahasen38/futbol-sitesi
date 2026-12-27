import type { League } from './data'
import type { Player } from './types'

/** Oyuncunun ligindeki Elo sırası: bütün oyuncular ve aynı asıl mevkidekiler arasında. */
export function playerRanks(player: Player, players: Player[]) {
  const rank = (group: Player[]) => ({ place: 1 + group.filter((p) => p.player_elo > player.player_elo).length, of: group.length })
  return { league: rank(players), position: rank(players.filter((p) => p.primary_position === player.primary_position)) }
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
