import { useEffect, useMemo, useRef, useState } from 'react'
import { drawScenarioCard } from '../card/cards'
import { loadLeague, message, type Index } from '../data'
import { decimal, fileSlug, integer, percent } from '../format'
import { msg } from '../i18n'
import type { OutcomeColumn, OutcomeKey, OutcomeRow } from '../outcomes'
import { NO_CHANGES, scenarioTitle, type TeamSummary } from '../scenario'
import { DEFAULT_ITERATIONS, type Modifications, type ReplayRow } from '../sim/engine'
import type { ReplayView } from '../router'
import type { SimState } from '../sim/useSimulation'
import type { Player } from '../types'
import { LEAGUES } from '../leagues'
import { DownloadButton } from './DownloadButton'
import { ResultsTable } from './ResultsTable'
import { ReplayTiles, SeasonEndTable, ToDateTable } from './SeasonReplay'
import { SquadPanel, type ScenarioTeam, type TransferState } from './SquadPanel'
import { LineCards, StrengthChanges, StrengthMap } from './Strength'
import { DeltaBadge, Panel, SubTabs, Toggle } from './ui'

/** Simülasyon sayısı; ekranda yalnızca hassasiyet olarak anılır. */
export const PRECISION = { fast: DEFAULT_ITERATIONS, high: 10_000 }
export type Precision = keyof typeof PRECISION

interface Props<K extends OutcomeKey> {
  index: Index
  /** Lig ya da kupa adı; PNG kartında yazar */
  competition: string
  teams: ScenarioTeam[]
  /** Seçili takımın oyuncuları; ligi henüz inmediyse null */
  own: Player[] | null
  /** Senaryodaki oyuncular */
  involved: Player[]
  teamId: string
  onTeam: (teamId: string) => void
  mods: Modifications
  dropped: number
  onChange: (mods: Modifications) => void
  summary: TeamSummary[]
  outcomes: OutcomeColumn<K>[]
  sim: SimState<OutcomeRow<K>[]>
  precision: Precision
  onPrecision: (precision: Precision) => void
  /** Yalnızca ligde: sezonu ilk haftadan oynatma seçeneği */
  replay?: {
    league: string
    /** null: kalan maçlar simüle edilir */
    view: ReplayView | null
    href: (view: ReplayView) => string
    onView: (view: ReplayView | null) => void
    sim: SimState<ReplayRow[]>
    playedMatches: number
  }
}

