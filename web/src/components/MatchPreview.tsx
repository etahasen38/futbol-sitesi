import { useMemo, useState } from 'react'
import { drawMatchCard } from '../card/cards'
import type { Index } from '../data'
import { decimal, fileSlug, integer, percent, power } from '../format'
import { msg } from '../i18n'
import { insights, simulate, type Match } from '../matchPredictor'
import type { Forecast } from '../sim/match'
import { link } from '../router'
import { squadChanges } from '../sim/engine'
import type { SquadChange } from '../sim/strength'
import type { Player, Team } from '../types'
import { DownloadButton } from './DownloadButton'
import { GoalsPanel, ScoresPanel, ScorersPanel, ScriptPanel } from './MatchSimulation'
import { OutcomeBar } from './OutcomeBar'
import { LineDuel, MiniMap, StrengthChanges } from './Strength'
import { button, DeltaBadge, Panel, Toggle } from './ui'

export type Side = 'home' | 'away'
const SIDES = ['home', 'away'] as const

export interface Squads {
  /** On lig dışındaki takımda null */
  home: { team: Team; players: Player[] } | null
  away: { team: Team; players: Player[] } | null
}

export function insightTexts(match: Match, squads: Squads): string[] {
  const { home, away } = squads
  const lines = home && away
    ? insights(home.team.positional_strength, away.team.positional_strength)
      .map((x) => `${msg.match.edge(match[x.side].name, msg.match.areas[x.area], x.clear)} (${x.own} - ${x.other})`)
    : []
  if (lines.length >= 2) return lines
  if (home && away && lines.length === 0) lines.push(msg.match.balanced)
  const gap = Math.round(match.home.elo ?? 0) - Math.round(match.away.elo ?? 0)
  if (match.home.elo && match.away.elo) {
    lines.push(Math.abs(gap) < 20 ? msg.match.level : msg.match.stronger(match[gap > 0 ? 'home' : 'away'].name, power(Math.abs(gap))))
  }
  return lines
}

/** Üç ihtimal büyük sayılarla; `before` verilirse farkları rozetle yazılır. */
export function Chances({ match, forecast, before }: { match: Match; forecast: Forecast; before?: Forecast }) {
  const labels = { home: match.home.name, draw: msg.match.draw, away: match.away.name }
  return (
    <div>
      <dl className="mb-3 grid grid-cols-3 gap-2">
        {(['home', 'draw', 'away'] as const).map((k, i) => (
          <div key={k} title={msg.match[k]} className={`flex min-w-0 flex-col ${['', 'items-center text-center', 'items-end text-right'][i]}`}>
            <dt className="flex w-full flex-col text-xs text-soft">
              <span className="font-semibold text-ink">{msg.match.sign[k]}</span><span className="truncate">{labels[k]}</span>
            </dt>
            <dd className="text-2xl font-semibold tabular-nums sm:text-3xl">{percent(forecast[k])}</dd>
            {before && <dd className="mt-1"><DeltaBadge value={(forecast[k] - before[k]) * 100} good={k === 'draw' ? 0 : 1} /></dd>}
          </div>
        ))}
      </dl>
      <OutcomeBar chances={forecast} tall />
    </div>
  )
}

