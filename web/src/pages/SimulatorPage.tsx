import { useMemo, useState } from 'react'
import { drawScenarioCard } from '../card/cards'
import { DownloadButton } from '../components/DownloadButton'
import { ResultsTable } from '../components/ResultsTable'
import { SquadPanel } from '../components/SquadPanel'
import { Notice } from '../components/ui'
import { useLeagues, type Index, type League } from '../data'
import { fileSlug, integer, signed } from '../format'
import { leagueName } from '../leagues'
import { link, readScenario, replace } from '../router'
import { knownScenario, NO_CHANGES, playerIds, scenarioPlayers, scenarioTitle, summarize } from '../scenario'
import { DEFAULT_ITERATIONS, type Modifications, type SimInput, type Squad } from '../sim/engine'
import { useSimulation } from '../sim/useSimulation'
import type { Player } from '../types'

const ITERATION_OPTIONS = [DEFAULT_ITERATIONS, 10_000]

function EloChange({ label, value }: { label: string; value: number }) {
  const text = signed(value)
  return <span className={`whitespace-nowrap ${!text ? 'text-soft' : value < 0 ? 'text-down' : 'text-up'}`}>{label} {text ?? '0'}</span>
}

function Simulator({ index, league, players, squads, mods, dropped }: {
  index: Index; league: League; players: Player[]; squads: Squad[]; mods: Modifications; dropped: number
}) {
  const [iterations, setIterations] = useState(DEFAULT_ITERATIONS)
  const [picked, setPicked] = useState('')
  const summary = useMemo(() => summarize(mods, players, index, squads), [mods, players, index, squads])
  // Açılışta senaryodaki takım, senaryo yoksa ligin en güçlüsü seçilidir.
  const own = new Set(league.teams.map((t) => t.id))
  const [first] = useState(() => summary.find((s) => own.has(s.teamId))?.teamId
    ?? league.teams.reduce((a, b) => (b.elo > a.elo ? b : a)).id)
  const teamId = picked || first

  const input = useMemo<SimInput>(() => ({
    league: league.id, fixtures: league.fixtures, modifications: mods, iterations,
    teams: league.teams.map(({ elo_history: _, ...team }) => team),
    players: players.map(({ history: _, recent_matches: __, season_stats: ___, ...player }) => player),
  }), [league, players, mods, iterations])
  const { result, ms, running, error } = useSimulation(input)
  const teamById = useMemo(() => new Map(league.teams.map((t) => [t.id, t])), [league])

  const change = (next: Modifications) => replace(link.simulator(league.id, next))
  const changed = summary.length > 0
  const affected = summary.some((s) => own.has(s.teamId))

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <h1 className="sr-only">What-If simülatörü, {leagueName(league.id)}</h1>
      <SquadPanel index={index} league={league} involved={players} teamId={teamId} mods={mods}
        onTeam={setPicked}
        onRemove={(id) => change({ ...mods, removedPlayerIds: [...mods.removedPlayerIds, id] })}
        onTransfer={(playerId, toTeamId) => change({ ...mods, transferredPlayers: [...mods.transferredPlayers, { playerId, toTeamId }] })}
        onUndo={(id) => change({
          removedPlayerIds: mods.removedPlayerIds.filter((x) => x !== id),
          transferredPlayers: mods.transferredPlayers.filter((x) => x.playerId !== id),
        })}
        onReset={() => change(NO_CHANGES)} />

      <section aria-label="Sonuçlar" aria-busy={running} className="min-w-0">
        {dropped > 0 && <p role="status" className="mb-3 text-sm text-soft">Bağlantıdaki {dropped} değişiklik artık veride olmayan bir oyuncu ya da takım içerdiği için uygulanmadı.</p>}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <ul aria-label="Değişiklik özeti" className="flex min-w-0 flex-wrap gap-2 text-sm">
            {!changed && <li className="text-soft">Kadrodan oyuncu çıkar ya da transfer et, fark burada görünsün.</li>}
            {summary.map((s) => (
              <li key={s.teamId} className="rounded-md border border-line bg-raised px-3 py-1.5">
                <span className="font-semibold">{s.name}:</span> {s.text}
                <span className="flex gap-3 text-xs tabular-nums">
                  <EloChange label="Hücum" value={s.change.attack} />
                  <EloChange label="Savunma" value={s.change.defense} />
                </span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-soft">
              Simülasyon sayısı
              <select value={iterations} onChange={(e) => setIterations(Number(e.target.value))}
                className="rounded-md border border-line bg-panel px-2 py-1 text-sm text-ink">
                {ITERATION_OPTIONS.map((n) => <option key={n} value={n}>{integer(n)}</option>)}
              </select>
            </label>
            <DownloadButton disabled={!affected || running || !result} fileName={fileSlug('senaryo', scenarioTitle(mods, index))}
              draw={() => drawScenarioCard({
                title: scenarioTitle(mods, index), league: leagueName(league.id), summary, result: result!, teams: teamById, updated: index.lastUpdated,
              })} />
          </div>
        </div>
        {error && <p role="alert" className="mb-3 text-sm text-down">Simülasyon çalışmadı: {error}</p>}
        {result
          ? <div className={running ? 'opacity-60' : ''}>
            <ResultsTable result={result} teams={teamById} selected={teamId} onSelect={setPicked} />
          </div>
          : !error && <p className="rounded-lg border border-line bg-panel px-3 py-12 text-center text-sm text-soft">Sezon simüle ediliyor…</p>}
        <p className="mt-2 text-xs text-soft" aria-live="polite">
          {running
            ? 'Hesaplanıyor…'
            : `Hücum değişimi takımın attığı golü, savunma değişimi yediği golü etkiler. Baseline, lig sayfasındaki değerlerdir; olasılık farkları yüzde puanıdır.${affected && result ? ` Hesaplama ${integer(ms)} ms sürdü.` : ''}`}
        </p>
      </section>
    </div>
  )
}

export function SimulatorPage({ code, query, index }: { code: string; query: URLSearchParams; index: Index }) {
  const { mods, dropped } = useMemo(() => knownScenario(readScenario(query), index), [query, index])
  const { leagues, ready, error } = useLeagues([code, ...playerIds(mods).map((id) => index.byId.get(id)!.league)])
  const players = useMemo(() => (ready ? scenarioPlayers(mods, index, leagues) : []), [ready, mods, index, leagues])
  const squads = useMemo(() => (ready ? [...leagues.values()].flatMap((l) => l.teams) : []), [ready, leagues, mods])
  if (!ready) return <Notice error={error}>Simülatör yükleniyor…</Notice>
  return <Simulator key={code} index={index} league={leagues.get(code)!} players={players} squads={squads} mods={mods} dropped={dropped} />
}
