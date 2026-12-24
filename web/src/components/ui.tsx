import type { ReactNode } from 'react'
import { euroMillions, signed } from '../format'
import type { Sort } from '../useSort'

export const field =
  'rounded-md border border-line bg-panel px-3 py-2 text-sm text-ink placeholder:text-soft'
export const cell = 'px-3 py-2.5 text-right tabular-nums whitespace-nowrap'
export const nameCell = 'sticky left-0 bg-panel px-3 py-2.5 text-left font-medium whitespace-nowrap'

export function TableFrame({ minWidth, children }: { minWidth: string; children: ReactNode }) {
  return (
    <div className="relative overflow-x-auto rounded-lg border border-line bg-panel">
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

/** Elo değişimi. Renk tek başına bilgi taşımaz; ok ve işaret de vardır. */
export function Change({ value }: { value: number | null }) {
  const text = value === null ? null : signed(value)
  if (!text) return <span className="text-soft">{value === null ? '—' : '0,0'}</span>
  return value! > 0
    ? <span className="text-up">▲ {text}</span>
    : <span className="text-down">▼ {text}</span>
}

export function ValueChange({ value }: { value: number | null }) {
  if (!value) return <span className="text-soft">{value === null ? '—' : '€0'}</span>
  return value > 0
    ? <span className="text-up">▲ +{euroMillions(value)}</span>
    : <span className="text-down">▼ −{euroMillions(-value)}</span>
}

export const button =
  'inline-flex cursor-pointer items-center justify-center gap-2 rounded-md border border-line px-3 py-2 text-sm hover:bg-raised disabled:cursor-default disabled:opacity-40'
export const primaryButton =
  'inline-flex cursor-pointer items-center justify-center gap-2 rounded-md bg-accent px-3 py-2 text-sm font-semibold text-ground hover:brightness-110 disabled:cursor-default disabled:opacity-40'

export function Panel({ title, note, action, children }: { title: string; note?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-lg border border-line bg-panel p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {action}
      </div>
      {children}
      {note && <p className="mt-3 text-xs text-soft">{note}</p>}
    </section>
  )
}

export function Stat({ label, children, sub }: { label: string; children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-soft">{label}</dt>
      <dd className="mt-0.5 text-xl font-semibold tabular-nums">{children}</dd>
      {sub && <dd className="text-xs text-soft tabular-nums">{sub}</dd>}
    </div>
  )
}

export function Toggle<K extends string>({ label, options, value, onChange }: {
  label: string; options: Record<K, string>; value: K; onChange: (key: K) => void
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded-md border border-line bg-ground p-0.5">
      {(Object.entries(options) as [K, string][]).map(([key, text]) => (
        <button key={key} type="button" aria-pressed={key === value} onClick={() => onChange(key)}
          className={`cursor-pointer rounded px-3 py-1 text-sm ${key === value ? 'bg-raised font-semibold' : 'text-soft hover:text-ink'}`}>
          {text}
        </button>
      ))}
    </div>
  )
}

export function Notice({ error, children }: { error?: string | null; children: ReactNode }) {
  return error
    ? <p role="alert" className="py-16 text-center text-sm text-down">{error}. Sayfayı yenileyip tekrar dene.</p>
    : <p className="py-16 text-center text-sm text-soft">{children}</p>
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
