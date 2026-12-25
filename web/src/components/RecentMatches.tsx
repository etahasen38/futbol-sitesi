import { shortDate } from '../format'
import { competitionName } from '../leagues'
import type { RecentMatch } from '../types'
import { cell, Change, fromSm, headCell, nameCell, TableFrame, ValueChange } from './ui'

export function RecentMatches({ matches }: { matches: RecentMatch[] }) {
  if (matches.length === 0) return <p className="py-6 text-center text-sm text-soft">Bu sezon maça çıkmadı.</p>
  return (
    <TableFrame>
      <thead className="border-b border-line">
        <tr>
          <th scope="col" className={`${headCell} text-left`}>Tarih</th>
          <th scope="col" className={`${headCell} text-left`}>Rakip</th>
          <th scope="col" title="Rakibin Güç İndeksi" className={`${headCell} ${fromSm} text-right`}>Rakip gücü</th>
          <th scope="col" className={`${headCell} ${fromSm} text-right`}>Dakika</th>
          <th scope="col" className={`${headCell} text-right`}><span className="sm:hidden">G / A</span><span className="max-sm:hidden">Gol / Asist</span></th>
          <th scope="col" className={`${headCell} text-right`}>Güç</th>
          <th scope="col" className={`${headCell} text-right`}>Değer</th>
        </tr>
      </thead>
      <tbody>
        {matches.map((m) => (
          <tr key={m.date + m.opponent} className="border-b border-line last:border-0">
            <td className="px-2 py-3 whitespace-nowrap text-soft sm:px-3">{shortDate(m.date)}</td>
            <th scope="row" className={nameCell}>
              {m.opponent}
              <span className="block truncate text-xs font-normal text-soft">{competitionName(m.competition)}</span>
            </th>
            <td className={`${cell} ${fromSm}`}>{m.opponent_elo}</td>
            <td className={`${cell} ${fromSm}`}>{m.minutes}</td>
            <td className={`${cell} ${m.goals + m.assists ? 'font-semibold' : 'text-soft'}`}>{m.goals} / {m.assists}</td>
            <td className={cell}><Change value={m.elo_delta} /></td>
            <td className={cell}><ValueChange value={m.value_delta} /></td>
          </tr>
        ))}
      </tbody>
    </TableFrame>
  )
}
