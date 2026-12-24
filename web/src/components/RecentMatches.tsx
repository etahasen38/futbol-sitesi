import { shortDate } from '../format'
import { competitionName } from '../leagues'
import type { RecentMatch } from '../types'
import { cell, Change, TableFrame, ValueChange } from './ui'

const head = 'px-3 py-2 text-xs font-medium text-soft whitespace-nowrap'

export function RecentMatches({ matches }: { matches: RecentMatch[] }) {
  if (matches.length === 0) return <p className="py-6 text-center text-sm text-soft">Bu sezon maça çıkmadı.</p>
  return (
    <TableFrame minWidth="min-w-[680px]">
      <thead className="border-b border-line">
        <tr>
          <th scope="col" className={`${head} text-left`}>Tarih</th>
          <th scope="col" className={`${head} text-left`}>Rakip</th>
          <th scope="col" className={`${head} text-right`}>Rakip Elo</th>
          <th scope="col" className={`${head} text-right`}>Dakika</th>
          <th scope="col" className={`${head} text-right`}>Gol / Asist</th>
          <th scope="col" className={`${head} text-right`}>Δ Elo</th>
          <th scope="col" className={`${head} text-right`}>Δ Değer</th>
        </tr>
      </thead>
      <tbody>
        {matches.map((m) => (
          <tr key={m.date + m.opponent} className="border-b border-line last:border-0">
            <td className="px-3 py-2 whitespace-nowrap text-soft">{shortDate(m.date)}</td>
            <th scope="row" className="px-3 py-2 text-left font-medium">
              {m.opponent}
              <span className="block text-xs font-normal text-soft">{competitionName(m.competition)}</span>
            </th>
            <td className={cell}>{m.opponent_elo}</td>
            <td className={cell}>{m.minutes}</td>
            <td className={`${cell} ${m.goals + m.assists ? 'font-semibold' : 'text-soft'}`}>{m.goals} / {m.assists}</td>
            <td className={cell}><Change value={m.elo_delta} /></td>
            <td className={cell}><ValueChange value={m.value_delta} /></td>
          </tr>
        ))}
      </tbody>
    </TableFrame>
  )
}
