import { useState } from 'react'
import { shortDate } from '../format'
import { msg } from '../i18n'
import { competitionName } from '../leagues'
import type { Result, TeamMatch } from '../matchPredictor'
import { link } from '../router'
import { OutcomeBar } from './OutcomeBar'
import { button, Change } from './ui'

// Yeşilden kırmızıya; derece ayrıca yazıyla da belirtilir.
const DIFFICULTY_STYLE = [
  'bg-up/30 text-up', 'bg-up/15 text-up', 'bg-raised text-ink', 'bg-down/15 text-down', 'bg-down/30 text-down',
]
const RESULTS: Record<Result, { key: 'won' | 'drawn' | 'lost'; style: string }> = {
  G: { key: 'won', style: 'bg-up/20 text-up' },
  B: { key: 'drawn', style: 'bg-raised text-ink' },
  M: { key: 'lost', style: 'bg-down/20 text-down' },
}

function Row({ m }: { m: TeamMatch }) {
  const { fixture: f, competition } = m.match
  const about = [shortDate(m.date), competitionName(competition), m.atHome ? msg.team.home : msg.team.away].join(', ')
  return (
    <a href={link.match(m.id)} className="-mx-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-md px-2 py-3 text-sm hover:bg-raised">
      <span className="flex min-w-0 items-center gap-3">
        {m.result && (
          <span className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${RESULTS[m.result].style}`}>
            <span aria-hidden="true">{msg.league[RESULTS[m.result].key]}</span><span className="sr-only">{msg.league[`${RESULTS[m.result].key}Hint`]}</span>
          </span>
        )}
        <span className="min-w-0">
          <span className="block truncate font-medium">{m.opponent.name}</span>
          <span className="block text-xs text-soft">{about}</span>
        </span>
      </span>
      {m.result
        ? <span className="text-right tabular-nums">
          <span className="block text-base font-semibold">
            {m.atHome ? `${f.home_goals} - ${f.away_goals}` : `${f.away_goals} - ${f.home_goals}`}
          </span>
          <span className="block text-xs whitespace-nowrap">{m.change === null ? <span className="text-soft">{msg.match.awardedShort}</span> : <>{msg.metric.powerShort} <Change value={m.change} /></>}</span>
        </span>
        : m.difficulty !== null && (
          <span className={`rounded px-2 py-1 text-xs font-semibold ${DIFFICULTY_STYLE[m.difficulty]}`}>{msg.team.difficulty[m.difficulty]}</span>
        )}
      {m.forecast && <span className="col-span-2"><OutcomeBar chances={m.forecast} team={m.atHome ? 'home' : 'away'} /></span>}
    </a>
  )
}

/** Her satır maçın sayfasına gider. Uzun liste `limit` satırla açılır. */
export function TeamFixtures({ matches, empty, limit = Infinity }: { matches: TeamMatch[]; empty: string; limit?: number }) {
  const [all, setAll] = useState(false)
  if (matches.length === 0) return <p className="py-6 text-center text-sm text-soft">{empty}</p>
  return (
    <>
      <ol className="divide-y divide-line">
        {matches.slice(0, all ? undefined : limit).map((m) => <li key={m.id}><Row m={m} /></li>)}
      </ol>
      {!all && matches.length > limit && (
        <button type="button" onClick={() => setAll(true)} className={`${button} mt-3 w-full`}>{msg.team.allMatches(matches.length)}</button>
      )}
    </>
  )
}
