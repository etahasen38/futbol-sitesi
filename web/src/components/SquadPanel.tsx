import { useCallback, useMemo } from 'react'
import type { Index } from '../data'
import { collator, decimal } from '../format'
import type { Modifications } from '../sim/engine'
import type { IndexEntry, Player, PositionalStrength } from '../types'
import { SearchBox } from './SearchBox'
import { button, field } from './ui'

export interface ScenarioTeam {
  id: string
  name: string
  /** null: on lig dışından, kadro verisi yok */
  league: string | null
  strength: PositionalStrength | null
}

/** Kadro verisi olmayan takımda oyuncu listesi ve saha haritası yerine gösterilir. */
function OutsideNotice() {
  return (
    <p className="rounded-xl border border-dashed border-line bg-panel px-4 py-4 text-sm">
      <span className="inline-block rounded-full bg-accent/15 px-2.5 py-1 text-xs font-semibold text-accent">Genel Güç İndeksi ile simüle edilir</span>
      <span className="mt-2 block text-soft">Bu takımın kadro verisi yok. Oyuncu değişikliği yalnızca on lig kapsamındaki takımlarda yapılabilir.</span>
    </p>
  )
}

interface Props {
  index: Index
  teams: ScenarioTeam[]
  /** Seçili takımın oyuncuları; ligi henüz inmediyse null */
  own: Player[] | null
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

export function SquadPanel({ index, teams, own, involved, teamId, mods, onTeam, onRemove, onTransfer, onUndo, onReset }: Props) {
  const sorted = useMemo(() => [...teams].sort((a, b) => collator.compare(a.name, b.name)), [teams])
  const inside = sorted.filter((t) => t.league)
  const outside = sorted.filter((t) => !t.league)
  const team = teams.find((t) => t.id === teamId)!
  const removed = useMemo(() => new Set(mods.removedPlayerIds), [mods])
  const movedTo = useMemo(() => new Map(mods.transferredPlayers.map((t) => [t.playerId, t.toTeamId])), [mods])
  const name = (id: string) => index.byId.get(id)!.name

  const squad = useMemo(() => [
    ...involved.filter((p) => p.team_id !== teamId && movedTo.get(p.id) === teamId),
    ...(own ?? []),
  ].sort((a, b) => b.impact_elo - a.impact_elo), [own, involved, teamId, movedTo])

  const available = useCallback(
    (e: IndexEntry) => e.type === 'player' && e.team !== teamId && !removed.has(e.id) && !movedTo.has(e.id),
    [teamId, removed, movedTo])

  return (
    <section aria-label="Kadro değişiklikleri" className="flex min-w-0 flex-col gap-4">
      <div className="flex items-end gap-2">
        <label className="min-w-0 flex-1 text-xs text-soft">
          Takım
          <select value={teamId} onChange={(e) => onTeam(e.target.value)} className={`${field} mt-1 w-full`}>
            {inside.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            {outside.length > 0 && (
              <optgroup label="Genel Güç İndeksi ile simüle edilenler">
                {outside.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </optgroup>
            )}
          </select>
        </label>
        <button type="button" onClick={onReset} disabled={removed.size + movedTo.size === 0} className={button}>
          Sıfırla
        </button>
      </div>

      {!team.league ? <OutsideNotice /> : <>
      <div>
        <p className="mb-1 text-xs text-soft">{team.name} kadrosuna oyuncu transfer et</p>
        <SearchBox index={index} label={`${team.name} kadrosuna transfer edilecek oyuncu`} placeholder="On ligde oyuncu ara"
          only={available} onPick={(e) => onTransfer(e.id, teamId)} />
      </div>

      <div>
        <div className="mb-1 flex justify-between text-xs text-soft">
          <h2>Kadro</h2>
          <span>Etki Puanı</span>
        </div>
        <ul className="relative max-h-80 lg:max-h-[38rem] divide-y divide-line overflow-y-auto rounded-xl border border-line bg-panel">
          {!own && <li className="px-3 py-10 text-center text-sm text-soft">Kadro yükleniyor…</li>}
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
                    {decimal(p.impact_elo)}
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
      </div>
      </>}
    </section>
  )
}
