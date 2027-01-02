import type { ReactNode } from 'react'
import { decimal, goalDifference, integer, percent } from '../format'
import { msg } from '../i18n'
import { LEAGUES } from '../leagues'
import type { ReplayRow } from '../sim/engine'
import { cell, Chance, DeltaBadge, fromLg, fromSm, headCell, heat, nameCell, TableFrame } from './ui'

/** Sıra farkı. Ok ve sayı birlikte yazılır; renk tek başına bilgi taşımaz. */
export function RankChange({ value }: { value: number }) {
  if (!value) return <span className="text-soft" aria-label={msg.replay.sameRank}>=</span>
  return <span className={value > 0 ? 'text-up' : 'text-down'} aria-label={msg.replay.places(Math.abs(value), value > 0)}>{value > 0 ? '▲' : '▼'} {Math.abs(value)}</span>
}

interface TableProps {
  rows: ReplayRow[]
  nameOf: (teamId: string) => string
  selected?: string
  /** Verilmezse takım adı düğme olmaz */
  onSelect?: (teamId: string) => void
}

const small = 'max-sm:px-1.5'

function TeamRow({ teamId, rank, edge = '', nameOf, selected, onSelect, children }: Omit<TableProps, 'rows'> & { teamId: string; rank: number; edge?: string; children: ReactNode }) {
  return (
    <tr className={`border-b border-line last:border-0 ${teamId === selected ? 'bg-accent/10' : 'hover:bg-raised'}`}>
      <td className={`${cell} ${small} text-soft ${edge}`}>{rank}</td>
      <th scope="row" className={nameCell}>
        {onSelect
          ? <button type="button" onClick={() => onSelect(teamId)} className="max-w-full cursor-pointer text-left hover:underline max-sm:min-h-11 sm:truncate">{nameOf(teamId)}</button>
          : nameOf(teamId)}
      </th>
      {children}
    </tr>
  )
}

/** "Bugüne kadar ne olurdu?": oynanmış maçların simülasyonu, gerçek puan durumuyla yan yana */
export function ToDateTable({ rows, ...row }: TableProps) {
  const sorted = [...rows].sort((a, b) => a.toDate.rank - b.toDate.rank)
  return (
    <TableFrame>
      <caption className="sr-only">{msg.replay.today}</caption>
      <thead className="border-b border-line">
        <tr>
          <th scope="col" title={msg.replay.rankHint} className={`${headCell} ${small} text-right`}>#</th>
          <th scope="col" className={`${headCell} text-left`}>{msg.common.team}</th>
          <th scope="col" title={msg.league.playedHint} className={`${headCell} ${fromSm} text-right`}>{msg.league.played}</th>
          <th scope="col" title={msg.replay.simulatedHint} className={`${headCell} ${small} text-right`}>{msg.replay.simulated}</th>
          <th scope="col" title={msg.replay.actualHint} className={`${headCell} ${small} text-right`}>{msg.replay.actual}</th>
          <th scope="col" title={msg.replay.differenceHint} className={`${headCell} ${small} text-right`}>{msg.replay.difference}</th>
          <th scope="col" title={msg.replay.actualRankHint} className={`${headCell} ${fromSm} text-right`}>{msg.replay.actualRank}</th>
          <th scope="col" title={msg.replay.rankChangeHint} className={`${headCell} ${small} text-right`}>{msg.replay.rankChange}</th>
        </tr>
      </thead>
      <tbody>
        {sorted.map(({ teamId, toDate: t }) => (
          <TeamRow key={teamId} teamId={teamId} rank={t.rank} {...row}>
            <td className={`${cell} ${fromSm}`}>{t.played}</td>
            <td className={`${cell} ${small} font-semibold`}>{decimal(t.points)}</td>
            <td className={`${cell} ${small}`}>{t.actualPoints}</td>
            <td className={`${cell} ${small}`}><DeltaBadge value={t.pointsDelta} /></td>
            <td className={`${cell} ${fromSm}`}>{t.actualRank}</td>
            <td className={`${cell} ${small}`}><RankChange value={t.rankDelta} /></td>
          </TeamRow>
        ))}
      </tbody>
    </TableFrame>
  )
}

