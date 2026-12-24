import { useMemo, useState } from 'react'
import { integer, signed } from '../format'
import { DEFAULT_ITERATIONS, eloChanges, type Modifications, type SimInput } from '../sim/engine'
import { useSimulation } from '../sim/useSimulation'
import type { Data } from '../useData'
import { ResultsTable } from './ResultsTable'
import { SquadPanel } from './SquadPanel'

export const NO_CHANGES: Modifications = { removedPlayerIds: [], transferredPlayers: [] }
const ITERATION_OPTIONS = [DEFAULT_ITERATIONS, 10_000]

interface Props {
  data: Data
  league: string
  mods: Modifications
  onMods: (update: (mods: Modifications) => Modifications) => void
}

/** Takım başına net özet: "Galatasaray: −Gabriel Sara (−31,0 Elo)" */
export function summarize(data: Data, mods: Modifications) {
  const player = new Map(data.players.map((p) => [p.id, p]))
  const names = new Map<string, string[]>()
  const add = (team: string, text: string) => names.set(team, [...(names.get(team) ?? []), text])
  for (const id of mods.removedPlayerIds) add(player.get(id)!.team_id, `−${player.get(id)!.name}`)
  for (const { playerId, toTeamId } of mods.transferredPlayers) {
    const p = player.get(playerId)!
    add(p.team_id, `−${p.name}`)
    add(toTeamId, `+${p.name}`)
  }
  const changes = eloChanges(data.players, data.teams, mods)
  return [...names].map(([teamId, list]) => ({
    teamId,
    name: data.teams.find((t) => t.id === teamId)!.name,
    text: list.join(', '),
    elo: changes.get(teamId) ?? 0,
  }))
}

export function Simulator({ data, league, mods, onMods }: Props) {
  const [iterations, setIterations] = useState(DEFAULT_ITERATIONS)
  const own = useMemo(() => data.teams.filter((t) => t.league === league), [data, league])
  const [picked, setPicked] = useState('')
  // Lig değişince seçim o ligin en güçlü takımına döner.
  const teamId = own.some((t) => t.id === picked) ? picked : own.reduce((a, b) => (b.elo > a.elo ? b : a)).id

  const input = useMemo<SimInput>(
    () => ({ ...data, league, modifications: mods, iterations }), [data, league, mods, iterations])
  const { result, ms, running, error } = useSimulation(input)
  const teamById = useMemo(() => new Map(data.teams.map((t) => [t.id, t])), [data])
  const summary = useMemo(() => summarize(data, mods), [data, mods])

  const undo = (id: string) => onMods((m) => ({
    removedPlayerIds: m.removedPlayerIds.filter((x) => x !== id),
    transferredPlayers: m.transferredPlayers.filter((x) => x.playerId !== id),
  }))

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
      <SquadPanel teams={data.teams} players={data.players} league={league} teamId={teamId} mods={mods}
        onTeam={setPicked}
        onRemove={(id) => onMods((m) => ({ ...m, removedPlayerIds: [...m.removedPlayerIds, id] }))}
        onTransfer={(playerId, toTeamId) => onMods((m) => ({
          ...m, transferredPlayers: [...m.transferredPlayers, { playerId, toTeamId }],
        }))}
        onUndo={undo}
        onReset={() => onMods(() => NO_CHANGES)} />

      <section aria-label="Sonuçlar" aria-busy={running} className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <ul aria-label="Değişiklik özeti" className="flex min-w-0 flex-wrap gap-2 text-sm">
            {summary.length === 0 && <li className="text-soft">Kadrodan oyuncu çıkar ya da transfer et, fark burada görünsün.</li>}
            {summary.map((s) => (
              <li key={s.teamId} className="rounded-md border border-line bg-raised px-3 py-1.5">
                <span className="font-semibold">{s.name}:</span> {s.text}{' '}
                <span className={`tabular-nums ${s.elo < 0 ? 'text-down' : 'text-up'}`}>({signed(s.elo) ?? '0'} Elo)</span>
              </li>
            ))}
          </ul>
          <label className="flex items-center gap-2 text-xs text-soft">
            Simülasyon sayısı
            <select value={iterations} onChange={(e) => setIterations(Number(e.target.value))}
              className="rounded-md border border-line bg-panel px-2 py-1 text-sm text-ink">
              {ITERATION_OPTIONS.map((n) => <option key={n} value={n}>{integer(n)}</option>)}
            </select>
          </label>
        </div>
        {error && <p role="alert" className="mb-3 text-sm text-down">Simülasyon çalışmadı: {error}</p>}
        {result && result.league === league
          ? <div className={running ? 'opacity-60' : ''}>
            <ResultsTable result={result} teams={teamById} selected={teamId} onSelect={setPicked} />
          </div>
          : !error && <p className="rounded-lg border border-line bg-panel px-3 py-12 text-center text-sm text-soft">Sezon simüle ediliyor…</p>}
        <p className="mt-2 text-xs text-soft" aria-live="polite">
          {running
            ? 'Hesaplanıyor…'
            : `Baseline, Lig Tablosu'ndaki değerlerdir. Olasılık farkları yüzde puanıdır.${summary.length > 0 && result ? ` Hesaplama ${integer(ms)} ms sürdü.` : ''}`}
        </p>
      </section>
    </div>
  )
}
