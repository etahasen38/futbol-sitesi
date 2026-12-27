import { useMemo } from 'react'
import type { League } from '../data'
import { goalDifference, power } from '../format'
import { msg } from '../i18n'
import { link } from '../router'
import type { PositionalStrength, Week, WeekTeam } from '../types'
import { useSort } from '../useSort'
import { ResultLetters } from './StandingsTable'
import { LineChips } from './Strength'
import { cell, Chance, ChanceBadge, DeltaBadge, fromLg, fromSm, headCell, nameCell, SortHeader, TableFrame, tapLink } from './ui'

type Row = WeekTeam & { name: string; lines: PositionalStrength['lines'] }

const COLUMNS = {
  name: (t: Row) => t.name,
  elo: (t: Row) => t.elo,
  eloDelta: (t: Row) => t.elo_delta,
  title: (t: Row) => t.title_prob,
  titleDelta: (t: Row) => t.title_prob_delta,
  played: (t: Row) => t.played,
  goals: (t: Row) => t.goals_for,
  difference: (t: Row) => t.goal_difference,
  points: (t: Row) => t.points,
}

/** Takımların haftalık değişimi. Hat güçleri yalnızca bugün için bilinir, geçmiş haftada gösterilmez. */
export function WeekTable({ league, week, current }: { league: League; week: Week; current: boolean }) {
  const rows = useMemo(() => {
    const teams = new Map(league.teams.map((t) => [t.id, t]))
    return week.teams.map((t): Row => ({ ...t, name: teams.get(t.team_id)!.name, lines: teams.get(t.team_id)!.positional_strength.lines }))
  }, [league, week])
  const { sorted, sort } = useSort(rows, COLUMNS, 'titleDelta')
  return (
    <div>
      <TableFrame>
        <caption className="sr-only">{msg.league.weekTeams}</caption>
        <thead className="border-b border-line">
          <tr>
            <SortHeader column="name" sort={sort} left>{msg.common.team}</SortHeader>
            <SortHeader column="title" sort={sort} className={fromSm}>{msg.outcome.title_prob}</SortHeader>
            <SortHeader column="titleDelta" sort={sort} title={msg.league.titleChangeHint}>{msg.league.titleChange}</SortHeader>
            <SortHeader column="elo" sort={sort} title={msg.metric.power} className={fromSm}>{msg.metric.powerShort}</SortHeader>
            <SortHeader column="eloDelta" sort={sort} title={msg.league.powerChangeHint}>{msg.league.powerChange}</SortHeader>
            <SortHeader column="played" sort={sort} title={msg.league.playedHint} className={fromLg}>{msg.league.played}</SortHeader>
            <SortHeader column="goals" sort={sort} title={msg.league.goalsHint} className={fromLg}>{msg.league.goalsShort}</SortHeader>
            <SortHeader column="difference" sort={sort} title={msg.league.differenceHint} className={fromSm}>{msg.league.difference}</SortHeader>
            <SortHeader column="points" sort={sort} title={msg.league.pointsHint}>{msg.league.points}</SortHeader>
            <th scope="col" title={msg.league.formHint} className={`${headCell} ${fromLg} text-left`}>{msg.league.form}</th>
            {current && <th scope="col" title={msg.common.lineOrder} className={`${headCell} ${fromLg} text-left`}>{msg.common.lineScores}</th>}
          </tr>
        </thead>
        <tbody>
          {sorted.map((t) => (
            <tr key={t.team_id} className="border-b border-line last:border-0 hover:bg-raised">
              <th scope="row" className={nameCell}>
                <a href={link.team(t.team_id)} className={tapLink}>{t.name}</a>
                <span className="mt-1 flex flex-wrap items-center gap-2 lg:hidden">
                  <ResultLetters form={t.form} />
                  {current && <LineChips lines={t.lines} />}
                </span>
              </th>
              <td className={`${cell} ${fromSm}`}><Chance value={t.title_prob} /></td>
              <td className={cell}><ChanceBadge value={t.title_prob_delta} /></td>
              <td className={`${cell} ${fromSm} font-semibold`}>{power(t.elo)}</td>
              <td className={cell}><DeltaBadge value={t.elo_delta} /></td>
              <td className={`${cell} ${fromLg}`}>{t.played}</td>
              <td className={`${cell} ${fromLg}`} title={msg.league.goals(t.goals_for, t.goals_against)}>{t.goals_for}-{t.goals_against}</td>
              <td className={`${cell} ${fromSm}`} title={msg.league.goals(t.goals_for, t.goals_against)}>{goalDifference(t.goal_difference)}</td>
              <td className={`${cell} font-bold`}>{t.points}</td>
              <td className={`px-3 py-3 ${fromLg}`}><ResultLetters form={t.form} /></td>
              {current && <td className={`px-3 py-3 ${fromLg}`}><LineChips lines={t.lines} /></td>}
            </tr>
          ))}
        </tbody>
      </TableFrame>
      <p className="mt-3 text-xs text-soft">{msg.league.weekNote}{current && ` ${msg.league.chips}`}</p>
    </div>
  )
}
