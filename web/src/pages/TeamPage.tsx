import { useEffect, useMemo } from 'react'
import { LineChart } from '../components/LineChart'
import { LineCards, StrengthMap } from '../components/Strength'
import { TeamFixtures } from '../components/TeamFixtures'
import { button, cell, Change, fromLg, fromSm, nameCell, Notice, Panel, SortHeader, Stat, SubTabs, tapLink, TableFrame } from '../components/ui'
import { useLeagues, useTournaments, type Index, type League } from '../data'
import { decimal, euroMillions, integer, percent, power } from '../format'
import { msg } from '../i18n'
import { leagueName } from '../leagues'
import { teamMatches } from '../matchPredictor'
import { link } from '../router'
import { applyMeta, cupTeamMeta, routeMeta } from '../seo'
import { POSITIONS, type Player, type Position, type Team } from '../types'
import { useSort } from '../useSort'
import { countryName } from '../countries'
import { PlayerCards } from '../components/PlayerCards'
import { PositionText } from '../components/PositionText'

const COLUMNS = {
  name: (p: Player) => p.name,
  position: (p: Player) => POSITIONS.indexOf(p.primary_position),
  age: (p: Player) => p.age,
  minutes: (p: Player) => p.minutes_season,
  elo: (p: Player) => p.player_elo,
  impact: (p: Player) => p.impact_elo,
  value: (p: Player) => p.market_value_eur,
}

function Squad({ players }: { players: Player[] }) {
  const { sorted, sort } = useSort(players, COLUMNS, 'value')
  return (
    <>
    <PlayerCards sort={{ value: sort.key, onChange: (key) => key !== sort.key && sort.toggle(key as keyof typeof COLUMNS), options: [
      ['value', msg.metric.value], ['elo', msg.metric.power], ['impact', msg.metric.impact], ['age', msg.common.age], ['position', msg.common.position]] }}
      players={sorted.map((p) => ({
        id: p.id, name: p.name, position: p.primary_position, estimated: p.position_estimated,
        note: [p.age !== null && msg.common.yearsShort(p.age), p.nationality && countryName(p.nationality)].filter(Boolean).join(', '),
        stats: [[msg.metric.power, power(p.player_elo)], [msg.metric.impact, decimal(p.impact_elo)], [msg.common.minutes, integer(p.minutes_season)], [msg.metric.valueShort, euroMillions(p.market_value_eur)]],
      }))} />
    <div className={fromSm}>
    <TableFrame>
      <thead className="border-b border-line">
        <tr>
          <SortHeader column="name" sort={sort} left>{msg.common.player}</SortHeader>
          <SortHeader column="position" sort={sort} left className={fromSm}>{msg.common.position}</SortHeader>
          <SortHeader column="age" sort={sort} className={fromSm}>{msg.common.age}</SortHeader>
          <SortHeader column="minutes" sort={sort} title={msg.team.minutesHint} className={fromLg}>{msg.common.minutes}</SortHeader>
          <SortHeader column="elo" sort={sort}>{msg.metric.power}</SortHeader>
          <SortHeader column="impact" sort={sort} title={msg.metric.impactHint} className={fromSm}>{msg.metric.impact}</SortHeader>
          <SortHeader column="value" sort={sort}>{msg.metric.value}</SortHeader>
        </tr>
      </thead>
      <tbody>
        {sorted.map((p) => (
          <tr key={p.id} className="border-b border-line last:border-0 hover:bg-raised">
            <th scope="row" className={nameCell}><a href={link.player(p.id)} className="hover:underline">{p.name}</a></th>
            <td className={`px-3 py-3 whitespace-nowrap ${fromSm}`}><PositionText player={p} /></td>
            <td className={`${cell} ${fromSm}`}>{p.age ?? '—'}</td>
            <td className={`${cell} ${fromLg}`}>{integer(p.minutes_season)}</td>
            <td className={cell}>{power(p.player_elo)}</td>
            <td className={`${cell} ${fromSm}`}>{decimal(p.impact_elo)}</td>
            <td className={`${cell} font-semibold`}>{euroMillions(p.market_value_eur)}</td>
          </tr>
        ))}
      </tbody>
    </TableFrame>
    </div>
    </>
  )
}

function Fixtures({ matches }: { matches: ReturnType<typeof teamMatches> }) {
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Panel title={msg.team.upcomingAll} note={`${msg.team.upcomingNote} ${msg.match.estimate}`}>
        <TeamFixtures matches={matches.upcoming} empty={msg.team.noUpcoming} limit={8} />
      </Panel>
      <Panel title={msg.team.played} note={msg.team.playedNote}>
        <TeamFixtures matches={matches.played} empty={msg.team.noPlayed} limit={8} />
      </Panel>
    </div>
  )
}