/** "Sezon sonu ne olurdu?": ilk haftadan son haftaya simüle edilmiş puan durumu. `changed`: kadro değişikliğinin farkı da yazılır. */
export function SeasonEndTable({ rows, league, changed, ...row }: TableProps & { league: string; changed: boolean }) {
  const sorted = [...rows].sort((a, b) => a.season.rank - b.season.rank)
  const { europeanPlaces = 0, relegationSlots = 0 } = LEAGUES[league] ?? {}
  const edge = (rank: number) => (rank <= europeanPlaces ? 'shadow-[inset_3px_0_0_var(--color-accent)]'
    : rank > rows.length - relegationSlots ? 'shadow-[inset_3px_0_0_var(--color-down)]' : '')
  const delta = (value: number, good: 1 | -1 = 1) => changed && <span className={`ml-2 inline-block w-11 ${fromSm}`}><DeltaBadge value={value} good={good} /></span>
  return (
    <TableFrame>
      <caption className="sr-only">{msg.replay.season}</caption>
      <thead className="border-b border-line">
        <tr>
          <th scope="col" title={msg.replay.rankHint} className={`${headCell} ${small} text-right`}>#</th>
          <th scope="col" className={`${headCell} text-left`}>{msg.common.team}</th>
          <th scope="col" title={msg.replay.averageDifference} className={`${headCell} ${fromLg} text-right`}>{msg.league.difference}</th>
          <th scope="col" title={msg.replay.simulatedHint} className={`${headCell} ${small} text-right`}>{msg.outcomeShort.expected_points}</th>
          <th scope="col" title={msg.outcome.title_prob} className={`${headCell} ${small} text-right`}>{msg.outcomeShort.title_prob}</th>
          <th scope="col" title={msg.replay.europeHint(europeanPlaces)} className={`${headCell} ${small} text-right`}>{msg.replay.europe}</th>
          <th scope="col" title={msg.league.relegationHint} className={`${headCell} ${small} text-right`}>{msg.outcomeShort.relegation_prob}</th>
        </tr>
      </thead>
      <tbody>
        {sorted.map(({ teamId, season: { rank, outcome: o, before: b } }) => (
          <TeamRow key={teamId} teamId={teamId} rank={rank} edge={edge(rank)} {...row}>
            <td className={`${cell} ${fromLg}`}>{goalDifference(Math.round(o.goal_difference))}</td>
            <td className={`${cell} ${small} font-semibold`}>{decimal(o.expected_points)}{delta(o.expected_points - b.expected_points)}</td>
            <td className={`${cell} ${small}`} style={heat(o.title_prob)}><Chance value={o.title_prob} />{delta((o.title_prob - b.title_prob) * 100)}</td>
            <td className={`${cell} ${small}`} style={heat(o.europe_prob)}><Chance value={o.europe_prob} />{delta((o.europe_prob - b.europe_prob) * 100)}</td>
            <td className={`${cell} ${small}`} style={heat(o.relegation_prob, 'down')}><Chance value={o.relegation_prob} />{delta((o.relegation_prob - b.relegation_prob) * 100, -1)}</td>
          </TeamRow>
        ))}
      </tbody>
    </TableFrame>
  )
}

function Tile({ label, value, badge, sub }: { label: string; value: string; badge?: ReactNode; sub: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-panel px-4 py-3">
      <dt className="text-xs text-soft">{label}</dt>
      <dd className="mt-1 flex items-center gap-2 text-2xl font-semibold tabular-nums">{value}{badge}</dd>
      <dd className="text-xs text-soft tabular-nums">{sub}</dd>
    </div>
  )
}

/** Seçili takımın özeti. Bugüne kadar: gerçekle fark; sezon sonu: kadro değişikliğinin farkı. */
export function ReplayTiles({ row, view, changed }: { row: ReplayRow; view: 'today' | 'season'; changed: boolean }) {
  if (view === 'today') {
    const t = row.toDate
    return (
      <dl className="grid grid-cols-2 gap-3">
        <Tile label={msg.replay.pointsToDate} value={decimal(t.points)} badge={<DeltaBadge value={t.pointsDelta} />}
          sub={[msg.replay.really(integer(t.actualPoints)), changed && msg.replay.unchanged(decimal(t.before.points))].filter(Boolean).join(', ')} />
        <Tile label={msg.replay.rankToDate} value={msg.player.rank(t.rank)} badge={<span className="text-sm"><RankChange value={t.rankDelta} /></span>}
          sub={[msg.replay.really(msg.player.rank(t.actualRank)), changed && msg.replay.unchanged(msg.player.rank(t.before.rank))].filter(Boolean).join(', ')} />
      </dl>
    )
  }
  const { outcome: o, before: b } = row.season
  const chance = (key: 'title_prob' | 'europe_prob' | 'relegation_prob', label: string, good: 1 | -1 = 1) => (
    <Tile label={label} value={percent(o[key])} badge={changed && <DeltaBadge value={(o[key] - b[key]) * 100} good={good} />} sub={changed ? msg.replay.unchanged(percent(b[key])) : ''} />
  )
  return (
    <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <Tile label={msg.outcome.expected_points} value={decimal(o.expected_points)} badge={changed && <DeltaBadge value={o.expected_points - b.expected_points} />}
        sub={changed ? msg.replay.unchanged(decimal(b.expected_points)) : msg.replay.averageRank(decimal(o.position))} />
      {chance('title_prob', msg.outcome.title_prob)}
      {chance('europe_prob', msg.replay.europe)}
      {chance('relegation_prob', msg.outcome.relegation_prob, -1)}
    </dl>
  )
}