/** Lig ve UEFA simülatörünün ortak ekranı: solda kadro, sağda sonuçlar. */
export function WhatIf<K extends OutcomeKey>({
  index, competition, teams, own, involved, teamId, onTeam, mods, dropped, onChange, summary, outcomes, sim, precision, onPrecision, replay,
}: Props<K>) {
  const view = replay?.view ?? null
  const { rows } = sim
  const { running, error } = view ? replay!.sim : sim
  const names = useMemo(() => new Map(teams.map((t) => [t.id, t.name])), [teams])
  const nameOf = (id: string) => names.get(id) ?? id
  const team = teams.find((t) => t.id === teamId)!
  const affected = summary.some((s) => names.has(s.teamId))
  const change = summary.find((s) => s.teamId === teamId)?.strength
  const result = rows?.find((r) => r.teamId === teamId)
  const replayRow = replay?.sim.rows?.find((r) => r.teamId === teamId)
  // Dar ekranda sonuçlar kadronun altında kalır; değişikliğin etkisi altta sabit bir özetle görünür.
  const results = useRef<HTMLElement>(null)
  const [below, setBelow] = useState(false)
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setBelow(!entry!.isIntersecting && entry!.boundingClientRect.top > 0), { rootMargin: '0px 0px -160px' })
    observer.observe(results.current!)
    return () => observer.disconnect()
  }, [])
  const [showMap, setShowMap] = useState(true)

  // Oyuncunun ligi senaryodan önce iner; yoksa sayfa yükleniyor ekranına döner, seçili takım ve kaydırma kaybolurdu.
  const [transfer, setTransfer] = useState<TransferState | null>(null)
  const latest = useRef(mods)
  latest.current = mods
  const alive = useRef(false)
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])
  const add = async (playerId: string, toTeamId: string) => {
    setTransfer({ playerId, toTeamId, error: null, done: false })
    let error: string | null = null
    try {
      await loadLeague(index.byId.get(playerId)!.league)
    } catch (e) {
      error = message(e)
    }
    if (!alive.current) return
    setTransfer({ playerId, toTeamId, error, done: !error })
    const now = latest.current
    if (error || now.transferredPlayers.some((t) => t.playerId === playerId)) return
    onChange({ ...now, transferredPlayers: [...now.transferredPlayers, { playerId, toTeamId }] })
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[19rem_minmax(0,1fr)]">
      <SquadPanel index={index} teams={teams} own={own} involved={involved} teamId={teamId} mods={mods} onTeam={onTeam}
        fills={summary.find((s) => s.teamId === teamId)?.fills ?? []} onFill={(fill) => onChange({ ...mods, fill })}
        onRemove={(id) => onChange({ ...mods, removedPlayerIds: [...mods.removedPlayerIds, id] })}
        onTransfer={(playerId, toTeamId) => void add(playerId, toTeamId)} transfer={transfer}
        onUndo={(id) => onChange({
          ...mods,
          removedPlayerIds: mods.removedPlayerIds.filter((x) => x !== id),
          transferredPlayers: mods.transferredPlayers.filter((x) => x.playerId !== id),
        })}
        onReset={() => onChange({ ...NO_CHANGES, fill: mods.fill })} />

      <section ref={results} aria-label={msg.whatIf.results} aria-busy={running} className="min-w-0 scroll-mt-20 space-y-5">
        {dropped > 0 && <p role="status" className="text-sm text-soft">{msg.whatIf.dropped(dropped)}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{affected ? scenarioTitle(mods, index) : msg.whatIf.start}</h2>
          <div className="flex flex-wrap items-center gap-3">
            <Toggle label={msg.whatIf.precision} options={{ fast: msg.whatIf.fast, high: msg.whatIf.high }} value={precision} onChange={onPrecision} />
            {!view && <DownloadButton disabled={!affected || running || !rows} fileName={fileSlug(msg.whatIf.fileName, competition, scenarioTitle(mods, index))}
              draw={(format) => drawScenarioCard({ format,
                title: scenarioTitle(mods, index), competition, summary, rows: rows!, outcomes, nameOf, updated: index.lastUpdated,
              })} />}
          </div>
        </div>

        {replay && (
          <div>
            <Toggle fill label={msg.replay.mode} options={{ remaining: msg.replay.remaining, start: msg.replay.start }} value={view ? 'start' : 'remaining'}
              onChange={(key) => replay.onView(key === 'start' ? view ?? 'today' : null)} />
            <p aria-live="polite" className="mt-2 text-xs leading-relaxed text-soft">{view ? msg.replay.startText(integer(PRECISION[precision])) : msg.replay.remainingText}</p>
          </div>
        )}

        {summary.length > 0 && (
          <ul aria-label={msg.whatIf.summary} className="grid gap-3 sm:grid-cols-2">
            {summary.map((s) => (
              <li key={s.teamId} className="min-w-0 rounded-xl border border-line bg-panel px-4 py-3 text-sm">
                <p className="font-semibold">{names.has(s.teamId)
                  ? <button type="button" onClick={() => onTeam(s.teamId)} className="cursor-pointer hover:underline max-md:min-h-11">{s.name}</button> : s.name}</p>
                <p className="mb-2 text-soft">{s.text}</p>
                {s.strength && <StrengthChanges {...s.strength} />}
              </li>
            ))}
          </ul>
        )}

        {error && <p role="alert" className="text-sm text-down">{msg.whatIf.failed(error)}</p>}
        {replay && view && <>
          <SubTabs label={msg.replay.views} tabs={(['today', 'season'] as const).map((v) => ({ name: msg.replay[v], href: replay.href(v), active: v === view }))} />
          <p className="text-sm text-soft">{view === 'today' ? msg.replay.todayText(replay.playedMatches) : msg.replay.seasonText}</p>
          {view === 'today' && replay.playedMatches === 0
            ? <p className="rounded-xl border border-line bg-panel px-3 py-12 text-center text-sm text-soft">{msg.replay.notPlayed}</p>
            : replayRow
              ? <div className={`space-y-5 ${running ? 'opacity-60' : ''}`}>
                <div><h3 className="mb-2 text-sm text-soft">{team.name}</h3><ReplayTiles row={replayRow} view={view} changed={affected} /></div>
                {view === 'today'
                  ? <ToDateTable rows={replay.sim.rows!} nameOf={nameOf} selected={teamId} onSelect={onTeam} />
                  : <SeasonEndTable rows={replay.sim.rows!} league={replay.league} changed={affected} nameOf={nameOf} selected={teamId} onSelect={onTeam} />}
              </div>
              : !error && <p className="rounded-xl border border-line bg-panel px-3 py-12 text-center text-sm text-soft">{msg.whatIf.running}</p>}
          <p className="text-xs text-soft" aria-live="polite">{running ? msg.whatIf.running
            : view === 'today' ? msg.replay.todayNote : `${msg.replay.seasonNote(LEAGUES[replay.league]!.europeanPlaces)}${affected ? ` ${msg.replay.badges}` : ''}`}</p>
        </>}

        {!view && <div className={running && rows ? 'opacity-60' : ''}>
          <h3 className="mb-2 text-sm text-soft">{team.name}</h3>
          <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {outcomes.map((o) => (
              <div key={o.key} className="min-w-0 rounded-xl border border-line bg-panel px-4 py-3">
                <dt className="text-xs text-soft">{msg.outcome[o.key]}</dt>
                <dd className="mt-1 flex items-center gap-2 text-2xl font-semibold tabular-nums">
                  {result ? o.format(result.scenario[o.key]) : '…'}
                  {result && <DeltaBadge value={result.delta[o.key] * o.scale} good={o.good} />}
                </dd>
                <dd className="text-xs text-soft tabular-nums">{msg.whatIf.before(result ? o.format(result.baseline[o.key]) : '…')}</dd>
              </div>
            ))}
          </dl>
        </div>}

        {team.strength && (
          <Panel title={msg.metric.map} action={
            <button type="button" aria-expanded={showMap} onClick={() => setShowMap((x) => !x)} className="cursor-pointer text-sm text-accent hover:underline max-md:min-h-11">
              {showMap ? msg.whatIf.hideMap : msg.whatIf.showMap}
            </button>}
            note={change ? msg.whatIf.mapNote : undefined}>
            <div className="space-y-5">
              <LineCards strength={change?.after ?? team.strength} previous={change?.before} />
              {showMap && <StrengthMap key={teamId} strength={change?.after ?? team.strength} previous={change?.before} />}
            </div>
          </Panel>
        )}

        {!view && <div>
          <h2 className="mb-3 text-lg font-semibold">{msg.whatIf.allTeams}</h2>
          {rows
            ? <div className={running ? 'opacity-60' : ''}>
              <ResultsTable rows={rows} outcomes={outcomes} nameOf={nameOf} selected={teamId} onSelect={onTeam} />
            </div>
            : !error && <p className="rounded-xl border border-line bg-panel px-3 py-12 text-center text-sm text-soft">{msg.whatIf.running}</p>}
          <p className="mt-3 text-xs text-soft" aria-live="polite">
            {running ? msg.whatIf.running : msg.whatIf.note}
          </p>
        </div>}
      </section>

      {affected && below && (
        <button type="button" onClick={() => results.current!.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}
          className="fixed inset-x-0 bottom-(--tabbar) z-10 flex min-h-14 cursor-pointer items-center justify-between gap-3 border-t border-line bg-raised px-4 py-2 text-left text-sm lg:hidden">
          <span className="min-w-0">
            <span className="block truncate font-semibold">{team.name}</span>
            <span className={`mt-0.5 flex flex-wrap gap-x-3 text-xs text-soft ${running ? 'opacity-60' : ''}`}>
              {view
                ? replayRow && (view === 'today'
                  ? <span>{msg.replay.today} {msg.replay.points(decimal(replayRow.toDate.points))} <DeltaBadge value={replayRow.toDate.pointsDelta} /></span>
                  : <>
                    <span>{msg.outcomeShort.expected_points} {decimal(replayRow.season.outcome.expected_points)} <DeltaBadge value={replayRow.season.outcome.expected_points - replayRow.season.before.expected_points} /></span>
                    <span>{msg.outcomeShort.title_prob} {percent(replayRow.season.outcome.title_prob)} <DeltaBadge value={(replayRow.season.outcome.title_prob - replayRow.season.before.title_prob) * 100} /></span>
                  </>)
                : result
                ? outcomes.filter((o, i) => i === 0 || o.key === 'title_prob').map((o) => (
                  <span key={o.key}>{msg.outcomeShort[o.key]} {o.format(result.scenario[o.key])} <DeltaBadge value={result.delta[o.key] * o.scale} good={o.good} /></span>
                ))
                : msg.whatIf.running}
            </span>
          </span>
          <span className="font-semibold whitespace-nowrap text-accent">{msg.whatIf.toResults}</span>
        </button>
      )}
    </div>
  )
}
