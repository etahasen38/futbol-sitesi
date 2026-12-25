import { useMemo } from 'react'
import type { League } from '../data'
import { goalDifference } from '../format'
import { LEAGUES } from '../leagues'
import { link } from '../router'
import { recentForm, type FormMatch } from '../stats'
import type { Team } from '../types'
import { useSort } from '../useSort'
import { cell, Chance, fromLg, fromSm, headCell, heat, nameCell, SortHeader, TableFrame } from './ui'

const COLUMNS = {
  // Sıra küçükten büyüğe iyidir; eksiyle çevrilince ilk tıklamada lider üstte kalır.
  position: (t: Team) => -t.position,
  name: (t: Team) => t.name,
  played: (t: Team) => t.played,
  won: (t: Team) => t.won,
  drawn: (t: Team) => t.drawn,
  lost: (t: Team) => t.lost,
  difference: (t: Team) => t.goal_difference,
  points: (t: Team) => t.points,
  title: (t: Team) => t.title_prob,
  top4: (t: Team) => t.top4_prob,
  relegation: (t: Team) => t.relegation_prob,
}

const RESULTS = {
  G: { name: 'galibiyet', style: 'bg-up/20 text-up' },
  B: { name: 'beraberlik', style: 'bg-line text-ink' },
  M: { name: 'mağlubiyet', style: 'bg-down/20 text-down' },
}

function Form({ matches }: { matches: FormMatch[] }) {
  if (matches.length === 0) return <span className="text-soft">—</span>
  return (
    <ol className="flex gap-1">
      {matches.map((m) => (
        <li key={m.id} title={`${m.opponent}, ${m.score}`}
          className={`flex size-5 items-center justify-center rounded-full text-[0.6875rem] font-semibold ${RESULTS[m.result].style}`}>
          <span aria-hidden="true">{m.result}</span>
          <span className="sr-only">{RESULTS[m.result].name}, {m.opponent}, {m.score}</span>
        </li>
      ))}
    </ol>
  )
}

const TOP = 'shadow-[inset_3px_0_0_var(--color-accent)]'
const BOTTOM = 'shadow-[inset_3px_0_0_var(--color-down)]'

export function StandingsTable({ league }: { league: League }) {
  const { teams } = league
  const { sorted, sort } = useSort(teams, COLUMNS, 'position')
  const form = useMemo(() => recentForm(league), [league])
  const safe = teams.length - (LEAGUES[league.id]?.relegationSlots ?? 0)
  const edge = (position: number) => (position <= 4 ? TOP : position > safe ? BOTTOM : '')
  return (
    <div>
      <TableFrame>
        <caption className="sr-only">Puan durumu</caption>
        <thead className="border-b border-line">
          <tr>
            <SortHeader column="position" sort={sort} title="Sıra">#</SortHeader>
            <SortHeader column="name" sort={sort} left>Takım</SortHeader>
            <SortHeader column="played" sort={sort} title="Oynanan maç">O</SortHeader>
            <SortHeader column="won" sort={sort} title="Galibiyet" className={fromLg}>G</SortHeader>
            <SortHeader column="drawn" sort={sort} title="Beraberlik" className={fromLg}>B</SortHeader>
            <SortHeader column="lost" sort={sort} title="Mağlubiyet" className={fromLg}>M</SortHeader>
            <SortHeader column="difference" sort={sort} title="Averaj" className={fromSm}>Av</SortHeader>
            <SortHeader column="points" sort={sort} title="Puan">P</SortHeader>
            <th scope="col" title="En yeni maç sağda" className={`${headCell} ${fromLg} text-left`}>Son 5 maç</th>
            <SortHeader column="title" sort={sort}><span className="sm:hidden">Şamp.</span><span className="max-sm:hidden">Şampiyonluk</span></SortHeader>
            <SortHeader column="top4" sort={sort}>İlk 4</SortHeader>
            <SortHeader column="relegation" sort={sort} title="Doğrudan küme düşme; play-off sırası dahil değil" className={fromSm}>Düşme</SortHeader>
          </tr>
        </thead>
        <tbody>
          {sorted.map((t) => (
            <tr key={t.id} className="border-b border-line last:border-0 hover:bg-raised">
              <td className={`${cell} text-soft ${edge(t.position)}`}>{t.position}</td>
              <th scope="row" className={nameCell}>
                <a href={link.team(t.id)} className="hover:underline">{t.name}</a>
              </th>
              <td className={cell}>{t.played}</td>
              <td className={`${cell} ${fromLg}`}>{t.won}</td>
              <td className={`${cell} ${fromLg}`}>{t.drawn}</td>
              <td className={`${cell} ${fromLg}`}>{t.lost}</td>
              <td className={`${cell} ${fromSm}`} title={`${t.goals_for} attı, ${t.goals_against} yedi`}>{goalDifference(t.goal_difference)}</td>
              <td className={`${cell} text-base font-bold`}>{t.points}</td>
              <td className={`px-3 py-3 ${fromLg}`}><Form matches={form.get(t.id) ?? []} /></td>
              <td className={cell} style={heat(t.title_prob)}><Chance value={t.title_prob} /></td>
              <td className={cell} style={heat(t.top4_prob)}><Chance value={t.top4_prob} /></td>
              <td className={`${cell} ${fromSm}`} style={heat(t.relegation_prob, 'down')}><Chance value={t.relegation_prob} /></td>
            </tr>
          ))}
        </tbody>
      </TableFrame>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-soft">
        <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-[3px] bg-accent" />İlk 4</span>
        <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-[3px] bg-down" />Doğrudan düşme</span>
        <span>Yüzdeler, sezon sonu için hesaplanan olasılıklardır. Her gece güncellenir.</span>
      </div>
    </div>
  )
}
