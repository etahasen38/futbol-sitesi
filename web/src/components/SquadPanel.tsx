import { useMemo, useState } from 'react'
import { collator, decimal, searchKey } from '../format'
import type { Modifications } from '../sim/engine'
import type { Player, Team } from '../types'
import { field } from './ui'

interface Props {
  teams: Team[]
  players: Player[]
  league: string
  teamId: string
  mods: Modifications
  onTeam: (teamId: string) => void
  onRemove: (playerId: string) => void
  onTransfer: (playerId: string, toTeamId: string) => void
  onUndo: (playerId: string) => void
  onReset: () => void
}

const MAX_RESULTS = 8

export function SquadPanel({
  teams, players, league, teamId, mods, onTeam, onRemove, onTransfer, onUndo, onReset,
}: Props) {
  const [query, setQuery] = useState('')
  const teamName = useMemo(() => new Map(teams.map((t) => [t.id, t.name])), [teams])
  const own = useMemo(
    () => teams.filter((t) => t.league === league).sort((a, b) => collator.compare(a.name, b.name)), [teams, league])
  const removed = useMemo(() => new Set(mods.removedPlayerIds), [mods])
  const movedTo = useMemo(() => new Map(mods.transferredPlayers.map((t) => [t.playerId, t.toTeamId])), [mods])

  const squad = useMemo(
    () => players
      .filter((p) => p.team_id === teamId || movedTo.get(p.id) === teamId)
      .sort((a, b) => b.impact_elo - a.impact_elo),
    [players, teamId, movedTo])

  const found = useMemo(() => {
    const q = searchKey(query.trim())
    if (q.length < 2) return null
    return players
      .filter((p) => p.team_id !== teamId && !removed.has(p.id) && !movedTo.has(p.id) && searchKey(p.name).includes(q))
      .sort((a, b) => b.impact_elo - a.impact_elo)
      .slice(0, MAX_RESULTS)
  }, [players, teamId, query, removed, movedTo])

  const changed = removed.size + movedTo.size > 0
  return (
    <section aria-label="Kadro değişiklikleri" className="flex min-w-0 flex-col gap-4">
      <div className="flex items-end gap-2">
        <label className="min-w-0 flex-1 text-xs text-soft">
          Takım
          <select value={teamId} onChange={(e) => onTeam(e.target.value)} className={`${field} mt-1 w-full`}>
            {own.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <button type="button" onClick={onReset} disabled={!changed}
          className="cursor-pointer rounded-md border border-line px-3 py-2 text-sm hover:bg-raised disabled:cursor-default disabled:opacity-40">
          Değişiklikleri Sıfırla
        </button>
      </div>

      <div>
        <label className="text-xs text-soft">
          {teamName.get(teamId)} kadrosuna oyuncu transfer et
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="İki ligde oyuncu ara" className={`${field} mt-1 w-full`} />
        </label>
        {found && (
          <ul className="mt-1 divide-y divide-line rounded-md border border-line bg-panel">
            {found.length === 0 && <li className="px-3 py-3 text-sm text-soft">Uygun oyuncu bulunamadı.</li>}
            {found.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{p.name}</p>
                  <p className="truncate text-xs text-soft">{teamName.get(p.team_id)}, {p.position}</p>
                </div>
                <span className="tabular-nums">{decimal(p.impact_elo)}</span>
                <button type="button" aria-label={`${p.name}, transfer et`}
                  onClick={() => { onTransfer(p.id, teamId); setQuery('') }}
                  className="cursor-pointer rounded-md bg-accent px-2.5 py-1 text-xs font-semibold text-ground hover:brightness-110">
                  Transfer et
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <div className="mb-1 flex justify-between text-xs text-soft">
          <h2>Kadro</h2>
          <span>Takıma etkisi (Elo)</span>
        </div>
        <ul className="max-h-[34rem] divide-y divide-line overflow-y-auto rounded-md border border-line bg-panel">
          {squad.map((p) => {
            const incoming = p.team_id !== teamId
            const out = !incoming && (removed.has(p.id) || movedTo.has(p.id))
            const note = incoming
              ? `${teamName.get(p.team_id)} takımından geldi`
              : movedTo.has(p.id) ? `${teamName.get(movedTo.get(p.id)!)} takımına gitti` : p.position
            return (
              <li key={p.id}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-raised">
                  <input type="checkbox" role="switch" checked={!out} aria-label={`${p.name} kadroda`}
                    onChange={() => (incoming || out ? onUndo(p.id) : onRemove(p.id))}
                    className="peer sr-only" />
                  <span aria-hidden="true"
                    className="relative h-5 w-9 shrink-0 rounded-full bg-line transition-colors peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-ink after:transition-transform peer-checked:after:translate-x-4" />
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate font-medium ${out ? 'text-soft line-through' : ''}`}>{p.name}</span>
                    <span className={`block truncate text-xs ${incoming ? 'text-accent' : 'text-soft'}`}>{note}</span>
                  </span>
                  <span className={`tabular-nums ${out ? 'text-soft' : ''}`}>{decimal(p.impact_elo)}</span>
                </label>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}
