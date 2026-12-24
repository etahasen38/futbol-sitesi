import type { ReactNode } from 'react'
import { signed } from '../format'
import type { Sort } from '../useSort'

export const field =
  'rounded-md border border-line bg-panel px-3 py-2 text-sm text-ink placeholder:text-soft'
export const cell = 'px-3 py-2.5 text-right tabular-nums whitespace-nowrap'
export const nameCell = 'px-3 py-2.5 text-left font-medium whitespace-nowrap'

export function TableFrame({ minWidth, children }: { minWidth: string; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-panel">
      <table className={`w-full text-sm ${minWidth}`}>{children}</table>
    </div>
  )
}

interface SortHeaderProps<K extends string> {
  column: K
  sort: Sort<K>
  children: ReactNode
  title?: string
  left?: boolean
}

export function SortHeader<K extends string>({ column, sort, children, title, left }: SortHeaderProps<K>) {
  const active = sort.key === column
  return (
    <th scope="col" aria-sort={active ? (sort.descending ? 'descending' : 'ascending') : 'none'}
      className={`px-3 py-2.5 text-xs font-medium whitespace-nowrap ${left ? 'text-left' : 'text-right'}`}>
      <button type="button" title={title} onClick={() => sort.toggle(column)}
        className={`cursor-pointer hover:text-ink ${active ? 'text-ink' : 'text-soft'}`}>
        {children}
        <span aria-hidden="true" className={`ml-1 inline-block w-2 ${active ? '' : 'invisible'}`}>
          {sort.descending ? '↓' : '↑'}
        </span>
      </button>
    </th>
  )
}

/** 7 günlük değişim. Renk tek başına bilgi taşımaz; ok ve işaret de vardır. */
export function Change({ value }: { value: number | null }) {
  const text = value === null ? null : signed(value)
  if (!text) return <span className="text-soft">{value === null ? '—' : '0,0'}</span>
  return value! > 0
    ? <span className="text-up">▲ {text}</span>
    : <span className="text-down">▼ {text}</span>
}

/** Senaryo farkı rozeti. */
export function DeltaBadge({ value, goodWhenUp = true, unit = '' }: { value: number; goodWhenUp?: boolean; unit?: string }) {
  const text = signed(value)
  if (!text) return <span className="text-soft">0</span>
  const good = value > 0 === goodWhenUp
  return (
    <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-semibold ${good ? 'bg-up/15 text-up' : 'bg-down/15 text-down'}`}>
      {text}{unit}
    </span>
  )
}
