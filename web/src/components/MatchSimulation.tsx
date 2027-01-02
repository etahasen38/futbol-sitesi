import type { ReactNode } from 'react'
import { percent, percentShort, ratio } from '../format'
import { msg } from '../i18n'
import { matchups, type Match, type Matchup } from '../matchPredictor'
import { link } from '../router'
import { GOAL_LINES, MARGINS, type Forecast, type MatchSimulation, type PlayerChance } from '../sim/match'
import type { PositionalStrength } from '../types'
import type { Side } from './MatchPreview'
import { Panel, Stat } from './ui'

const SIDES = ['home', 'away'] as const

/** En olası altı skor; çubuklar en olası skora göre uzar. */
export function ScoresPanel({ forecast }: { forecast: Forecast }) {
  const most = forecast.scores[0]!.prob
  return (
    <Panel title={msg.match.scores}>
      <ol className="space-y-3 text-sm">
        {forecast.scores.map((s) => (
          <li key={`${s.home}-${s.away}`} className="grid grid-cols-[3rem_minmax(0,1fr)_3.5rem] items-center gap-3 tabular-nums">
            <span className="text-base font-semibold whitespace-nowrap">{s.home} - {s.away}</span>
            <span aria-hidden="true" className="h-2 rounded-full bg-ink/10"><span className="block h-2 rounded-full bg-accent" style={{ width: `${(s.prob / most) * 100}%` }} /></span>
            <span className="text-right">{percent(s.prob)}</span>
          </li>
        ))}
      </ol>
    </Panel>
  )
}

/** İki seçenekli ihtimal: solda ve sağda yüzdesi, arada payları */
function Split({ label, left, right, value }: { label: string; left: string; right: string; /** Sağdakinin ihtimali */ value: number }) {
  const side = (name: string, p: number, end?: boolean) => (
    <span className={`whitespace-nowrap ${end ? 'text-right' : ''} ${p >= 0.5 ? 'font-semibold' : 'text-soft'}`}>{name} <span className="tabular-nums">{percentShort(p)}</span></span>
  )
  return (
    <div>
      <dt className="text-center text-xs text-soft">{label}</dt>
      <dd className="mt-0.5 grid grid-cols-[5rem_minmax(0,1fr)_5rem] items-center gap-2 text-sm">
        {side(left, 1 - value)}
        <span aria-hidden="true" className="flex h-2 gap-0.5 overflow-hidden rounded-full">
          <span className="bg-soft/50" style={{ width: `${(1 - value) * 100}%` }} /><span className="flex-1 bg-accent" />
        </span>
        {side(right, value, true)}
      </dd>
    </div>
  )
}

export function GoalsPanel({ match, forecast }: { match: Match; forecast: Forecast }) {
  return (
    <Panel title={msg.match.goalsPanel} note={msg.match.xgNote}>
      <h3 className="mb-2 text-xs text-soft">{msg.match.expectedShort}</h3>
      <dl className="grid grid-cols-2 gap-4">
        {SIDES.map((s) => <Stat key={s} label={match[s].name}>{ratio(forecast.goals[s])}</Stat>)}
      </dl>
      <dl className="mt-5 space-y-3">
        {GOAL_LINES.map((line, i) => <Split key={line} label={msg.match.line(String(line))} left={msg.match.under} right={msg.match.overSide} value={forecast.over[i]!} />)}
        <Split label={msg.match.bothTeams} left={msg.match.no} right={msg.match.yes} value={forecast.bothScore} />
      </dl>
      <h3 className="mt-5 mb-2 text-xs text-soft">{msg.match.cleanSheet}</h3>
      <dl className="grid grid-cols-2 gap-4">
        {SIDES.map((s) => <Stat key={s} label={match[s].name}>{percentShort(forecast.cleanSheet[s])}</Stat>)}
      </dl>
    </Panel>
  )
}

function Duel({ duel, match }: { duel: Matchup; match: Match }) {
  const labels = msg.match.matchup[duel.key]
  const text = (score: number | null) => score ?? '—'
  const strong = (side: Side) => (duel.winner && duel.winner !== side ? 'text-soft' : 'font-semibold')
  return (
    <li>
      <p className="flex justify-between gap-3 text-xs text-soft">
        <span>{labels[0]}</span><span className="text-right">{labels[1]}</span>
      </p>
      <p className="flex items-center gap-2 text-lg tabular-nums">
        <span className={`w-7 ${strong('home')}`}><span className="sr-only">{match.home.name} {labels[0]}: </span>{text(duel.home)}</span>
        <span aria-hidden="true" className="flex h-2 flex-1 justify-end rounded-full bg-ink/10"><span className={`rounded-full bg-first ${duel.winner === 'away' ? 'opacity-50' : ''}`} style={{ width: `${duel.home ?? 0}%` }} /></span>
        <span aria-hidden="true" className="flex h-2 flex-1 rounded-full bg-ink/10"><span className={`rounded-full bg-second ${duel.winner === 'home' ? 'opacity-50' : ''}`} style={{ width: `${duel.away ?? 0}%` }} /></span>
        <span className={`w-7 text-right ${strong('away')}`}><span className="sr-only">{match.away.name} {labels[1]}: </span>{text(duel.away)}</span>
      </p>
      <p className="text-center text-xs">{duel.winner ? msg.match.matchupEdge(match[duel.winner].name, duel.clear) : <span className="text-soft">{msg.match.matchupEven}</span>}</p>
    </li>
  )
}

