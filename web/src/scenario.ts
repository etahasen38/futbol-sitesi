import type { Index, League } from './data'
import { squadChanges, type Change, type Modifications } from './sim/engine'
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

export function summarize(mods: Modifications, players: Player[], index: Index): TeamSummary[] {
  const byId = new Map(players.map((p) => [p.id, p]))
  const moves = new Map<string, string[]>()
  const add = (team: string, text: string) => moves.set(team, [...(moves.get(team) ?? []), text])
  for (const id of mods.removedPlayerIds) add(byId.get(id)!.team_id, `−${byId.get(id)!.name}`)
  for (const { playerId, toTeamId } of mods.transferredPlayers) {
    const p = byId.get(playerId)!
    add(p.team_id, `−${p.name}`)
    add(toTeamId, `+${p.name}`)
  }
  const changes = squadChanges(players, mods)
  return [...moves].map(([teamId, list]) => ({
    teamId, name: index.byId.get(teamId)!.name, text: list.join(', '), change: changes.get(teamId)!,
  }))
}

/** Senaryoyu tek cümleyle anlatır. */
export function scenarioTitle(mods: Modifications, index: Index): string {
  const { removedPlayerIds: out, transferredPlayers: moved } = mods
  const name = (id: string) => index.byId.get(id)!.name
  if (out.length === 1 && moved.length === 0) return `${name(out[0]!)} olmasaydı`
  if (out.length === 0 && moved.length === 1) return `${name(moved[0]!.playerId)}, ${name(moved[0]!.toTeamId)} kadrosunda olsaydı`
  return 'Kadrolar değişseydi'
}
