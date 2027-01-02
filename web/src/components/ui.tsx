import type { ReactNode } from 'react'
import { decimal, euroMillions, percent, percentShort, signed, signedPercent } from '../format'
import { msg } from '../i18n'
import type { Sort } from '../useSort'

export const field =
  'rounded-md border border-line bg-panel px-3 py-2 text-sm text-ink placeholder:text-soft max-md:min-h-11 max-md:text-base'
export const cell = 'px-2 py-3 text-right tabular-nums whitespace-nowrap sm:px-3'
/** Kalan genişliği alır, tablo yana kaymaz. Sığmayan ad telefonda alt satıra iner, geniş ekranda … ile kesilir. */
export const nameCell = 'w-full max-w-0 px-2 py-1.5 text-left font-medium max-sm:break-words sm:truncate sm:px-3 sm:py-3'
/** Metin içindeki bağlantı; telefonda dokunma alanı satırı yükseltmeden 44px'e çıkar. */
export const tapLink = "hover:underline max-md:relative max-md:after:absolute max-md:after:inset-x-0 max-md:after:-inset-y-3.5 max-md:after:content-['']"
export const headCell = 'px-2 py-3 text-xs font-medium text-soft sm:px-3 sm:whitespace-nowrap'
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
      className={`px-2 py-3 text-xs font-medium whitespace-nowrap max-sm:py-0 sm:px-3 ${left ? 'text-left' : 'text-right'} ${className}`}>
      <button type="button" title={title} onClick={() => sort.toggle(column)}
        className={`cursor-pointer hover:text-ink max-sm:min-h-11 ${left ? 'text-left' : 'text-right'} ${active ? 'text-ink' : 'text-soft'}`}>
        {children}
        <span aria-hidden="true" className={`ml-1 inline-block w-2 ${active ? '' : 'invisible max-sm:hidden'}`}>
          {sort.descending ? '↓' : '↑'}
        </span>
      </button>
    </th>
  )
}

/** Güç İndeksi değişimi. Renk tek başına bilgi taşımaz; ok ve işaret de vardır. */
export function Change({ value }: { value: number | null }) {
  const text = value === null ? null : signed(value)
  if (!text) return <span className="text-soft">{value === null ? '—' : decimal(0)}</span>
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
  'inline-flex cursor-pointer items-center justify-center gap-2 rounded-md text-center border border-line px-3 py-2 text-sm hover:bg-raised max-md:min-h-11 disabled:cursor-default disabled:opacity-40'
export const primaryButton =
  'inline-flex cursor-pointer items-center justify-center gap-2 rounded-md text-center bg-accent px-3 py-2 text-sm font-semibold text-ground hover:brightness-110 max-md:min-h-11 disabled:cursor-default disabled:opacity-40'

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

export function Toggle<K extends string>({ label, options, value, onChange, fill }: {
  label: string; options: Record<K, string>; value: K; onChange: (key: K) => void; /** Genişliği eşit böler, uzun yazı alt satıra iner */ fill?: boolean
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded-md border border-line bg-ground p-0.5">
      {(Object.entries(options) as [K, string][]).map(([key, text]) => (
        <button key={key} type="button" aria-pressed={key === value} onClick={() => onChange(key)}
          className={`cursor-pointer rounded px-3 py-1 text-sm max-md:min-h-11 ${fill ? 'min-w-0 flex-1 px-2!' : ''} ${key === value ? 'bg-raised font-semibold' : 'text-soft hover:text-ink'}`}>
          {text}
        </button>
      ))}
    </div>
  )
}

/** Sayfanın görünümleri arasında geçiş; her görünümün kendi adresi vardır. */
export function SubTabs({ label, tabs }: { label: string; tabs: { name: string; /** Telefonda */ short?: string; href: string; active: boolean }[] }) {
  return (
    <nav aria-label={label} className="flex gap-x-6 border-b border-line max-sm:gap-x-4">
      {tabs.map((t) => (
        <a key={t.href} href={t.href} aria-current={t.active ? 'page' : undefined}
          className={`flex items-center border-b-2 pb-2 text-sm max-md:min-h-11 ${t.active ? 'border-accent font-semibold' : 'border-transparent text-soft hover:text-ink'}`}>
          {t.short ? <><span className="sm:hidden">{t.short}</span><span className="max-sm:hidden">{t.name}</span></> : t.name}
        </a>
      ))}
    </nav>
  )
}

export function Notice({ error, children }: { error?: string | null; children: ReactNode }) {
  return error
    ? <p role="alert" className="py-16 text-center text-sm text-down">{error}. {msg.site.retry}</p>
    : <p className="py-16 text-center text-sm text-soft">{children}</p>
}

/** Senaryo farkı rozeti. `good` 0 ise artış da düşüş de renksizdir. */
export function DeltaBadge({ value, good = 1, whole }: { value: number; good?: 1 | -1 | 0; whole?: boolean }) {
  const text = signed(value)?.replace(whole ? /[.,]\d$/ : '', '')
  if (!text) return <span className="text-xs text-soft">0</span>
  const style = good === 0 ? 'bg-line text-ink' : value * good > 0 ? 'bg-up/15 text-up' : 'bg-down/15 text-down'
  return <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-semibold tabular-nums ${style}`}>{text}</span>
}

const badge = (value: number) => `inline-block rounded px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap tabular-nums ${value > 0 ? 'bg-up/15 text-up' : 'bg-down/15 text-down'}`

/** Piyasa değeri değişimi rozeti */
export function ValueBadge({ value }: { value: number }) {
  if (Math.abs(value) < 5_000) return <span className="text-xs text-soft">0</span>
  return <span className={badge(value)}>{value > 0 ? '+' : '−'}{euroMillions(Math.abs(value))}</span>
}

/** Olasılık değişimi rozeti, yüzde puanı */
export function ChanceBadge({ value }: { value: number }) {
  const text = signedPercent(value)
  return text ? <span className={badge(value)}>{text}</span> : <span className="text-xs text-soft">0</span>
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
    <ul className="grid gap-3 max-sm:gap-0 max-sm:divide-y max-sm:divide-line max-sm:rounded-xl max-sm:border max-sm:border-line max-sm:bg-panel sm:grid-cols-3">
      {items.map(({ label, name, href, value }) => (
        <li key={label} className="flex min-w-0 items-center justify-between gap-3 px-4 py-2.5 sm:items-end sm:rounded-xl sm:border sm:border-line sm:bg-panel sm:py-3">
          <div className="min-w-0">
            <p className="text-xs text-soft">{label}</p>
            <p className="mt-0.5 font-semibold sm:truncate">{href ? <a href={href} className={tapLink}>{name}</a> : name}</p>
          </div>
          <p className="text-xl font-semibold whitespace-nowrap tabular-nums">{value}</p>
        </li>
      ))}
    </ul>
  )
}
