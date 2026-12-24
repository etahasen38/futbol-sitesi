import { useCallback, useMemo } from 'react'
import type { Index, League } from '../data'
import { collator, decimal } from '../format'
import type { Modifications } from '../sim/engine'
import type { IndexEntry, Player } from '../types'
import { SearchBox } from './SearchBox'
import { button, field } from './ui'

interface Props {
  index: Index
  league: League
  /** Senaryodaki oyuncular; başka ligden gelenler de burada */
  involved: Player[]
  teamId: string
  mods: Modifications
  onTeam: (teamId: string) => void
  onRemove: (playerId: string) => void
  onTransfer: (playerId: string, toTeamId: string) => void
  onUndo: (playerId: string) => void
  onReset: () => void
}

export function SquadPanel({ index, league, involved, teamId, mods, onTeam, onRemove, onTransfer, onUndo, onReset }: Props) {
  const own = useMemo(() => [...league.teams].sort((a, b) => collator.compare(a.name, b.name)), [league])
  const removed = useMemo(() => new Set(mods.removedPlayerIds), [mods])
  const movedTo = useMemo(() => new Map(mods.transferredPlayers.map((t) => [t.playerId, t.toTeamId])), [mods])
  const name = (id: string) => index.byId.get(id)!.name

  const squad = useMemo(() => [
    ...involved.filter((p) => p.team_id !== teamId && movedTo.get(p.id) === teamId),
    ...league.players.filter((p) => p.team_id === teamId),
  ].sort((a, b) => b.impact_elo - a.impact_elo), [league, involved, teamId, movedTo])

  const available = useCallback(
    (e: IndexEntry) => e.type === 'player' && e.team !== teamId && !removed.has(e.id) && !movedTo.has(e.id),
    [teamId, removed, movedTo])

  return (
    <section aria-label="Kadro değişiklikleri" className="flex min-w-0 flex-col gap-4">
      <div className="flex items-end gap-2">
        <label className="min-w-0 flex-1 text-xs text-soft">
          Takım
          <select value={teamId} onChange={(e) => onTeam(e.target.value)} className={`${field} mt-1 w-full`}>
            {own.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <button type="button" onClick={onReset} disabled={removed.size + movedTo.size === 0} className={button}>
          Değişiklikleri sıfırla
        </button>
      </div>

      <div>
        <p className="mb-1 text-xs text-soft">{name(teamId)} kadrosuna oyuncu transfer et</p>
        <SearchBox index={index} label={`${name(teamId)} kadrosuna transfer edilecek oyuncu`} placeholder="On ligde oyuncu ara"
          only={available} onPick={(e) => onTransfer(e.id, teamId)} />
      </div>

      <div>
        <div className="mb-1 flex justify-between text-xs text-soft">
          <h2>Kadro</h2>
          <span>Hücum / savunma etkisi (Elo)</span>
        </div>
        <ul className="relative max-h-[34rem] divide-y divide-line overflow-y-auto rounded-md border border-line bg-panel">
          {squad.map((p) => {
            const incoming = p.team_id !== teamId
            const out = !incoming && (removed.has(p.id) || movedTo.has(p.id))
            const note = incoming
              ? `${name(p.team_id)} takımından geldi`
              : movedTo.has(p.id) ? `${name(movedTo.get(p.id)!)} takımına gitti` : p.primary_position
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
                  <span className={`whitespace-nowrap tabular-nums ${out ? 'text-soft' : ''}`}>
                    {decimal(p.attack_impact_elo)} / {decimal(p.defense_impact_elo)}
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}
