import type { Index } from '../data'
import { decimal, percentShort, power } from '../format'
import { msg } from '../i18n'
import type { Forecast, Match } from '../matchPredictor'
import { link } from '../router'
import type { MatchPlayer, MatchPlayers } from '../types'
import { Chances, type Side } from './MatchPreview'
import { cell, Change, headCell, Notice, Panel, Stat, tapLink } from './ui'

const SIDES = ['home', 'away'] as const

function Expectation({ match, forecast }: { match: Match; forecast: Forecast }) {
  const { home_goals, away_goals, extra_time } = match.fixture
  const gap = home_goals! - away_goals!
  const actual = gap > 0 ? 'home' : gap < 0 ? 'away' : 'draw'
  const chance = forecast[actual]
  const verdict = chance >= 0.45 ? 'expected' : chance >= 0.25 ? 'possible' : 'surprise'
  const outcome = actual === 'draw' ? msg.match.draw : msg.match.wins(match[actual].name)
  return (
    <Panel title={msg.match.expectation} note={`${msg.match.eloNote} ${msg.match.estimate}`}>
      {/* İhtimaller 90 dakika içindir, uzatmaya giden maçın skoruyla karşılaştırılmaz. */}
      {!extra_time && (
        <p className="mb-4 text-sm">
          <span className="mr-2 inline-block rounded bg-raised px-2 py-1 text-xs font-semibold">{msg.match.verdict[verdict]}</span>
          {msg.match.given(outcome, percentShort(chance))}
        </p>
      )}
      <Chances match={match} forecast={forecast} />
      <table className="mt-5 w-full text-sm">
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className={`${headCell} pl-0! text-left`}>{msg.match.goalsRow}</th>
            <th scope="col" className={`${headCell} text-right`}>{msg.match.expected}</th>
            <th scope="col" className={`${headCell} pr-0! text-right`}>{msg.match.actual}</th>
          </tr>
        </thead>
        <tbody>
          {SIDES.map((s) => (
            <tr key={s} className="border-b border-line last:border-0">
              <th scope="row" className="py-3 text-left font-medium">{match[s].name}</th>
              <td className={cell}>{decimal(forecast.goals[s])}</td>
              <td className={`${cell} pr-0! font-semibold`}>{match.fixture[`${s}_goals`]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  )
}

function Cards({ yellow, red }: { yellow: number; red: number }) {
  return (
    <>
      {yellow > 0 && <span role="img" aria-label={msg.match.yellow} title={msg.match.yellow} className="ml-1.5 inline-block h-3 w-2 rounded-[2px] bg-mid align-middle" />}
      {red > 0 && <span role="img" aria-label={msg.match.red} title={msg.match.red} className="ml-1.5 inline-block h-3 w-2 rounded-[2px] bg-down align-middle" />}
    </>
  )
}

function Lineup({ name, rows, index }: { name: string; rows: MatchPlayer[]; index: Index }) {
  return (
    <div className="min-w-0">
      <h3 className="mb-1 text-sm font-semibold">{name}</h3>
      {rows.length === 0 ? <p className="py-2 text-sm text-soft">{msg.match.noTeamLineup}</p> : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line">
              <th scope="col" className={`${headCell} pl-0! text-left`}>{msg.common.player}</th>
              <th scope="col" title={msg.common.minutes} className={`${headCell} text-right`}>{msg.match.minutesShort}</th>
              <th scope="col" title={msg.common.goals} className={`${headCell} text-right`}>{msg.match.goalsShort}</th>
              <th scope="col" title={msg.common.assists} className={`${headCell} pr-0! text-right`}>{msg.match.assistsShort}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([id, player, position, minutes, goals, assists, ownGoals, yellow, red], i) => (
              <tr key={id} className={`border-b last:border-0 ${position && rows[i + 1] && !rows[i + 1]![2] ? 'border-soft/60' : 'border-line'}`}>
                <th scope="row" className="w-full max-w-0 py-3 text-left font-medium">
                  <span className="flex items-center gap-2">
                    <span title={position ? msg.positions[position] : msg.match.substitute} className="w-10 shrink-0 text-xs text-soft">{position ?? msg.match.subShort}</span>
                    <span className="min-w-0 max-sm:break-words sm:truncate">
                      {index.byId.has(id) ? <a href={link.player(id)} className={tapLink}>{player}</a> : player}
                      <Cards yellow={yellow} red={red} />
                      {ownGoals > 0 && <span className="ml-1.5 text-xs font-normal text-down">{msg.match.ownGoal}{ownGoals > 1 && ` ${ownGoals}`}</span>}
                    </span>
                  </span>
                </th>
                <td className={`${cell} text-soft`}>{minutes}</td>
                <td className={`${cell} ${goals ? 'font-semibold' : 'text-soft'}`}>{goals}</td>
                <td className={`${cell} pr-0! ${assists ? 'font-semibold' : 'text-soft'}`}>{assists}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

export function MatchSummary({ match, forecast, lineups, error, index }: {
  match: Match; forecast: Forecast | null; lineups: MatchPlayers | null; error: string | null; index: Index
}) {
  const f = match.fixture
  const rows = lineups?.matches.find((m) => m.id === f.id)
  const change = (side: Side) => (f.elo_change === null ? null : f.elo_change * (side === 'home' ? 1 : -1))
  return (
    <div className="space-y-6">
      {forecast
        ? <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Expectation match={match} forecast={forecast} />
          <Panel title={msg.match.powerChange}>
            <dl className="grid grid-cols-2 gap-4 lg:grid-cols-1">
              {SIDES.map((s) => (
                <Stat key={s} label={match[s].name} sub={msg.match.before(power(f[`${s}_elo`]!))}><Change value={change(s)} /></Stat>
              ))}
            </dl>
          </Panel>
        </div>
        : <p className="rounded-xl border border-line bg-panel p-4 text-sm text-soft">{msg.match.awarded}</p>}
      <Panel title={msg.match.lineups} note={rows && msg.match.lineupsNote}>
        {!lineups ? <Notice error={error}>{msg.site.loadingName(msg.match.lineups)}</Notice>
          : !rows ? <p className="py-4 text-sm text-soft">{msg.match.noLineup}</p>
            : <div className="grid gap-8 lg:grid-cols-2">{SIDES.map((s) => <Lineup key={s} name={match[s].name} rows={rows[s]} index={index} />)}</div>}
      </Panel>
    </div>
  )
}
