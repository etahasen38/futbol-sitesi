import type { Index, League } from './data'
import { signed } from './format'
import { msg } from './i18n'
import type { OutcomeColumn, OutcomeKey, OutcomeRow } from './outcomes'
import { squadChanges, type Modifications, type Squad } from './sim/engine'
import type { SquadChange } from './sim/strength'
import type { Player } from './types'

export const NO_CHANGES: Modifications = { removedPlayerIds: [], transferredPlayers: [] }

/** Adresten gelen senaryoda artık veride olmayan oyuncu ya da takım varsa ayıklar. */
export function knownScenario(mods: Modifications, index: Index) {
  const isPlayer = (id: string) => index.byId.get(id)?.type === 'player'
  const clean: Modifications = {
    ...mods,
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
  /** Mevki ve hat skorları; anında hesaplanır, simülasyonu beklemez */
  strength: SquadChange['strength']
  /** Ayrılanların yerine eklenen ortalama oyuncular */
  fills: SquadChange['fills']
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
  for (const [team, { fills }] of changes) for (const f of fills) add(team, `+${msg.whatIf.average(f.position)}`)
  return [...moves].map(([teamId, list]) => ({
    teamId, name: index.byId.get(teamId)!.name, text: list.join(', '), strength: changes.get(teamId)!.strength, fills: changes.get(teamId)!.fills,
  }))
}

/** Senaryoyu tek cümleyle anlatır. */
export function scenarioTitle(mods: Modifications, index: Index): string {
  const { removedPlayerIds: out, transferredPlayers: moved } = mods
  const name = (id: string) => index.byId.get(id)!.name
  if (out.length > 0 && out.length <= 3 && moved.length === 0) return msg.whatIf.without(listOf(out.map(name)))
  const target = moved[0]?.toTeamId
  if (out.length === 0 && target && moved.every((m) => m.toTeamId === target)) {
    return moved.length === 1
      ? msg.whatIf.joined(name(moved[0]!.playerId), name(target))
      : msg.whatIf.transfers(name(target), moved.length)
  }
  return msg.whatIf.mixed
}

const listOf = (names: string[]) =>
  names.length < 2 ? names.join() : `${names.slice(0, -1).join(', ')} ${msg.and} ${names.at(-1)}`

/** Sonucu en çok değişen takımlar; farkları yuvarlanınca sıfır kalanlar alınmaz. */
export function mostAffected<K extends OutcomeKey>(rows: OutcomeRow<K>[], outcomes: OutcomeColumn<K>[], count = 5): OutcomeRow<K>[] {
  // Beklenen puanda puan, olasılıklarda yüzde puanı
  const biggest = ({ delta }: OutcomeRow<K>) => Math.max(...outcomes.map((o) => Math.abs(delta[o.key]) * o.scale))
  return rows.filter((r) => signed(biggest(r))).sort((a, b) => biggest(b) - biggest(a)).slice(0, count)
}
