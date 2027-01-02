import { useEffect, useMemo, useRef, useState } from 'react'
import { fits, FORMATIONS, type Lineup } from '../builder'
import type { Index } from '../data'
import { euroMillions, power, searchKey } from '../format'
import { msg } from '../i18n'
import { Sheet } from './Sheet'
import { button, field } from './ui'

const LIMIT = 40

/** Bir yere oyuncu seçme paneli. Arama boşken o mevkinin en güçlüleri, doluyken ada ya da takıma uyan herkes listelenir. */
export function PlayerPicker({ index, lineup, slot, onPick, onClose }: {
  index: Index; lineup: Lineup; slot: number; onPick: (id: string | null) => void; onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const { position } = FORMATIONS[lineup.formation][slot]!
  const current = index.byId.get(lineup.players[slot] ?? '')
  const teamOf = (id: string | null) => index.byId.get(id ?? '')?.name ?? ''

  const candidates = useMemo(() => index.entries
    .filter((e) => e.type === 'player' && fits(e.position, position))
    .map((entry) => ({ entry, key: searchKey(`${entry.name} ${index.byId.get(entry.team ?? '')?.name ?? ''}`) }))
    // Önce bu mevkinin oyuncuları, sonra öbürleri; ikisi de güçlüden zayıfa.
    .sort((a, b) => Number(b.entry.position === position) - Number(a.entry.position === position) || b.entry.elo - a.entry.elo), [index, position])
  const shown = useMemo(() => {
    const words = searchKey(query.trim()).split(/\s+/).filter(Boolean)
    const list = words.length ? candidates.filter((c) => words.every((w) => c.key.includes(w))) : candidates.filter((c) => c.entry.position === position)
    return list.filter((c) => c.entry.id !== current?.id).slice(0, LIMIT)
  }, [candidates, query, position, current])

  // Telefonda klavye listeyi kapatmasın diye arama yalnızca farenin olduğu cihazda odaklanır.
  useEffect(() => { if (matchMedia('(pointer: fine)').matches) input.current?.focus() }, [])

  return (
    <Sheet title={msg.builder.pick(msg.positions[position])} onClose={onClose}>
      {current && (
        <div className="mb-3 flex items-center justify-between gap-3 rounded-lg bg-raised px-3 py-2 text-sm">
          <span className="min-w-0"><span className="block truncate font-semibold">{current.name}</span><span className="block truncate text-xs text-soft">{teamOf(current.team)}, {current.position}</span></span>
          <button type="button" onClick={() => onPick(null)} className={button}>{msg.builder.remove}</button>
        </div>
      )}
      <input ref={input} type="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label={msg.builder.search} placeholder={msg.builder.search}
        autoComplete="off" className={`${field} w-full`} />
      <p className="mt-3 mb-1 text-xs text-soft" role="status">{shown.length === 0 ? msg.search.none : query.trim() ? msg.builder.found : msg.builder.best(msg.positions[position])}</p>
      <ul className="h-[50dvh] divide-y divide-line overflow-y-auto overscroll-contain">
        {shown.map(({ entry }) => {
          const inside = lineup.players.includes(entry.id)
          return (
            <li key={entry.id}>
              <button type="button" onClick={() => onPick(entry.id)} className="flex min-h-12 w-full cursor-pointer touch-manipulation items-center gap-3 rounded-md px-2 py-2 text-left text-sm hover:bg-raised">
                <span className={`w-9 shrink-0 rounded-md py-1 text-center text-xs font-semibold ${entry.position === position ? 'bg-accent/15 text-accent' : 'bg-raised'}`}>{entry.position}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{entry.name}</span>
                  <span className="block truncate text-xs text-soft">{inside ? msg.builder.swap : teamOf(entry.team)}</span>
                </span>
                <span className="text-right text-xs tabular-nums">
                  <span className="block font-semibold" title={msg.metric.power}>{power(entry.elo)}</span>
                  <span className="block text-soft">{euroMillions(entry.market_value_eur)}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </Sheet>
  )
}
