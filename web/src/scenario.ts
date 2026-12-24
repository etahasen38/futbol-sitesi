import type { Index, League } from './data'
import { signed } from './format'
import { squadChanges, type Change, type Modifications, type SimResult, type Squad, type TeamResult } from './sim/engine'
import type { Player } from './types'

export const NO_CHANGES: Modifications = { removedPlayerIds: [], transferredPlayers: [] }

/** Adresten gelen senaryoda artık veride olmayan oyuncu ya da takım varsa ayıklar. */
export function knownScenario(mods: Modifications, index: Index) {
  const isPlayer = (id: string) => index.byId.get(id)?.type === 'player'
  const clean: Modifications = {
    removedPlayerIds: mods.removedPlayerIds.filter(isPlayer),
    transferredPlayers: mods.transferredPlayers.filter((t) =>
      isPlayer(t.playerId) && index.byId.get(t.toTeamId)?.type === 'team' && index.byId.get(t.playerId)!.team !== t.toTeamId),
  }
  const count = (m: Modifications) => m.removedPlayerIds.length + m.transferredPlayers.length
  return { mods: clean, dropped: count(mods) - count(clean) }
}

export const playerIds = (mods: Modifications) =>
  [...mods.removedPlayerIds, ...mods.transferredPlayers.map((t) => t.playerId)]

/** Senaryodaki oyuncuların tam kayıtları; ligleri inmiş olmalı. */
export function scenarioPlayers(mods: Modifications, index: Index, leagues: ReadonlyMap<string, League>): Player[] {
  return playerIds(mods).flatMap((id) => leagues.get(index.byId.get(id)!.league)?.players.find((p) => p.id === id) ?? [])
}

export interface TeamSummary {
  teamId: string
  name: string
  /** "−Gabriel Sara, +Arda Güler" */
  text: string
  change: Change
}

export function summarize(mods: Modifications, players: Player[], index: Index, squads: Squad[]): TeamSummary[] {
  const byId = new Map(players.map((p) => [p.id, p]))
  const moves = new Map<string, string[]>()
  const add = (team: string, text: string) => moves.set(team, [...(moves.get(team) ?? []), text])
  for (const id of mods.removedPlayerIds) add(byId.get(id)!.team_id, `−${byId.get(id)!.name}`)
  for (const { playerId, toTeamId } of mods.transferredPlayers) {
    const p = byId.get(playerId)!
    add(p.team_id, `−${p.name}`)
    add(toTeamId, `+${p.name}`)
  }
  const changes = squadChanges(players, mods, squads)
  return [...moves].map(([teamId, list]) => ({
    teamId, name: index.byId.get(teamId)!.name, text: list.join(', '), change: changes.get(teamId)!.change,
  }))
}

/** Senaryoyu tek cümleyle anlatır. */
export function scenarioTitle(mods: Modifications, index: Index): string {
  const { removedPlayerIds: out, transferredPlayers: moved } = mods
  const name = (id: string) => index.byId.get(id)!.name
  if (out.length > 0 && out.length <= 3 && moved.length === 0) return `${listOf(out.map(name))} olmasaydı`
  const target = moved[0]?.toTeamId
  if (out.length === 0 && target && moved.every((m) => m.toTeamId === target)) {
    return moved.length === 1
      ? `${name(moved[0]!.playerId)}, ${name(target)} kadrosunda olsaydı`
      : `${name(target)} kadrosuna ${moved.length} transfer`
  }
  return 'Kadrolar değişseydi'
}

const listOf = (names: string[]) =>
  names.length < 2 ? names.join() : `${names.slice(0, -1).join(', ')} ve ${names.at(-1)}`

/** Takımın en büyük farkı: beklenen puanda puan, olasılıklarda yüzde puanı olarak. */
const biggestChange = ({ delta }: TeamResult) => Math.max(Math.abs(delta.expected_points),
  100 * Math.max(Math.abs(delta.title_prob), Math.abs(delta.top4_prob), Math.abs(delta.relegation_prob)))

/** Sonucu en çok değişen takımlar; farkları yuvarlanınca sıfır kalanlar alınmaz. */
export const mostAffected = (result: SimResult, count = 5): TeamResult[] =>
  result.teams.filter((t) => signed(biggestChange(t))).sort((a, b) => biggestChange(b) - biggestChange(a)).slice(0, count)