const MARGIN_COLORS = { home2: 'bg-first', home1: 'bg-first/60', draw: 'bg-soft/50', away1: 'bg-second/60', away2: 'bg-second' }

function Bars({ rows }: { rows: { key: string; label: string; value: number; color: string }[] }) {
  const most = Math.max(...rows.map((r) => r.value))
  return (
    <dl className="space-y-2.5 text-sm">
      {rows.map((r) => (
        <div key={r.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_3rem] items-center gap-3">
          <dt className="leading-tight break-words">{r.label}</dt>
          <dd aria-hidden="true" className="h-2 rounded-full bg-ink/10"><span className={`block h-2 rounded-full ${r.color}`} style={{ width: `${(r.value / most) * 100}%` }} /></dd>
          <dd className="text-right font-semibold tabular-nums">{percentShort(r.value)}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Hatların eşleşmesi, galibiyet farkı ve ilk gol */
export function ScriptPanel({ match, sim, strength }: { match: Match; sim: MatchSimulation; strength: { home: PositionalStrength; away: PositionalStrength } | null }) {
  const { home, away } = match
  return (
    <Panel title={msg.match.script} note={strength ? msg.match.duelsNote : undefined}>
      <div className={`grid gap-8 ${strength ? 'md:grid-cols-2' : ''}`}>
        {strength && (
          <div className="min-w-0">
            <h3 className="sr-only">{msg.match.duels}</h3>
            <p className="mb-4 flex justify-between gap-4 text-sm font-semibold">
              <span className="flex min-w-0 items-center gap-2"><span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-first" /><span className="truncate">{home.name}</span></span>
              <span className="flex min-w-0 items-center gap-2"><span className="truncate">{away.name}</span><span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-second" /></span>
            </p>
            <ul className="space-y-4">{matchups(strength.home, strength.away).map((d) => <Duel key={d.key} duel={d} match={match} />)}</ul>
          </div>
        )}
        <div className="min-w-0 space-y-7">
          <section>
            <h3 className="mb-3 text-sm font-semibold">{msg.match.margins}</h3>
            <Bars rows={MARGINS.map((key) => ({ key, label: msg.match.margin[key](home.name, away.name), value: sim.margins[key], color: MARGIN_COLORS[key] }))} />
          </section>
          <section>
            <h3 className="mb-3 text-sm font-semibold">{msg.match.firstGoal}</h3>
            <Bars rows={[
              { key: 'home', label: home.name, value: sim.firstGoal.home, color: 'bg-first' },
              { key: 'away', label: away.name, value: sim.firstGoal.away, color: 'bg-second' },
              { key: 'none', label: msg.match.noGoal, value: sim.firstGoal.none, color: 'bg-soft/50' },
            ]} />
          </section>
        </div>
      </div>
    </Panel>
  )
}

function Candidates({ title, chances, by, nameOf }: { title: string; chances: PlayerChance[]; by: 'goal' | 'assist'; nameOf: (id: string) => ReactNode }) {
  const best = [...chances].sort((a, b) => b[by] - a[by]).slice(0, 3)
  return (
    <section className="min-w-0">
      <h4 className="text-xs text-soft">{title}</h4>
      <ol>
        {best.map((p) => (
          <li key={p.id}>
            <a href={link.player(p.id)} className="-mx-2 flex min-h-11 items-center justify-between gap-3 rounded-md px-2 text-sm hover:bg-raised">
              <span className="min-w-0 truncate font-medium">{nameOf(p.id)}</span>
              <span className="font-semibold tabular-nums">{percentShort(p[by])}</span>
            </a>
          </li>
        ))}
      </ol>
    </section>
  )
}

export function ScorersPanel({ match, sim, names }: { match: Match; sim: MatchSimulation; names: ReadonlyMap<string, string> }) {
  const nameOf = (id: string) => names.get(id) ?? id
  return (
    <Panel title={msg.match.scorers} note={msg.match.scorersNote}>
      <div className="grid gap-6 md:grid-cols-2 md:gap-10">
        {SIDES.map((s) => {
          const chances = sim.players[s]
          return (
            <div key={s} className="min-w-0">
              <h3 className="mb-2 truncate text-sm font-semibold">{match[s].name}</h3>
              {chances ? (
                <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
                  <Candidates title={msg.match.toScore} chances={chances} by="goal" nameOf={nameOf} />
                  <Candidates title={msg.match.toAssist} chances={chances} by="assist" nameOf={nameOf} />
                </div>
              ) : <p className="py-2 text-sm text-soft">{msg.match.noTeamLineup}</p>}
            </div>
          )
        })}
      </div>
    </Panel>
  )
}
