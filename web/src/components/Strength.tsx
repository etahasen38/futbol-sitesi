import { useState } from 'react'
import { lower } from '../format'
import { msg } from '../i18n'
import { LINE_POSITIONS, PITCH_SPOTS } from '../leagues'
import { link } from '../router'
import { links, scoreChange, tone, TONES } from '../strength'
import { LINES, POSITIONS, type Position, type PositionalStrength, type Score } from '../types'
import { PitchField } from './PitchField'
import { DeltaBadge, tapLink } from './ui'

const text = (score: Score) => (score === null ? '—' : String(Math.round(score)))
const colorOf = (score: Score) => tone(score)?.color ?? 'var(--color-soft)'

/** Tablodaki küçük skor kutusu */
export function ScoreChip({ score, label }: { score: Score; label?: string }) {
  const color = colorOf(score)
  return (
    <span title={label} className="inline-block min-w-8 rounded px-1.5 py-0.5 text-center text-xs font-semibold tabular-nums"
      style={{ color, background: `color-mix(in srgb, ${color} 16%, transparent)` }}>
      {label && <span className="sr-only">{label}: </span>}{text(score)}
    </span>
  )
}

export function LineChips({ lines }: { lines: PositionalStrength['lines'] }) {
  return <span className="inline-flex gap-1">{LINES.map((l) => <ScoreChip key={l} score={lines[l]} label={msg.lines[l]} />)}</span>
}

