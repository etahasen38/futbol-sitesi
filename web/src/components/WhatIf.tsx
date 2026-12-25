import { useMemo, useState } from 'react'
import { drawScenarioCard } from '../card/cards'
import type { Index } from '../data'
import { fileSlug } from '../format'
import type { OutcomeColumn, OutcomeRow } from '../outcomes'
import { NO_CHANGES, scenarioTitle, type TeamSummary } from '../scenario'
import { DEFAULT_ITERATIONS, type Modifications } from '../sim/engine'
import type { SimState } from '../sim/useSimulation'
import type { Player } from '../types'
import { DownloadButton } from './DownloadButton'
import { ResultsTable } from './ResultsTable'
import { SquadPanel, type ScenarioTeam } from './SquadPanel'
import { LineCards, StrengthChanges, StrengthMap } from './Strength'
import { DeltaBadge, Panel, Toggle } from './ui'

/** Simülasyon sayısı; ekranda yalnızca hassasiyet olarak anılır. */
export const PRECISION = { fast: DEFAULT_ITERATIONS, high: 10_000 }
export type Precision = keyof typeof PRECISION

interface Props<K extends string> {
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
}

/** Lig ve UEFA simülatörünün ortak ekranı: solda kadro, sağda sonuçlar. */
export function WhatIf<K extends string>({
  index, competition, teams, own, involved, teamId, onTeam, mods, dropped, onChange, summary, outcomes, sim, precision, onPrecision,
}: Props<K>) {
  const { rows, running, error } = sim
  const names = useMemo(() => new Map(teams.map((t) => [t.id, t.name])), [teams])
  const nameOf = (id: string) => names.get(id) ?? id
  const team = teams.find((t) => t.id === teamId)!
  const affected = summary.some((s) => names.has(s.teamId))
  const change = summary.find((s) => s.teamId === teamId)?.strength
  const result = rows?.find((r) => r.teamId === teamId)
  const [showMap, setShowMap] = useState(true)

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[19rem_minmax(0,1fr)]">
      <SquadPanel index={index} teams={teams} own={own} involved={involved} teamId={teamId} mods={mods} onTeam={onTeam}
        onRemove={(id) => onChange({ ...mods, removedPlayerIds: [...mods.removedPlayerIds, id] })}
        onTransfer={(playerId, toTeamId) => onChange({ ...mods, transferredPlayers: [...mods.transferredPlayers, { playerId, toTeamId }] })}
        onUndo={(id) => onChange({
          removedPlayerIds: mods.removedPlayerIds.filter((x) => x !== id),
          transferredPlayers: mods.transferredPlayers.filter((x) => x.playerId !== id),
        })}
        onReset={() => onChange(NO_CHANGES)} />

      <section aria-label="Sonuçlar" aria-busy={running} className="min-w-0 space-y-5">
        {dropped > 0 && <p role="status" className="text-sm text-soft">Bağlantıdaki {dropped} değişiklik artık veride olmayan bir oyuncu ya da takım içerdiği için uygulanmadı.</p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{affected ? scenarioTitle(mods, index) : 'Kadroyu değiştir, etkisini gör'}</h2>
          <div className="flex flex-wrap items-center gap-3">
            <Toggle label="Hassasiyet" options={{ fast: 'Hızlı', high: 'Hassas' }} value={precision} onChange={onPrecision} />
            <DownloadButton disabled={!affected || running || !rows} fileName={fileSlug('senaryo', competition, scenarioTitle(mods, index))}
              draw={() => drawScenarioCard({
                title: scenarioTitle(mods, index), competition, summary, rows: rows!, outcomes, nameOf, updated: index.lastUpdated,
              })} />
          </div>
        </div>

        {summary.length > 0 && (
          <ul aria-label="Değişiklik özeti" className="grid gap-3 sm:grid-cols-2">
            {summary.map((s) => (
              <li key={s.teamId} className="min-w-0 rounded-xl border border-line bg-panel px-4 py-3 text-sm">
                <p className="font-semibold">{names.has(s.teamId)
                  ? <button type="button" onClick={() => onTeam(s.teamId)} className="cursor-pointer hover:underline">{s.name}</button> : s.name}</p>
                <p className="mb-2 text-soft">{s.text}</p>
                {s.strength && <StrengthChanges {...s.strength} />}
              </li>
            ))}
          </ul>
        )}

        {error && <p role="alert" className="text-sm text-down">Simülasyon çalışmadı: {error}</p>}
        <div className={running && rows ? 'opacity-60' : ''}>
          <h3 className="mb-2 text-sm text-soft">{team.name}</h3>
          <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {outcomes.map((o) => (
              <div key={o.key} className="min-w-0 rounded-xl border border-line bg-panel px-4 py-3">
                <dt className="text-xs text-soft">{o.label}</dt>
                <dd className="mt-1 flex items-center gap-2 text-2xl font-semibold tabular-nums">
                  {result ? o.format(result.scenario[o.key]) : '…'}
                  {result && <DeltaBadge value={result.delta[o.key] * o.scale} good={o.good} />}
                </dd>
                <dd className="text-xs text-soft tabular-nums">Önce {result ? o.format(result.baseline[o.key]) : '…'}</dd>
              </div>
            ))}
          </dl>
        </div>

        {team.strength && (
          <Panel title="Kadro Güç Haritası" action={
            <button type="button" aria-expanded={showMap} onClick={() => setShowMap((x) => !x)} className="cursor-pointer text-sm text-accent hover:underline">
              {showMap ? 'Sahayı gizle' : 'Sahayı göster'}
            </button>}
            note={change ? 'Rozetler, senaryonun Mevki Skoru ve hat skorlarında yarattığı farktır.' : undefined}>
            <div className="space-y-5">
              <LineCards strength={change?.after ?? team.strength} previous={change?.before} />
              {showMap && <StrengthMap key={teamId} strength={change?.after ?? team.strength} previous={change?.before} />}
            </div>
          </Panel>
        )}

        <div>
          <h2 className="mb-3 text-lg font-semibold">Bütün takımlar</h2>
          {rows
            ? <div className={running ? 'opacity-60' : ''}>
              <ResultsTable rows={rows} outcomes={outcomes} nameOf={nameOf} selected={teamId} onSelect={onTeam} />
            </div>
            : !error && <p className="rounded-xl border border-line bg-panel px-3 py-12 text-center text-sm text-soft">Simüle ediliyor…</p>}
          <p className="mt-3 text-xs text-soft" aria-live="polite">
            {running ? 'Hesaplanıyor…' : 'Rozetler mevcut duruma göre farktır; olasılıklarda yüzde puanı olarak yazılır.'}
          </p>
        </div>
      </section>
    </div>
  )
}
