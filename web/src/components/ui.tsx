import type { ReactNode } from 'react'
import { euroMillions, percent, percentShort, signed } from '../format'
import type { Sort } from '../useSort'

export const field =
  'rounded-md border border-line bg-panel px-3 py-2 text-sm text-ink placeholder:text-soft'
export const cell = 'px-2 py-3 text-right tabular-nums whitespace-nowrap sm:px-3'
/** Kalan genişliği alır; sığmayan ad … ile kesilir, tablo yana kaymaz. */
export const nameCell = 'w-full max-w-0 truncate px-2 py-3 text-left font-medium sm:px-3'
export const headCell = 'px-2 py-3 text-xs font-medium text-soft whitespace-nowrap sm:px-3'
/** Dar ekranda gizlenen sütunlar */
export const fromSm = 'max-sm:hidden'
export const fromLg = 'max-lg:hidden'

export function TableFrame({ children }: { children: ReactNode }) {
  return (
    <div className="relative overflow-x-auto rounded-xl border border-line bg-panel">
      <table className="w-full text-sm">{children}</table>
    </div>
  )
}

/** Olasılık hücresinin zemini: yüksek olasılık daha koyu. Sayı hücrede yazdığı için renk tek başına bilgi taşımaz. */
export const heat = (p: number, color = 'accent') =>
  ({ background: `color-mix(in srgb, var(--color-${color}) ${Math.round(Math.sqrt(p) * 45)}%, transparent)` })

interface SortHeaderProps<K extends string> {
  column: K
  sort: Sort<K>
  children: ReactNode
  title?: string
  left?: boolean
  className?: string
}

export function SortHeader<K extends string>({ column, sort, children, title, left, className = '' }: SortHeaderProps<K>) {
  const active = sort.key === column
  return (
    <th scope="col" aria-sort={active ? (sort.descending ? 'descending' : 'ascending') : 'none'}
      className={`px-2 py-3 text-xs font-medium whitespace-nowrap sm:px-3 ${left ? 'text-left' : 'text-right'} ${className}`}>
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

/** Güç İndeksi değişimi. Renk tek başına bilgi taşımaz; ok ve işaret de vardır. */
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
    <section className="min-w-0 rounded-xl border border-line bg-panel p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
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

/** Senaryo farkı rozeti. `good` 0 ise artış da düşüş de renksizdir. */
export function DeltaBadge({ value, good = 1, whole }: { value: number; good?: 1 | -1 | 0; whole?: boolean }) {
  const text = signed(value)?.replace(whole ? /,\d$/ : '', '')
  if (!text) return <span className="text-xs text-soft">0</span>
  const style = good === 0 ? 'bg-line text-ink' : value * good > 0 ? 'bg-up/15 text-up' : 'bg-down/15 text-down'
  return <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-semibold tabular-nums ${style}`}>{text}</span>
}

/** Olasılık; dar ekranda tam sayı */
export function Chance({ value }: { value: number }) {
  return <><span className="sm:hidden">{percentShort(value)}</span><span className="max-sm:hidden">{percent(value)}</span></>
}

/** Küçük bilgi etiketi */
export function Badge({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <span title={title} className="inline-block rounded-lg border border-line bg-raised px-2 py-0.5 text-[0.6875rem] leading-tight font-medium text-soft">
      {children}
    </span>
  )
}

/** Sayfanın başındaki öne çıkan sonuçlar */
export function Highlights({ items }: { items: { label: string; name: string; href?: string; value: ReactNode }[] }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-3">
      {items.map(({ label, name, href, value }) => (
        <li key={label} className="flex min-w-0 items-end justify-between gap-3 rounded-xl border border-line bg-panel px-4 py-3">
          <div className="min-w-0">
            <p className="text-xs text-soft">{label}</p>
            <p className="mt-0.5 truncate font-semibold">{href ? <a href={href} className="hover:underline">{name}</a> : name}</p>
          </div>
          <p className="text-xl font-semibold whitespace-nowrap tabular-nums">{value}</p>
        </li>
      ))}
    </ul>
  )
}
