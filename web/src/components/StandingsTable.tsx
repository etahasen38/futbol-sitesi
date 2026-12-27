import { useMemo } from 'react'
import type { League } from '../data'
import { goalDifference } from '../format'
import { msg } from '../i18n'
import { LEAGUES } from '../leagues'
import { link } from '../router'
import { recentForm, type FormMatch } from '../stats'
import type { Team } from '../types'
import { useSort } from '../useSort'
import { cell, Chance, fromLg, fromSm, headCell, heat, nameCell, tapLink, SortHeader, TableFrame } from './ui'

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
  G: { key: 'won', style: 'bg-up/20 text-up' },
  B: { key: 'drawn', style: 'bg-line text-ink' },
  M: { key: 'lost', style: 'bg-down/20 text-down' },
} as const

function Form({ matches }: { matches: FormMatch[] }) {
  if (matches.length === 0) return <span className="text-soft">—</span>
  return (
    <ol className="flex gap-1">
      {matches.map((m) => (
        <li key={m.id} title={`${m.opponent}, ${m.score}`}
          className={`flex size-5 items-center justify-center rounded-full text-[0.6875rem] font-semibold ${RESULTS[m.result].style}`}>
          <span aria-hidden="true">{msg.league[RESULTS[m.result].key]}</span>
          <span className="sr-only">{msg.league[`${RESULTS[m.result].key}Hint`]}, {m.opponent}, {m.score}</span>
        </li>
      ))}
    </ol>
  )
}

/** Rakipleri bilinmeyen kısa form: "GGBMG" */
export function ResultLetters({ form }: { form: string }) {
  if (!form) return <span className="text-soft">—</span>
  return (
    <span className="inline-flex gap-1">
      {[...form].map((letter, i) => {
        const { key, style } = RESULTS[letter as keyof typeof RESULTS]
        return (
          <span key={i} title={msg.league[`${key}Hint`]} className={`flex size-5 items-center justify-center rounded-full text-[0.6875rem] font-semibold ${style}`}>
            <span aria-hidden="true">{msg.league[key]}</span><span className="sr-only">{msg.league[`${key}Hint`]}</span>
          </span>
        )
      })}
    </span>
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
        <caption className="sr-only">{msg.league.standings}</caption>
        <thead className="border-b border-line">
          <tr>
            <SortHeader column="position" sort={sort} title={msg.common.rank}>#</SortHeader>
            <SortHeader column="name" sort={sort} left>{msg.common.team}</SortHeader>
            <SortHeader column="played" sort={sort} title={msg.league.playedHint}>{msg.league.played}</SortHeader>
            <SortHeader column="won" sort={sort} title={msg.league.wonHint} className={fromLg}>{msg.league.won}</SortHeader>
            <SortHeader column="drawn" sort={sort} title={msg.league.drawnHint} className={fromLg}>{msg.league.drawn}</SortHeader>
            <SortHeader column="lost" sort={sort} title={msg.league.lostHint} className={fromLg}>{msg.league.lost}</SortHeader>
            <SortHeader column="difference" sort={sort} title={msg.league.differenceHint} className={fromSm}>{msg.league.difference}</SortHeader>
            <SortHeader column="points" sort={sort} title={msg.league.pointsHint}>{msg.league.points}</SortHeader>
            <th scope="col" title={msg.league.formHint} className={`${headCell} ${fromLg} text-left`}>{msg.league.form}</th>
            <SortHeader column="title" sort={sort}><span className="sm:hidden">{msg.outcomeShort.title_prob}</span><span className="max-sm:hidden">{msg.outcome.title_prob}</span></SortHeader>
            <SortHeader column="top4" sort={sort} className={fromSm}>{msg.outcome.top4_prob}</SortHeader>
            <SortHeader column="relegation" sort={sort} title={msg.league.relegationHint} className={fromSm}>{msg.outcome.relegation_prob}</SortHeader>
          </tr>
        </thead>
        <tbody>
          {sorted.map((t) => (
            <tr key={t.id} className="border-b border-line last:border-0 hover:bg-raised">
              <td className={`${cell} text-soft ${edge(t.position)}`}>{t.position}</td>
              <th scope="row" className={nameCell}>
                <a href={link.team(t.id)} className={tapLink}>{t.name}</a>
              </th>
              <td className={cell}>{t.played}</td>
              <td className={`${cell} ${fromLg}`}>{t.won}</td>
              <td className={`${cell} ${fromLg}`}>{t.drawn}</td>
              <td className={`${cell} ${fromLg}`}>{t.lost}</td>
              <td className={`${cell} ${fromSm}`} title={msg.league.goals(t.goals_for, t.goals_against)}>{goalDifference(t.goal_difference)}</td>
              <td className={`${cell} text-base font-bold`}>{t.points}</td>
              <td className={`px-3 py-3 ${fromLg}`}><Form matches={form.get(t.id) ?? []} /></td>
              <td className={cell} style={heat(t.title_prob)}><Chance value={t.title_prob} /></td>
              <td className={`${cell} ${fromSm}`} style={heat(t.top4_prob)}><Chance value={t.top4_prob} /></td>
              <td className={`${cell} ${fromSm}`} style={heat(t.relegation_prob, 'down')}><Chance value={t.relegation_prob} /></td>
            </tr>
          ))}
        </tbody>
      </TableFrame>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-soft">
        <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-[3px] bg-accent" />{msg.outcome.top4_prob}</span>
        <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-[3px] bg-down" />{msg.league.direct}</span>
        <span>{msg.league.note}</span>
      </div>
    </div>
  )
}