/** Dört ana hattın skoru; `previous` verilirse senaryonun getirdiği değişim de görünür. */
export function LineCards({ strength, previous }: { strength: PositionalStrength; previous?: PositionalStrength }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {LINES.map((line) => {
        const score = strength.lines[line]
        const change = previous ? scoreChange(previous.lines[line], score) : 0
        const color = colorOf(score)
        return (
          <div key={line} className="min-w-0 rounded-lg px-3 py-2.5" style={{ background: `color-mix(in srgb, ${color} 12%, transparent)` }}>
            <dt className="flex items-baseline justify-between gap-2 text-xs">
              <span className="font-semibold">{line}</span><span className="truncate text-soft">{msg.lines[line]}</span>
            </dt>
            <dd className="mt-1 flex items-center gap-2">
              <span className="text-3xl font-semibold tabular-nums" style={{ color }}>{text(score)}</span>
              {change !== 0 && <DeltaBadge value={change} whole />}
            </dd>
            <dd aria-hidden="true" className="mt-2 h-1 rounded-full bg-ink/10">
              <div className="h-1 rounded-full transition-[width]" style={{ width: `${score ?? 0}%`, background: color }} />
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

export interface PositionPeople {
  label: string
  players: { id: string; name: string }[]
}

function Detail({ position, strength, previous, people, weak, strong }: {
  position: Position; strength: PositionalStrength; previous?: PositionalStrength
  people?: PositionPeople[]; weak: boolean; strong: boolean
}) {
  const now = strength.positions[position]
  const before = previous?.positions[position]
  const change = before ? scoreChange(before.score, now.score) : 0
  const bars: [string, Score][] = [[msg.strength.starters, now.starters], [msg.strength.firstReserve, now.depth]]
  return (
    <div aria-live="polite" className="rounded-lg border border-line bg-raised p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold">{msg.positions[position]}</h3>
          <p className="text-xs text-soft">
            {now.score === null ? msg.strength.noData : now.slots === 0 ? msg.strength.unused
              : [msg.strength.level(msg.tone[tone(now.score)!.name]), strong && msg.strength.strongLink, weak && msg.strength.weakLink].filter(Boolean).join(', ')}
          </p>
        </div>
        <p className="flex items-center gap-2 text-3xl font-semibold tabular-nums" style={{ color: colorOf(now.score) }}>
          {change !== 0 && <DeltaBadge value={change} whole />}{text(now.score)}
        </p>
      </div>
      {now.score !== null && (
        <dl className="mt-3 space-y-2 text-xs">
          {bars.map(([label, score]) => (
            <div key={label} className="grid grid-cols-[5.5rem_minmax(0,1fr)_1.5rem] items-center gap-2">
              <dt className="text-soft">{label}</dt>
              <dd aria-hidden="true" className="h-1.5 rounded-full bg-line">
                <div className="h-1.5 rounded-full" style={{ width: `${score ?? 0}%`, background: colorOf(score) }} />
              </dd>
              <dd className="text-right font-semibold tabular-nums">{text(score)}</dd>
            </div>
          ))}
        </dl>
      )}
      {people?.filter((g) => g.players.length > 0).map((g) => (
        <p key={g.label} className="mt-3 text-sm">
          <span className="block text-xs text-soft">{g.label}</span>
          {g.players.map((p, i) => (
            <span key={p.id}>{i > 0 && ', '}<a href={link.player(p.id)} className={tapLink}>{p.name}</a></span>
          ))}
        </p>
      ))}
    </div>
  )
}

/** Sahada on mevkinin skoru. Mevkiye dokununca ayrıntısı yanında açılır. */
export function StrengthMap({ strength, previous, people }: {
  strength: PositionalStrength; previous?: PositionalStrength; people?: (position: Position) => PositionPeople[]
}) {
  const { strong, weak } = links(strength)
  const [picked, setPicked] = useState<Position | null>(null)
  const changed = previous ? POSITIONS.filter((p) => scoreChange(previous.positions[p].score, strength.positions[p].score) !== 0) : []
  // Seçim yapılmadıysa en çok değişen, değişiklik yoksa en zayıf mevki açıktır.
  const size = (p: Position) => Math.abs(scoreChange(previous!.positions[p].score, strength.positions[p].score))
  const selected = picked ?? [...changed].sort((a, b) => size(b) - size(a))[0] ?? weak[0] ?? 'GK'
  const names = (list: Position[]) => list.map((p) => msg.positions[p]).join(` ${msg.and} `)
  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
      <div className="relative mx-auto w-full max-w-80">
        <PitchField />
        {POSITIONS.map((p) => {
          const { score, slots } = strength.positions[p]
          const { x, y } = PITCH_SPOTS[p]
          const change = previous ? scoreChange(previous.positions[p].score, score) : 0
          const note = strong.includes(p) ? msg.strength.strong : weak.includes(p) ? msg.strength.weak : ''
          const color = colorOf(score)
          return (
            <button key={p} type="button" aria-pressed={p === selected} onClick={() => setPicked(p)}
              aria-label={`${msg.positions[p]}: ${score === null ? msg.strength.none : Math.round(score)}${note && `, ${note}`}${change ? `, ${msg.strength.change(change)}` : ''}`}
              className={`absolute flex size-12 -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center justify-center rounded-full border-2 leading-none transition-transform hover:scale-110 ${p === selected ? 'scale-110 ring-2 ring-ink' : ''} ${slots === 0 || score === null ? 'opacity-60' : ''}`}
              style={{ left: `${x}%`, top: `${y}%`, borderColor: color, borderStyle: weak.includes(p) ? 'dashed' : 'solid',
                background: strong.includes(p) ? color : 'var(--color-ground)', color: strong.includes(p) ? 'var(--color-ground)' : 'var(--color-ink)' }}>
              <span className="text-base font-bold tabular-nums">{text(score)}</span>
              <span className="mt-0.5 text-[0.625rem] font-semibold opacity-80">{p}</span>
              {change !== 0 && (
                <span className={`absolute -top-2 -right-3 rounded px-1 py-0.5 text-[0.6875rem] font-bold tabular-nums text-ground ${change > 0 ? 'bg-up' : 'bg-down'}`}>
                  {change > 0 ? '+' : '−'}{Math.abs(change)}
                </span>
              )}
            </button>
          )
        })}
      </div>
      <div className="min-w-0 space-y-4">
        <Detail position={selected} strength={strength} previous={previous} people={people?.(selected)}
          strong={strong.includes(selected)} weak={weak.includes(selected)} />
        {strong.length > 0 && (
          <dl className="space-y-2 text-sm">
            <div className="flex items-center gap-2.5">
              <dt className="flex items-center gap-2 whitespace-nowrap text-soft"><span aria-hidden="true" className="size-3 rounded-full bg-ink" />{msg.strength.strong}</dt>
              <dd>{names(strong)}</dd>
            </div>
            <div className="flex items-center gap-2.5">
              <dt className="flex items-center gap-2 whitespace-nowrap text-soft"><span aria-hidden="true" className="size-3 rounded-full border-2 border-dashed border-ink" />{msg.strength.weak}</dt>
              <dd>{names(weak)}</dd>
            </div>
          </dl>
        )}
        <ul aria-label={msg.strength.scale} className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-soft">
          {[...TONES].reverse().map((t) => (
            <li key={t.name} className="flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2 rounded-full" style={{ background: t.color }} />{msg.tone[t.name]} {t.min > 0 ? `${t.min}+` : ''}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

/** Yan yana iki takım için küçük harita: dokunulmaz, on skor ekran okuyucuya da okunur. */
export function MiniMap({ strength, team }: { strength: PositionalStrength; team: string }) {
  return (
    <figure className="mx-auto w-full max-w-64 min-w-0">
      <figcaption className="mb-2 truncate text-center text-sm font-semibold">{team}</figcaption>
      <div className="relative">
        <PitchField label={`${team}: ${POSITIONS.map((p) => `${msg.positions[p]} ${text(strength.positions[p].score)}`).join(', ')}`} />
        {POSITIONS.map((p) => {
          const { score, slots } = strength.positions[p]
          const { x, y } = PITCH_SPOTS[p]
          return (
            <span key={p} aria-hidden="true" title={msg.positions[p]}
              className={`absolute flex size-7 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full border-2 bg-ground leading-none sm:size-11 ${slots === 0 || score === null ? 'opacity-50' : ''}`}
              style={{ left: `${x}%`, top: `${y}%`, borderColor: colorOf(score) }}>
              <span className="text-xs font-bold tabular-nums sm:text-sm">{text(score)}</span>
              <span className="text-[0.5625rem] font-semibold opacity-80 max-sm:hidden">{p}</span>
            </span>
          )
        })}
      </div>
    </figure>
  )
}

/** İki takımın dört hattı, ortadan iki yana uzanan çubuklarla */
export function LineDuel({ home, away }: { home: PositionalStrength; away: PositionalStrength }) {
  return (
    <dl className="space-y-3">
      {LINES.map((line) => {
        // Eşitlik ekrandaki tam sayılara göredir.
        const [a, b] = [home, away].map(({ lines }) => (lines[line] === null ? null : Math.round(lines[line]))) as [Score, Score]
        const bar = (score: Score, other: Score, color: string, right?: boolean) => (
          <span aria-hidden="true" className={`flex h-2 flex-1 rounded-full bg-ink/10 ${right ? '' : 'justify-end'}`}>
            <span className={`rounded-full ${color} ${(score ?? 0) < (other ?? 0) ? 'opacity-50' : ''}`} style={{ width: `${score ?? 0}%` }} />
          </span>
        )
        const number = (score: Score, other: Score) => `w-7 text-lg tabular-nums ${(score ?? 0) >= (other ?? 0) ? 'font-semibold' : 'text-soft'}`
        return (
          <div key={line}>
            <dt className="text-center text-xs text-soft">{msg.lines[line]}</dt>
            <dd className="flex items-center gap-2">
              <span className={number(a, b)}>{text(a)}</span>
              {bar(a, b, 'bg-first')}{bar(b, a, 'bg-second', true)}
              <span className={`text-right ${number(b, a)}`}>{text(b)}</span>
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

/** Senaryonun değiştirdiği mevkiler ve bağlı hatları: "Stoper 63 → 54 (Savunma 61 → 58)" */
export function StrengthChanges({ before, after }: { before: PositionalStrength; after: PositionalStrength }) {
  const moved = POSITIONS.filter((p) => scoreChange(before.positions[p].score, after.positions[p].score) !== 0)
  const arrow = (a: Score, b: Score) => (
    <span className="tabular-nums">{text(a)} → <span className={(b ?? 0) > (a ?? 0) ? 'font-semibold text-up' : (b ?? 0) < (a ?? 0) ? 'font-semibold text-down' : ''}>{text(b)}</span></span>
  )
  if (moved.length === 0) return <p className="text-xs text-soft">{msg.strength.unchanged}</p>
  return (
    <ul className="space-y-0.5 text-xs">
      {moved.map((p) => {
        const line = LINES.find((l) => LINE_POSITIONS[l].includes(p))!
        return (
          <li key={p}>
            {msg.positions[p]} {arrow(before.positions[p].score, after.positions[p].score)}
            {line !== 'GK' && <span className="text-soft"> ({msg.strength.line(lower(msg.lines[line]))} {arrow(before.lines[line], after.lines[line])})</span>}
          </li>
        )
      })}
    </ul>
  )
}
