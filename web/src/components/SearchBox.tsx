import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import type { Index } from '../data'
import { euroMillions } from '../format'
import { msg } from '../i18n'
import { leagueName } from '../leagues'
import { useSearch } from '../search'
import type { IndexEntry } from '../types'
import { field } from './ui'

interface Props {
  index: Index
  label: string
  placeholder: string
  onPick: (entry: IndexEntry) => void
  /** Sabit bir fonksiyon olmalı (useCallback ya da modül düzeyi). */
  only?: (entry: IndexEntry) => boolean
  limit?: number
  /** "/" tuşu bu kutuya odaklanır */
  id?: string
}

/** Klavyeyle de kullanılan arama kutusu: ok tuşları, Enter, Escape. */
export function SearchBox({ index, label, placeholder, onPick, only, limit = 8, id }: Props) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const listId = useId()
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const results = useSearch(index, query, limit, only)
  const show = open && query.trim().length >= 2

  // Liste odak kaybıyla kapanmaz: telefonda odak, satıra dokunma tamamlanmadan gidebilir ve seçim kaybolurdu.
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => !box.current!.contains(e.target as Node) && setOpen(false)
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  const pick = (entry: IndexEntry) => {
    setQuery('')
    setOpen(false)
    input.current?.blur()
    onPick(entry)
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Tab') return setOpen(false)
    if (!show || results.length === 0) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : results.length - 1)) % results.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      pick(results[active]!)
    }
  }

  return (
    <div ref={box} className="relative">
      <input ref={input} id={id} type="search" role="combobox" aria-label={label} aria-expanded={show} aria-controls={listId}
        aria-autocomplete="list" aria-activedescendant={show && results[active] ? `${listId}-${active}` : undefined}
        autoComplete="off" placeholder={placeholder} value={query}
        onChange={(e) => { setQuery(e.target.value); setActive(0); setOpen(true) }}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onKeyDown={onKey} className={`${field} w-full`} />
      <ul id={listId} role="listbox" aria-label={label} hidden={!show}
        className="absolute top-full right-0 z-40 mt-1 max-h-[min(70dvh,28rem)] w-full min-w-72 overflow-y-auto rounded-md border border-line bg-raised shadow-xl shadow-black/40">
        {show && results.length === 0 && <li className="px-3 py-3 text-sm text-soft">{msg.search.none}</li>}
        {show && results.map((entry, i) => (
          <li key={entry.id} id={`${listId}-${i}`} role="option" aria-selected={i === active}
            onMouseDown={(e) => e.preventDefault()} onClick={() => pick(entry)}
            onPointerMove={(e) => e.pointerType === 'mouse' && setActive(i)}
            className={`flex min-h-12 cursor-pointer touch-manipulation items-center gap-3 px-3 py-2 text-sm select-none ${i === active ? 'bg-line' : ''}`}>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{entry.name}</span>
              <span className="block truncate text-xs text-soft">
                {entry.team ? `${index.byId.get(entry.team)?.name}, ${entry.position}` : msg.search.team(leagueName(entry.league))}
              </span>
            </span>
            <span className="text-right text-xs tabular-nums">
              <span className="block font-semibold" title={msg.metric.power}>{entry.elo}</span>
              <span className="block text-soft">{euroMillions(entry.market_value_eur)}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
