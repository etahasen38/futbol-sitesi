import type { OutcomeColumn, OutcomeRow } from '../outcomes'
import { cell, DeltaBadge, fromSm, headCell, nameCell, TableFrame } from './ui'

interface Props<K extends string> {
  rows: OutcomeRow<K>[]
  outcomes: OutcomeColumn<K>[]
  nameOf: (teamId: string) => string
  selected: string
  onSelect: (teamId: string) => void
}

/** Senaryodaki sonuçlar ve mevcut duruma göre farkları. Dar ekranda yalnızca ilk sütun ve şampiyonluk kalır. */
export function ResultsTable<K extends string>({ rows, outcomes, nameOf, selected, onSelect }: Props<K>) {
  const by = outcomes[0]!.key
  const sorted = [...rows].sort((a, b) => b.scenario[by] - a.scenario[by])
  const narrow = (o: OutcomeColumn<K>) => (o.key === by || o.key === 'title_prob' ? '' : fromSm)
  return (
    <TableFrame>
      <thead className="border-b border-line">
        <tr>
          <th scope="col" className={`${headCell} text-left`}>Takım</th>
          {outcomes.map((o) => <th key={o.key} scope="col" className={`${headCell} ${narrow(o)} text-right`}>{o.label}</th>)}
        </tr>
      </thead>
      <tbody>
        {sorted.map((r) => (
          <tr key={r.teamId} className={`border-b border-line last:border-0 ${r.teamId === selected ? 'bg-accent/10' : 'hover:bg-raised'}`}>
            <th scope="row" className={nameCell}>
              <button type="button" onClick={() => onSelect(r.teamId)} className="max-w-full cursor-pointer truncate hover:underline">{nameOf(r.teamId)}</button>
            </th>
            {outcomes.map((o) => (
              <td key={o.key} className={`${cell} ${narrow(o)}`}>
                <span className="font-semibold">{o.format(r.scenario[o.key])}</span>
                <span className="ml-2 inline-block w-11"><DeltaBadge value={r.delta[o.key] * o.scale} good={o.good} /></span>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </TableFrame>
  )
}
