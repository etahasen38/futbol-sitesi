import { decimal, euroMillions, power } from '../format'
import { msg } from '../i18n'
import { link } from '../router'
import { LINES, type Team } from '../types'
import { useSort } from '../useSort'
import { LineChips, ScoreChip } from './Strength'
import { cell, Change, fromLg, fromSm, nameCell, tapLink, SortHeader, TableFrame } from './ui'

const COLUMNS = {
  power: (t: Team) => t.elo,
  name: (t: Team) => t.name,
  change: (t: Team) => t.elo_delta_7d,
  GK: (t: Team) => t.positional_strength.lines.GK,
  DEF: (t: Team) => t.positional_strength.lines.DEF,
  MID: (t: Team) => t.positional_strength.lines.MID,
  ATT: (t: Team) => t.positional_strength.lines.ATT,
  value: (t: Team) => t.total_market_value_eur,
  expected: (t: Team) => t.expected_points,
}

export function LeagueTable({ teams }: { teams: Team[] }) {
  const { sorted, sort } = useSort(teams, COLUMNS, 'power')
  return (
    <div>
      <TableFrame>
        <thead className="border-b border-line">
          <tr>
            <SortHeader column="name" sort={sort} left>{msg.common.team}</SortHeader>
            <SortHeader column="power" sort={sort} title={msg.metric.powerHint}>{msg.metric.power}</SortHeader>
            <SortHeader column="change" sort={sort} title={msg.common.sevenDaysHint} className={fromSm}>{msg.common.sevenDays}</SortHeader>
            {LINES.map((l) => <SortHeader key={l} column={l} sort={sort} title={msg.strength.lineScore(msg.lines[l])} className={fromLg}>{msg.lines[l]}</SortHeader>)}
            <SortHeader column="value" sort={sort} title={msg.league.valueHint}>{msg.metric.squadValue}</SortHeader>
            <SortHeader column="expected" sort={sort} title={msg.league.expectedHint} className={fromSm}>{msg.outcome.expected_points}</SortHeader>
          </tr>
        </thead>
        <tbody>
          {sorted.map((t) => (
            <tr key={t.id} className="border-b border-line last:border-0 hover:bg-raised">
              <th scope="row" className={nameCell}>
                <a href={link.team(t.id)} className={tapLink}>{t.name}</a>
                <span className="block mt-1 lg:hidden"><LineChips lines={t.positional_strength.lines} /></span>
              </th>
              <td className={`${cell} text-base font-semibold`}>{power(t.elo)}</td>
              <td className={`${cell} ${fromSm}`}><Change value={t.elo_delta_7d} /></td>
              {LINES.map((l) => <td key={l} className={`${cell} ${fromLg}`}><ScoreChip score={t.positional_strength.lines[l]} /></td>)}
              <td className={cell}>{euroMillions(t.total_market_value_eur)}</td>
              <td className={`${cell} ${fromSm}`}>{decimal(t.expected_points)}</td>
            </tr>
          ))}
        </tbody>
      </TableFrame>
      <p className="mt-3 text-xs text-soft">
        <span className="lg:hidden">{msg.league.chips} </span>
        {msg.league.scale}
      </p>
    </div>
  )
}
