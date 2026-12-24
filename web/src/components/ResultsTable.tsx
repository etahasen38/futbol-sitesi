import { decimal, percent } from '../format'
import type { SimResult } from '../sim/engine'
import type { Team } from '../types'
import { cell, DeltaBadge, nameCell, TableFrame } from './ui'

interface Props {
  result: SimResult
  teams: Map<string, Team>
  selected: string
  onSelect: (teamId: string) => void
}

const head = 'px-3 py-2 text-xs font-medium text-soft whitespace-nowrap'
const group = `${head} border-l border-line text-center`

const SideChange = ({ value }: { value: number }) => (value ? <DeltaBadge value={value} /> : <span className="text-soft">—</span>)

export function ResultsTable({ result, teams, selected, onSelect }: Props) {
  const rows = [...result.teams].sort((a, b) => b.scenario.expected_points - a.scenario.expected_points)
  return (
    <TableFrame minWidth="min-w-[880px]">
      <thead className="border-b border-line">
        <tr>
          <th scope="col" rowSpan={2} className={`${head} text-left align-bottom`}>Takım</th>
          <th scope="col" rowSpan={2} title="Hücum gücündeki Elo değişimi" className={`${head} text-right align-bottom`}>Δ Hücum</th>
          <th scope="col" rowSpan={2} title="Savunma gücündeki Elo değişimi" className={`${head} text-right align-bottom`}>Δ Savunma</th>
          <th scope="colgroup" colSpan={3} className={group}>Şampiyonluk</th>
          <th scope="colgroup" colSpan={3} className={group} title="Sezon sonu beklenen toplam puan">Beklenen puan (xPts)</th>
          <th scope="col" rowSpan={2} className={`${head} border-l border-line text-right align-bottom`}>İlk 4</th>
          <th scope="col" rowSpan={2} className={`${head} text-right align-bottom`}>Düşme</th>
        </tr>
        <tr>
          {['title', 'points'].flatMap((g) => ['Baseline', 'Senaryo', 'Fark'].map((h, i) => (
            <th key={g + h} scope="col" className={`${head} text-right ${i === 0 ? 'border-l border-line' : ''}`}>{h}</th>
          )))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          return (
            <tr key={r.teamId} className={`border-b border-line last:border-0 ${r.teamId === selected ? 'bg-accent/10' : 'hover:bg-raised'}`}>
              <th scope="row" className={nameCell}>
                <button type="button" onClick={() => onSelect(r.teamId)} className="cursor-pointer hover:underline">
                  {teams.get(r.teamId)!.name}
                </button>
              </th>
              <td className={cell}><SideChange value={r.change.attack} /></td>
              <td className={cell}><SideChange value={r.change.defense} /></td>
              <td className={`${cell} border-l border-line text-soft`}>{percent(r.baseline.title_prob)}</td>
              <td className={`${cell} font-semibold`}>{percent(r.scenario.title_prob)}</td>
              <td className={cell}><DeltaBadge value={r.delta.title_prob * 100} /></td>
              <td className={`${cell} border-l border-line text-soft`}>{decimal(r.baseline.expected_points)}</td>
              <td className={`${cell} font-semibold`}>{decimal(r.scenario.expected_points)}</td>
              <td className={cell}><DeltaBadge value={r.delta.expected_points} /></td>
              <td className={`${cell} border-l border-line`}>{percent(r.scenario.top4_prob)}</td>
              <td className={cell}>{percent(r.scenario.relegation_prob)}</td>
            </tr>
          )
        })}
      </tbody>
    </TableFrame>
  )
}
