import { useMemo } from 'react'
import { decimal, percent } from '../format'
import type { Team } from '../types'
import { useSort } from '../useSort'
import { cell, Change, nameCell, SortHeader, TableFrame } from './ui'

const COLUMNS = {
  name: (t: Team) => t.name,
  elo: (t: Team) => t.elo,
  change: (t: Team) => t.elo_delta_7d,
  played: (t: Team) => t.played,
  points: (t: Team) => t.points,
  expected: (t: Team) => t.expected_points,
  title: (t: Team) => t.title_prob,
  top4: (t: Team) => t.top4_prob,
  relegation: (t: Team) => t.relegation_prob,
}

export function LeagueTable({ teams, league }: { teams: Team[]; league: string }) {
  const own = useMemo(() => teams.filter((t) => t.league === league), [teams, league])
  const { sorted, sort } = useSort(own, COLUMNS, 'elo')
  return (
    <>
      <TableFrame minWidth="min-w-[860px]">
        <thead className="border-b border-line">
          <tr>
            <th scope="col" className="w-10 px-3 py-2.5 text-right text-xs font-medium text-soft">#</th>
            <SortHeader column="name" sort={sort} left>Takım</SortHeader>
            <SortHeader column="elo" sort={sort}>Elo</SortHeader>
            <SortHeader column="change" sort={sort} title="Son 7 gündeki Elo değişimi">7 gün</SortHeader>
            <SortHeader column="played" sort={sort} title="Oynanan maç">O</SortHeader>
            <SortHeader column="points" sort={sort}>Puan</SortHeader>
            <SortHeader column="expected" sort={sort} title="Simülasyona göre sezon sonu beklenen toplam puan">xPts</SortHeader>
            <SortHeader column="title" sort={sort} left>Şampiyonluk</SortHeader>
            <SortHeader column="top4" sort={sort}>İlk 4</SortHeader>
            <SortHeader column="relegation" sort={sort}>Küme düşme</SortHeader>
          </tr>
        </thead>
        <tbody>
          {sorted.map((t, i) => (
            <tr key={t.id} className="border-b border-line last:border-0 hover:bg-raised">
              <td className={`${cell} text-soft`}>{i + 1}</td>
              <th scope="row" className={nameCell}>{t.name}</th>
              <td className={`${cell} font-semibold`}>{Math.round(t.elo)}</td>
              <td className={cell}><Change value={t.elo_delta_7d} /></td>
              <td className={cell}>{t.played}</td>
              <td className={cell}>{t.points}</td>
              <td className={cell}>{decimal(t.expected_points)}</td>
              <td className="px-3 py-2.5">
                <div className="flex items-center gap-3">
                  <div aria-hidden="true" className="h-2 w-28 rounded-full bg-accent/15">
                    <div className="h-2 rounded-full bg-accent" style={{ width: `${t.title_prob * 100}%` }} />
                  </div>
                  <span className="w-14 text-right tabular-nums">{percent(t.title_prob)}</span>
                </div>
              </td>
              <td className={cell}>{percent(t.top4_prob)}</td>
              <td className={cell}>{percent(t.relegation_prob)}</td>
            </tr>
          ))}
        </tbody>
      </TableFrame>
      <p className="mt-2 text-xs text-soft">
        xPts, 10.000 simülasyonda takımın sezonu bitirdiği ortalama toplam puandır.
      </p>
    </>
  )
}
