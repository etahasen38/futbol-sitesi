import { useEffect, useMemo } from 'react'
import { MatchPreview, type Squads } from '../components/MatchPreview'
import { MatchSummary } from '../components/MatchSummary'
import { button, Notice, tapLink } from '../components/ui'
import { useLeagues, useMatchPlayers, useTournaments, type Index } from '../data'
import { power, shortDate } from '../format'
import { msg } from '../i18n'
import { competitionName } from '../leagues'
import { findMatch, matchCompetition, predict, type Match, type MatchTeam } from '../matchPredictor'
import { link, readScenario, replace } from '../router'
import { applyMeta, matchMeta, routeMeta } from '../seo'
import type { CupId } from '../types'

/** `inCup`: kupanın ana turundaki takım; on ligin dışından olsa da sayfası vardır. */
function TeamName({ team, index, inCup, right }: { team: MatchTeam; index: Index; inCup: boolean; right?: boolean }) {
  return (
    <div className={`min-w-0 ${right ? 'text-right' : ''}`}>
      <p className="leading-tight font-semibold break-words sm:text-2xl">
        {index.byId.has(team.id) || inCup ? <a href={link.team(team.id)} className={tapLink}>{team.name}</a> : team.name}
      </p>
      {team.elo !== null && <p className="mt-1 text-xs text-soft tabular-nums sm:text-sm">{msg.metric.power} {power(team.elo)}</p>}
    </div>
  )
}

function Header({ match, competition, index }: { match: Match; competition: string; index: Index }) {
  const { fixture: f, home, away } = match
  const { code, cup } = matchCompetition(f.id)!
  const done = f.status === 'FINISHED'
  const winner = f.advances && match[f.advances].name
  return (
    <section className="rounded-xl border border-line bg-panel p-5">
      <h1 tabIndex={-1} className="sr-only">{msg.match.versus(home.name, away.name)}</h1>
      <p className="mb-4 text-center text-sm text-soft">
        <a href={cup ? link.uefa(code as CupId) : link.league(code)} className={`text-ink underline decoration-line underline-offset-4 hover:decoration-ink ${tapLink}`}>{competition}</a>
        {`, ${shortDate(f.date, true)}`}
      </p>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-6">
        <TeamName team={done ? { ...home, elo: null } : home} index={index} inCup={!!match.stage} />
        <p className={`text-center font-semibold whitespace-nowrap tabular-nums ${done ? 'text-2xl sm:text-5xl' : 'text-xl text-soft'}`}>
          {done ? <><span className="sr-only">{msg.match.result}: </span>{f.home_goals} - {f.away_goals}</> : '-'}
        </p>
        <TeamName team={done ? { ...away, elo: null } : away} index={index} inCup={!!match.stage} right />
      </div>
      {f.extra_time && <p className="mt-3 text-center text-xs text-soft">{[msg.match.extraTime, winner && msg.match.penalties(winner)].filter(Boolean).join(', ')}</p>}
    </section>
  )
}

export function MatchPage({ id, query, index }: { id: string; query: URLSearchParams; index: Index }) {
  const { code, cup } = matchCompetition(id)!
  const cups = useTournaments(cup)
  const own = useLeagues(cup ? [] : [code])
  const source = cup ? cups.data : own.leagues.get(code)
  const match = useMemo(() => source && findMatch(id, source), [source, id])
  const upcoming = match?.fixture.status === 'SCHEDULED'

  // Kadrolar yalnızca önizlemede gerekir; kupada iki takımın ligi ayrı ayrı iner.
  const codes = match && upcoming ? [match.home, match.away].flatMap((t) => index.byId.get(t.id)?.league ?? []) : []
  const squadLeagues = useLeagues(codes)
  const lineups = useMatchPlayers(match && !upcoming ? code : null)

  const forecast = useMemo(() => match ? predict(match) : null, [match])
  const missing = !!source && !match
  useEffect(() => {
    if (match) applyMeta(matchMeta(match, forecast))
    else if (missing) applyMeta(routeMeta({ page: 'match', id, query }))
  }, [match, forecast, missing])

  const { leagues, ready } = squadLeagues
  const squads = useMemo((): Squads | null => {
    if (!match || !ready) return null
    const squad = (t: MatchTeam) => {
      const league = leagues.get(index.byId.get(t.id)?.league ?? '')
      const team = league?.teams.find((x) => x.id === t.id)
      return league && team ? { team, players: league.players.filter((p) => p.team_id === t.id) } : null
    }
    return { home: squad(match.home), away: squad(match.away) }
  }, [match, ready, leagues, index])
  const removed = useMemo(() => {
    const known = new Set([squads?.home, squads?.away].flatMap((s) => s?.players.map((p) => p.id) ?? []))
    return readScenario(query).removedPlayerIds.filter((p) => known.has(p))
  }, [query, squads])

  if (!source) return <Notice error={cup ? cups.error : own.error}>{msg.site.loadingName(msg.match.loading)}</Notice>
  if (!match) return <Notice>{msg.match.missing}</Notice>
  const competition = [competitionName(match.competition), match.stage && msg.match.stages[match.stage]].filter(Boolean).join(', ')
  return (
    <div className="space-y-6">
      <Header match={match} competition={competition} index={index} />
      {!upcoming ? <MatchSummary match={match} forecast={forecast} lineups={lineups.data} error={lineups.error} index={index} />
        : !squads || !forecast ? <Notice error={squadLeagues.error}>{msg.site.loadingName(msg.match.loading)}</Notice>
          : <MatchPreview match={match} forecast={forecast} squads={squads} removed={removed} competition={competition} index={index}
            onRemoved={(out) => replace(link.match(id, { removedPlayerIds: out, transferredPlayers: [] }))} />}
      {upcoming && squads?.home && squads.away && (
        <p className="text-center"><a href={link.matchSimulator(match.home.id, match.away.id)} className={button}>{msg.match.open}</a></p>
      )}
    </div>
  )
}
