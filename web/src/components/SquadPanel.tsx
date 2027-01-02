import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { Index } from '../data'
import { collator, decimal, power } from '../format'
import { msg } from '../i18n'
import type { Modifications } from '../sim/engine'
import type { Fill } from '../sim/strength'
import type { IndexEntry, Player, PositionalStrength } from '../types'
import { SearchBox } from './SearchBox'
import { button, field, Toggle } from './ui'

export interface ScenarioTeam {
  id: string
  name: string
  /** null: on lig dışından, kadro verisi yok */
  league: string | null
  strength: PositionalStrength | null
}

/** Aramadan seçilen son oyuncu: ligi inerken, eklenince ya da inemeyince */
export interface TransferState {
  playerId: string
  toTeamId: string
  error: string | null
  done: boolean
}

/** Kadro verisi olmayan takımda oyuncu listesi ve saha haritası yerine gösterilir. */
function OutsideNotice() {
  return (
    <p className="rounded-xl border border-dashed border-line bg-panel px-4 py-4 text-sm">
      <span className="inline-block rounded-full bg-accent/15 px-2.5 py-1 text-xs font-semibold text-accent">{msg.uefa.outside}</span>
      <span className="mt-2 block text-soft">{msg.uefa.outsideText}</span>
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
  /** Seçili takıma ayrılanların yerine eklenen ortalama oyuncular */
  fills: Fill[]
  onFill: (fill: Modifications['fill']) => void
  onTeam: (teamId: string) => void
  onRemove: (playerId: string) => void
  onTransfer: (playerId: string, toTeamId: string) => void
  transfer: TransferState | null
  onUndo: (playerId: string) => void
  onReset: () => void
}

export function SquadPanel({ index, teams, own, involved, teamId, mods, fills, onFill, onTeam, onRemove, onTransfer, transfer, onUndo, onReset }: Props) {
  const sorted = useMemo(() => [...teams].sort((a, b) => collator.compare(a.name, b.name)), [teams])
  const inside = sorted.filter((t) => t.league)
  const outside = sorted.filter((t) => !t.league)
  const team = teams.find((t) => t.id === teamId)!
  const removed = useMemo(() => new Set(mods.removedPlayerIds), [mods])
  const movedTo = useMemo(() => new Map(mods.transferredPlayers.map((t) => [t.playerId, t.toTeamId])), [mods])
  const name = (id: string) => index.byId.get(id)!.name

  // Gelenler listenin başındadır, en son eklenen en üstte; öbürleri etki sırasıyla.
  const squad = useMemo(() => [
    ...involved.filter((p) => p.team_id !== teamId && movedTo.get(p.id) === teamId).reverse(),
    ...[...(own ?? [])].sort((a, b) => b.impact_elo - a.impact_elo),
  ], [own, involved, teamId, movedTo])
  const list = useRef<HTMLUListElement>(null)
  const status = transfer?.toTeamId !== teamId ? null
    : transfer.error ? msg.whatIf.addFailed(name(transfer.playerId), transfer.error)
      : !transfer.done ? msg.whatIf.adding(name(transfer.playerId))
        : movedTo.get(transfer.playerId) === teamId ? msg.whatIf.added(name(transfer.playerId), team.name) : null
  useEffect(() => {
    if (transfer?.done) list.current?.scrollTo({ top: 0 })
  }, [transfer])

  const available = useCallback(
    (e: IndexEntry) => e.type === 'player' && e.team !== teamId && !removed.has(e.id) && !movedTo.has(e.id),
    [teamId, removed, movedTo])

  return (
    <section aria-label={msg.whatIf.squadChanges} className="flex min-w-0 flex-col gap-4">
      <div className="flex items-end gap-2">
        <label className="min-w-0 flex-1 text-xs text-soft">
          {msg.common.team}
          <select value={teamId} onChange={(e) => onTeam(e.target.value)} className={`${field} mt-1 w-full`}>
            {inside.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            {outside.length > 0 && (
              <optgroup label={msg.uefa.outsideGroup}>
                {outside.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </optgroup>
            )}
          </select>
        </label>
        <button type="button" onClick={onReset} disabled={removed.size + movedTo.size === 0} className={button}>
          {msg.whatIf.reset}
        </button>
      </div>

      <div>
        <p className="mb-1 text-xs text-soft">{msg.whatIf.fill}</p>
        <Toggle label={msg.whatIf.fill} options={{ direct: msg.whatIf.direct, average: msg.whatIf.averageMode }} value={mods.fill ?? 'direct'} fill
          onChange={(key) => onFill(key === 'average' ? key : undefined)} />
        <p aria-live="polite" className="mt-2 text-xs leading-relaxed text-soft">{mods.fill ? msg.whatIf.averageText : msg.whatIf.directText}</p>
      </div>

      {!team.league ? <OutsideNotice /> : <>
      <div>
        <p className="mb-1 text-xs text-soft">{msg.whatIf.transferTo(team.name)}</p>
        <SearchBox index={index} label={msg.whatIf.transferTo(team.name)} placeholder={msg.whatIf.searchLeagues}
          only={available} onPick={(e) => onTransfer(e.id, teamId)} />
        <p role="status" className={status ? `mt-2 rounded-md border px-3 py-2 text-sm font-medium ${transfer?.error ? 'border-down/40 bg-down/10 text-down' : transfer?.done ? 'border-up/40 bg-up/10 text-up' : 'border-line text-soft'}` : 'sr-only'}>{status}</p>
      </div>

      <div>
        <div className="mb-1 flex justify-between text-xs text-soft">
          <h2>{msg.whatIf.squad}</h2>
          <span>{msg.metric.impact}</span>
        </div>
        <ul ref={list} className="relative max-h-80 lg:max-h-[38rem] divide-y divide-line overflow-y-auto rounded-xl border border-line bg-panel">
          {!own && <li className="px-3 py-10 text-center text-sm text-soft">{msg.whatIf.squadLoading}</li>}
          {fills.map((f) => (
            <li key={f.playerId} className="flex min-h-12 items-center gap-3 bg-accent/10 px-3 py-2 text-sm">
              <span aria-hidden="true" className="flex h-5 w-9 shrink-0 items-center justify-center rounded-full border border-dashed border-accent text-xs font-semibold text-accent">+</span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium first-letter:uppercase">{msg.whatIf.average(f.position)}</span>
                <span className="block text-xs text-accent">{f.benched ? msg.whatIf.averageBench(name(f.playerId)) : msg.whatIf.averageFor(name(f.playerId))}</span>
              </span>
              <span className="text-xs whitespace-nowrap text-soft tabular-nums">{msg.metric.powerShort} {power(f.elo)}</span>
            </li>
          ))}
          {squad.map((p) => {
            const incoming = p.team_id !== teamId
            const out = !incoming && (removed.has(p.id) || movedTo.has(p.id))
            const note = incoming
              ? msg.whatIf.cameFrom(name(p.team_id))
              : movedTo.has(p.id) ? msg.whatIf.wentTo(name(movedTo.get(p.id)!)) : p.primary_position
            return (
              <li key={p.id}>
                <label className={`flex min-h-12 cursor-pointer touch-manipulation items-center gap-3 px-3 py-2 text-sm hover:bg-raised ${incoming ? 'bg-accent/10' : ''}`}>
                  <input type="checkbox" role="switch" checked={!out} aria-label={msg.whatIf.inSquad(p.name)}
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