function KeyPlayers({ name, squad }: { name: string; squad: Squads[Side] }) {
  const best = useMemo(() => [...(squad?.players ?? [])].sort((a, b) => b.impact_elo - a.impact_elo).slice(0, 3), [squad])
  return (
    <div className="min-w-0">
      <h3 className="mb-1 truncate text-sm font-semibold">{name}</h3>
      {best.length === 0 ? <p className="py-2 text-sm text-soft">{msg.match.noTeamLineup}</p> : (
        <ol className="divide-y divide-line">
          {best.map((p) => (
            <li key={p.id}>
              <a href={link.player(p.id)} className="-mx-2 flex min-h-12 items-center gap-3 rounded-md px-2 py-2 text-sm hover:bg-raised">
                <span title={msg.positions[p.primary_position]} className="w-9 rounded-md bg-raised py-1 text-center text-xs font-semibold">{p.primary_position}{p.position_estimated && '?'}</span>
                <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                <span className="text-right">
                  <span className="block font-semibold tabular-nums">{decimal(p.impact_elo)}</span>
                  <span className="block text-[0.6875rem] text-soft">{msg.metric.impact}</span>
                </span>
              </a>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

function SquadSwitches({ squad, out, onToggle }: { squad: Squads[Side]; out: Set<string>; onToggle: (id: string) => void }) {
  const players = useMemo(() => [...(squad?.players ?? [])].sort((a, b) => b.impact_elo - a.impact_elo), [squad])
  if (!squad) return <p className="rounded-xl border border-dashed border-line px-4 py-4 text-sm text-soft">{msg.match.whatIfOutside}</p>
  return (
    <ul className="relative max-h-80 divide-y divide-line overflow-y-auto rounded-xl border border-line">
      {players.map((p) => (
        <li key={p.id}>
          <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-raised">
            <input type="checkbox" role="switch" checked={!out.has(p.id)} aria-label={msg.whatIf.inSquad(p.name)} onChange={() => onToggle(p.id)} className="peer sr-only" />
            <span aria-hidden="true"
              className="relative h-5 w-9 shrink-0 rounded-full bg-line transition-colors peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-ink after:transition-transform peer-checked:after:translate-x-4" />
            <span className={`min-w-0 flex-1 truncate font-medium ${out.has(p.id) ? 'text-soft line-through' : ''}`}>{p.name}</span>
            <span className="text-xs text-soft">{p.primary_position}</span>
            <span className="w-10 text-right tabular-nums">{decimal(p.impact_elo)}</span>
          </label>
        </li>
      ))}
    </ul>
  )
}

function MatchWhatIf({ match, squads, base, scenario, changes, removed, onRemoved }: {
  match: Match; squads: Squads; base: Forecast; scenario: Forecast; changes: Map<string, SquadChange>; removed: string[]; onRemoved: (ids: string[]) => void
}) {
  const [side, setSide] = useState<Side>(squads.home ? 'home' : 'away')
  const out = useMemo(() => new Set(removed), [removed])
  const toggle = (id: string) => onRemoved(out.has(id) ? removed.filter((x) => x !== id) : [...removed, id])
  return (
    <Panel title={msg.match.whatIf} note={msg.match.whatIfNote}
      action={<button type="button" disabled={out.size === 0} onClick={() => onRemoved([])} className={button}>{msg.whatIf.reset}</button>}>
      <div aria-live="polite" className="sticky top-14 z-10 -mx-4 mb-4 border-b border-line bg-panel px-4 pb-4 sm:-mx-5 sm:px-5 md:static md:border-0 md:pb-0">
        <Chances match={match} forecast={scenario} before={out.size ? base : undefined} />
        {out.size === 0 && <p className="mt-3 text-sm text-soft">{msg.match.whatIfHint}</p>}
      </div>
      <div className="mb-3 md:hidden">
        <Toggle label={msg.match.side} value={side} onChange={setSide} options={{ home: match.home.name, away: match.away.name }} />
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        {SIDES.map((s) => {
          const strength = changes.get(match[s].id)?.strength
          return (
            <div key={s} className={`min-w-0 space-y-2 ${s === side ? '' : 'max-md:hidden'}`}>
              <h3 className="text-sm font-semibold max-md:hidden">{match[s].name}</h3>
              <SquadSwitches squad={squads[s]} out={out} onToggle={toggle} />
              {strength && <StrengthChanges {...strength} />}
            </div>
          )
        })}
      </div>
    </Panel>
  )
}

/** Maç sayfasının ve Maç Simülatörü'nün ortak gövdesi. Bütün sonuçlar `removed` oyuncuları olmadan hesaplanır. */
export function MatchPreview({ match, forecast, squads, removed, competition, index, onRemoved }: {
  match: Match; /** Kadro değişikliği olmadan */ forecast: Forecast; squads: Squads; removed: string[]; competition: string; index: Index; onRemoved: (ids: string[]) => void
}) {
  const { home, away } = squads
  const changes = useMemo(() => {
    const known = SIDES.flatMap((s) => squads[s] ?? [])
    return squadChanges(known.flatMap((s) => s.players), { removedPlayerIds: removed, transferredPlayers: [] }, known.map((s) => s.team))
  }, [squads, removed])
  const sim = useMemo(() => simulate(match, { home: squads.home?.players ?? null, away: squads.away?.players ?? null },
    { home: changes.get(match.home.id)?.change, away: changes.get(match.away.id)?.change }, new Set(removed))!, [match, squads, changes, removed])
  const names = useMemo(() => new Map(SIDES.flatMap((s) => squads[s]?.players.map((p) => [p.id, p.name] as const) ?? [])), [squads])
  const now = (s: Side) => changes.get(match[s].id)?.strength?.after ?? squads[s]?.team.positional_strength ?? null
  const [homeNow, awayNow] = [now('home'), now('away')]
  const texts = insightTexts(match, squads)
  const known = home && away ? { home: home.team.positional_strength, away: away.team.positional_strength } : null
  return (
    <div className="space-y-6">
      <Panel title={msg.match.chances} note={`${msg.match.simulated(integer(sim.iterations))} ${msg.match.chancesNote} ${msg.match.estimate}`}
        action={<DownloadButton disabled={removed.length > 0} fileName={fileSlug(match.home.name, match.away.name)}
          draw={(format) => drawMatchCard({ format, match, forecast, strength: known, insights: texts, competition, updated: index.lastUpdated })} />}>
        {removed.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-raised px-4 py-2 text-sm">
            <p>{msg.match.withoutPlayers(removed.map((id) => names.get(id)).join(', '))}</p>
            <button type="button" onClick={() => onRemoved([])} className={button}>{msg.whatIf.reset}</button>
          </div>
        )}
        <Chances match={match} forecast={sim} before={removed.length ? forecast : undefined} />
      </Panel>
      <div className="grid items-start gap-6 md:grid-cols-2">
        <ScoresPanel forecast={sim} />
        <GoalsPanel match={match} forecast={sim} />
      </div>
      <ScriptPanel match={match} sim={sim} strength={homeNow && awayNow ? { home: homeNow, away: awayNow } : null} />
      {(home || away) && <ScorersPanel match={match} sim={sim} names={names} />}
      <Panel title={msg.match.comparison} note={known ? msg.match.comparisonNote : undefined}>
        <h3 className="sr-only">{msg.match.insights}</h3>
        <ul className="mb-5 space-y-2 text-sm">
          {texts.map((t) => <li key={t} className="border-l-2 border-accent pl-3">{t}</li>)}
        </ul>
        {known ? (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:items-center">
            <div>
              <p className="mb-3 flex justify-between gap-4 text-sm font-semibold">
                <span className="flex min-w-0 items-center gap-2"><span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-first" /><span className="truncate">{match.home.name}</span></span>
                <span className="flex min-w-0 items-center gap-2"><span className="truncate">{match.away.name}</span><span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-second" /></span>
              </p>
              <LineDuel {...known} />
            </div>
            <div className="grid grid-cols-2 gap-3 sm:gap-6">
              <MiniMap strength={known.home} team={match.home.name} />
              <MiniMap strength={known.away} team={match.away.name} />
            </div>
          </div>
        ) : SIDES.filter((s) => !squads[s]).map((s) => <p key={s} className="text-sm text-soft">{msg.match.noComparison(match[s].name)}</p>)}
      </Panel>
      {(home || away) && <>
        <Panel title={msg.match.keyPlayers} note={msg.match.keyPlayersNote}>
          <div className="grid gap-6 sm:grid-cols-2">
            {SIDES.map((s) => <KeyPlayers key={s} name={match[s].name} squad={squads[s]} />)}
          </div>
        </Panel>
        <MatchWhatIf match={match} squads={squads} base={forecast} scenario={sim} changes={changes} removed={removed} onRemoved={onRemoved} />
      </>}
    </div>
  )
}
