import type { ReactNode } from 'react'
import { decimal, integer, lower, ratio } from '../format'
import { msg } from '../i18n'
import type { MatchTotals, Player, SeasonStats as Stats } from '../types'
import { Panel } from './ui'

const BARS: { key: keyof NonNullable<Stats['percentiles']>; label: () => string; outfield?: boolean }[] = [
  { key: 'elo_pct', label: () => msg.metric.power },
  // Aynı mevkide hücum ve savunma etkisinin sırası birdir; tek satır yeter.
  { key: 'defense_impact_pct', label: () => msg.metric.impact },
  { key: 'ga_per_90_pct', label: () => msg.player.ga90, outfield: true },
  { key: 'minutes_pct', label: () => msg.player.playingTime },
]

const tone = (value: number) => (value >= 67 ? 'bg-up' : value >= 34 ? 'bg-mid' : 'bg-down')

function Kpi({ label, sub, children }: { label: string; sub?: string; children: ReactNode }) {
  return (
    <div className="min-w-0 rounded-md border border-line bg-raised px-3 py-2.5 last:max-sm:col-span-2">
      <dt className="text-xs text-soft">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">{children}</dd>
      {sub && <dd className="text-xs text-soft tabular-nums">{sub}</dd>}
    </div>
  )
}

function Row({ label, totals, strong }: { label: string; totals: MatchTotals; strong?: boolean }) {
  return (
    <tr className={`border-b border-line last:border-0 ${strong ? 'font-semibold' : ''}`}>
      <th scope="row" className={`py-2.5 pr-3 text-left ${strong ? '' : 'font-normal'}`}>{label}</th>
      {[totals.matches, totals.minutes, totals.goals, totals.assists].map((n, i) => <td key={i} className="px-1.5 py-3 text-right tabular-nums sm:px-3">{integer(n)}</td>)}
    </tr>
  )
}

export function SeasonStats({ player }: { player: Player }) {
  const s = player.season_stats
  if (s.matches === 0) {
    return <Panel title={msg.player.season}><p className="py-6 text-center text-sm text-soft">{msg.common.notPlayed}</p></Panel>
  }
  const per90 = (x: number | null) => (x === null ? '—' : ratio(x))
  const keeper = player.primary_position === 'GK'
  const extras = [
    msg.player.yellow(s.yellow_cards), msg.player.red(s.red_cards),
    ...(s.clean_sheets === null ? [] : [msg.player.cleanSheets(s.clean_sheets)]),
  ]
  return (
    <Panel title={msg.player.season} note={[msg.player.seasonNote, s.clean_sheets !== null && msg.player.cleanSheetNote].filter(Boolean).join(' ')}>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Kpi label={msg.common.matches}>{s.matches}</Kpi>
        <Kpi label={msg.common.minutes} sub={msg.player.perMatch(decimal(s.avg_minutes!))}>{integer(s.minutes)}</Kpi>
        <Kpi label={msg.common.goals} sub={msg.player.per90(per90(s.goals_per_90))}>{s.goals}</Kpi>
        <Kpi label={msg.common.assists} sub={msg.player.per90(per90(s.assists_per_90))}>{s.assists}</Kpi>
        <Kpi label={msg.player.ga90} sub={msg.player.totalOf(s.ga)}>{per90(s.ga_per_90)}</Kpi>
      </dl>
      <div className="mt-5 grid gap-x-10 gap-y-6 lg:grid-cols-2">
        <div className="min-w-0">
          <h3 className="mb-1 text-sm font-medium">{msg.player.byCompetition}</h3>
          <table className="w-full text-sm">
            <thead className="border-b border-line text-xs text-soft">
              <tr>
                <th scope="col" className="py-2 pr-3 text-left font-medium">{msg.player.competition}</th>
                {[msg.common.matches, msg.common.minutes, msg.common.goals, msg.common.assists].map((h) => <th key={h} scope="col" className="px-1.5 py-2 text-right font-medium sm:px-3">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              <Row label={msg.player.league} totals={s.by_competition.league} />
              <Row label="UEFA" totals={s.by_competition.uefa} />
              <Row label={msg.player.total} totals={s} strong />
              <Row label={msg.player.international} totals={s.by_competition.international} />
            </tbody>
          </table>
          <p className="mt-2 text-sm text-soft">{extras.join(', ')}</p>
        </div>
        <div className="min-w-0">
          <h3 className="text-sm font-medium">{msg.player.percentiles(lower(msg.positions[player.primary_position]))}</h3>
          {s.percentiles
            ? <>
              <p className="mb-3 text-xs text-soft">{msg.player.percentileNote}</p>
              <dl className="space-y-3">
                {BARS.filter((b) => !keeper || !b.outfield).map(({ key, label }) => {
                  const value = s.percentiles![key]
                  return (
                    <div key={key} className="grid grid-cols-[8.5rem_minmax(0,1fr)_1.75rem] items-center gap-3 text-sm">
                      <dt>{label()}</dt>
                      <dd aria-hidden="true" className="h-2.5 rounded-full bg-line">
                        <div className={`h-2.5 rounded-full ${tone(value)}`} style={{ width: `${Math.max(2, (value / 99) * 100)}%` }} />
                      </dd>
                      <dd className="text-right font-semibold tabular-nums">{value}</dd>
                    </div>
                  )
                })}
              </dl>
            </>
            : <p className="py-3 text-sm text-soft">{msg.player.percentileMissing}</p>}
        </div>
      </div>
    </Panel>
  )
}
