import { useMemo } from 'react'
import type { League } from '../data'
import { clock, shortDate } from '../format'
import { roundMatches } from '../matchPredictor'
import { link } from '../router'
import { OutcomeBar } from './OutcomeBar'

const SIDES = ['home', 'away'] as const

/** Haftanın maçları: oynananda skor, gelecekte 1/X/2 ihtimalleri. Her satır maçın sayfasına gider. */
export function RoundFixtures({ league, week }: { league: League; week: number }) {
  const matches = useMemo(() => roundMatches(league, week), [league, week])
  return (
    <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {matches.map(({ match, forecast }) => {
        const f = match.fixture
        const done = f.status === 'FINISHED'
        const gap = done ? f.home_goals! - f.away_goals! : 0
        const won = { home: gap > 0, away: gap < 0 }
        return (
          <li key={f.id}>
            <a href={link.match(f.id)} className="block h-full rounded-lg border border-line px-3 py-2.5 text-sm hover:bg-raised">
              <span className="block text-xs text-soft">{shortDate(f.date)}{!done && `, ${clock(f.date)}`}</span>
              {SIDES.map((s) => (
                <span key={s} className={`mt-1 flex items-baseline justify-between gap-3 ${done && !won[s] ? 'text-soft' : ''}`}>
                  <span className={`min-w-0 truncate ${won[s] ? 'font-semibold' : ''}`}>{match[s].name}</span>
                  {done && <span className={`tabular-nums ${won[s] ? 'font-bold' : 'font-semibold'}`}>{f[`${s}_goals`]}</span>}
                </span>
              ))}
              {forecast && <span className="mt-2 block"><OutcomeBar chances={forecast} /></span>}
            </a>
          </li>
        )
      })}
    </ul>
  )
}