function Profile({ team, league, view }: { team: Team; league: League; view: 'fixtures' | null }) {
  const cups = useTournaments()
  const matches = useMemo(() => cups.data && teamMatches(team.id, league, cups.data), [team, league, cups.data])
  const loading = <Notice error={cups.error}>{msg.site.loadingName(msg.team.fixtures)}</Notice>
  const squad = useMemo(() => league.players.filter((p) => p.team_id === team.id), [league, team])
  const people = (position: Position) => {
    const { slots, starters, reserves } = team.depth_chart.positions[position]
    const known = (list: { id: string }[]) => list.flatMap(({ id }) => squad.find((p) => p.id === id) ?? [])
    return [{ label: slots ? msg.strength.starters : msg.strength.canPlay, players: known(starters) }, { label: msg.strength.reserves, players: known(reserves).slice(0, 3) }]
  }
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-line bg-panel p-5">
        <h1 tabIndex={-1} className="text-2xl font-semibold outline-none sm:text-3xl">{team.name}</h1>
        <p className="mt-1 text-sm text-soft">
          <a href={link.league(league.id)} className={`text-ink underline decoration-line underline-offset-4 hover:decoration-ink ${tapLink}`}>{leagueName(league.id)}</a>
          {`, ${msg.team.summary(team.position, team.played, team.points)}`}
        </p>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
          <Stat label={msg.metric.power} sub={<>{msg.common.sevenDays}: <Change value={team.elo_delta_7d} /></>}>{power(team.elo)}</Stat>
          <Stat label={msg.metric.squadValue} sub={msg.common.players(team.squad_size)}>{euroMillions(team.total_market_value_eur)}</Stat>
          <Stat label={msg.team.averageAge}>{team.avg_age === null ? '—' : decimal(team.avg_age)}</Stat>
          <Stat label={msg.outcome.title_prob} sub={msg.team.chances(percent(team.top4_prob), percent(team.relegation_prob))}>{percent(team.title_prob)}</Stat>
        </dl>
      </section>
      <SubTabs label={msg.team.view} tabs={[
        { name: msg.team.overview, href: link.team(team.id), active: !view },
        { name: msg.team.fixtures, href: link.team(team.id, 'fixtures'), active: !!view },
      ]} />
      {view ? (matches ? <Fixtures matches={matches} /> : loading) : <>
      <Panel title={msg.metric.map} action={<a href={link.simulator(league.id, undefined, team.id)} className={button}>{msg.team.simulate}</a>}
        note={msg.strength.note}>
        <div className="space-y-5">
          <LineCards strength={team.positional_strength} />
          <StrengthMap strength={team.positional_strength} people={people} />
        </div>
      </Panel>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title={msg.common.powerHistory} note={msg.team.historyNote}>
          <LineChart label={msg.common.powerHistoryOf(team.name)} format={power}
            series={[{ name: msg.metric.power, color: 'var(--color-accent)', points: team.elo_history.map((h) => ({ date: h.date, value: h.elo })) }]} />
        </Panel>
        <Panel title={msg.team.upcoming} note={msg.team.upcomingNote}
          action={<a href={link.team(team.id, 'fixtures')} className={button}>{msg.team.fixtures}</a>}>
          {matches ? <TeamFixtures matches={matches.upcoming.slice(0, 5)} empty={msg.team.noUpcoming} /> : loading}
        </Panel>
      </div>
      <Panel title={msg.team.squad} note={msg.team.squadNote}>
        <Squad players={squad} />
      </Panel>
      </>}
    </div>
  )
}

/** On ligin dışından kupaya katılan takım: kadro verisi yoktur, kupadaki durumu ve maçları gösterilir. */
function CupTeamPage({ id }: { id: string }) {
  const { data, error } = useTournaments()
  const cup = data?.tournaments.find((t) => t.teams.some((x) => x.id === id))
  const team = cup?.teams.find((t) => t.id === id)
  const matches = useMemo(() => data && teamMatches(id, null, data), [id, data])
  useEffect(() => {
    if (cup && team) applyMeta(cupTeamMeta(team, cup.id))
    else if (data) applyMeta(routeMeta({ page: 'team', id, query: new URLSearchParams() }))
  }, [cup, team, data])
  if (!data) return <Notice error={error}>{msg.site.loadingName(msg.common.team)}</Notice>
  if (!cup || !team) return <Notice>{msg.team.missing}</Notice>
  const row = cup.standings.find((r) => r.team_id === id)!
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-line bg-panel p-5">
        <h1 tabIndex={-1} className="text-2xl font-semibold outline-none sm:text-3xl">{team.name}</h1>
        <p className="mt-1 text-sm text-soft">
          <a href={link.uefa(cup.id)} className={`text-ink underline decoration-line underline-offset-4 hover:decoration-ink ${tapLink}`}>{msg.cups[cup.id]}</a>
        </p>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
          <Stat label={msg.metric.power}>{power(team.elo)}</Stat>
          <Stat label={msg.team.cupRank} sub={msg.team.cupPoints(row.played, row.points)}>{msg.player.rank(row.position)}</Stat>
          <Stat label={msg.outcome.top8_prob}>{percent(row.top8_prob)}</Stat>
          <Stat label={msg.outcome.title_prob}>{percent(row.title_prob)}</Stat>
        </dl>
        <p className="mt-4 text-xs text-soft">{msg.team.outside}</p>
      </section>
      <Fixtures matches={matches!} />
    </div>
  )
}

export function TeamPage({ id, query, index }: { id: string; query: URLSearchParams; index: Index }) {
  const entry = index.byId.get(id)
  const known = entry?.type === 'team'
  const { leagues, error } = useLeagues(known ? [entry.league] : [])
  if (!known) return <CupTeamPage key={id} id={id} />
  const league = leagues.get(entry.league)
  const team = league?.teams.find((t) => t.id === id)
  if (!league || !team) return <Notice error={error}>{msg.site.loadingName(entry.name)}</Notice>
  return <Profile key={id} team={team} league={league} view={query.get('view') === 'fixtures' ? 'fixtures' : null} />
}
