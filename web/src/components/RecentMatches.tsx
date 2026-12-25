import { countryName } from '../countries'
import { shortDate } from '../format'
import { msg } from '../i18n'
import { competitionName } from '../leagues'
import type { RecentMatch } from '../types'
import { cell, Change, fromSm, headCell, nameCell, TableFrame, ValueChange } from './ui'

const opponentName = (m: RecentMatch) => (m.competition.startsWith('INT-') ? countryName(m.opponent) : m.opponent)

/** Dar alan için: telefonda oyuncu profili ve kıyaslama sayfası */
export function MatchList({ matches }: { matches: RecentMatch[] }) {
  if (matches.length === 0) return <p className="py-3 text-sm text-soft">{msg.common.notPlayed}</p>
  return (
    <ol className="divide-y divide-line text-sm">
      {matches.map((m) => (
        <li key={m.date + m.opponent} className="flex items-center justify-between gap-3 py-2">
          <span className="min-w-0">
            <span className="block truncate">{opponentName(m)} <span className="text-xs text-soft" title={msg.player.opponentPowerHint}>{m.opponent_elo}</span></span>
            <span className="block truncate text-xs text-soft">{competitionName(m.competition)}</span>
            <span className="block text-xs text-soft">{msg.compare.match(shortDate(m.date), m.minutes, m.goals, m.assists)}</span>
          </span>
          <span className="text-right text-xs whitespace-nowrap tabular-nums">
            <span className="block">{msg.metric.powerShort} <Change value={m.elo_delta} /></span>
            <span className="block"><ValueChange value={m.value_delta} /></span>
          </span>
        </li>
      ))}
    </ol>
  )
}

export function RecentMatches({ matches }: { matches: RecentMatch[] }) {
  if (matches.length === 0) return <p className="py-6 text-center text-sm text-soft">{msg.common.notPlayed}</p>
  return (
    <>
    <div className="sm:hidden"><MatchList matches={matches} /></div>
    <div className={fromSm}>
    <TableFrame>
      <thead className="border-b border-line">
        <tr>
          <th scope="col" className={`${headCell} text-left`}>{msg.common.date}</th>
          <th scope="col" className={`${headCell} text-left`}>{msg.common.opponent}</th>
          <th scope="col" title={msg.player.opponentPowerHint} className={`${headCell} text-right`}>{msg.player.opponentPower}</th>
          <th scope="col" className={`${headCell} text-right`}>{msg.common.minutes}</th>
          <th scope="col" className={`${headCell} text-right`}>{msg.player.goalsAssists}</th>
          <th scope="col" className={`${headCell} text-right`}>{msg.metric.powerShort}</th>
          <th scope="col" className={`${headCell} text-right`}>{msg.metric.valueShort}</th>
        </tr>
      </thead>
      <tbody>
        {matches.map((m) => (
          <tr key={m.date + m.opponent} className="border-b border-line last:border-0">
            <td className="px-2 py-3 whitespace-nowrap text-soft sm:px-3">{shortDate(m.date)}</td>
            <th scope="row" className={nameCell}>
              {opponentName(m)}
              <span className="block truncate text-xs font-normal text-soft">{competitionName(m.competition)}</span>
            </th>
            <td className={`${cell}`}>{m.opponent_elo ?? '—'}</td>
            <td className={`${cell}`}>{m.minutes}</td>
            <td className={`${cell} ${m.goals + m.assists ? 'font-semibold' : 'text-soft'}`}>{m.goals} / {m.assists}</td>
            <td className={cell}><Change value={m.elo_delta} /></td>
            <td className={cell}><ValueChange value={m.value_delta} /></td>
          </tr>
        ))}
      </tbody>
    </TableFrame>
    </div>
    </>
  )
}
