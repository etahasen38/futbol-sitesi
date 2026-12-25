import { useId, useRef, useState, type KeyboardEvent } from 'react'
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
  const input = useRef<HTMLInputElement>(null)
  const results = useSearch(index, query, limit, only)
  const show = open && query.trim().length >= 2

  const pick = (entry: IndexEntry) => {
    setQuery('')
    setOpen(false)
    input.current?.blur()
    onPick(entry)
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return setOpen(false)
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
    <div className="relative" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <input ref={input} id={id} type="search" role="combobox" aria-label={label} aria-expanded={show} aria-controls={listId}
        aria-autocomplete="list" aria-activedescendant={show && results[active] ? `${listId}-${active}` : undefined}
        autoComplete="off" placeholder={placeholder} value={query}
        onChange={(e) => { setQuery(e.target.value); setActive(0); setOpen(true) }}
        onFocus={() => setOpen(true)} onKeyDown={onKey} className={`${field} w-full`} />
      <ul id={listId} role="listbox" aria-label={label} hidden={!show}
        className="absolute top-full right-0 z-30 mt-1 max-h-[70vh] w-full min-w-72 overflow-y-auto rounded-md border border-line bg-raised shadow-xl shadow-black/40">
        {show && results.length === 0 && <li className="px-3 py-3 text-sm text-soft">{msg.search.none}</li>}
        {show && results.map((entry, i) => (
          <li key={entry.id} id={`${listId}-${i}`} role="option" aria-selected={i === active}
            onPointerDown={(e) => e.preventDefault()} onClick={() => pick(entry)} onPointerMove={() => setActive(i)}
            className={`flex cursor-pointer items-center gap-3 px-3 py-2 text-sm ${i === active ? 'bg-line' : ''}`}>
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
