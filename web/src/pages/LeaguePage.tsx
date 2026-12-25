import { useMemo, useState } from 'react'
import { LeagueTable } from '../components/LeagueTable'
import { StandingsTable } from '../components/StandingsTable'
import { Change, Highlights, Notice, Panel, SubTabs, Toggle, ValueChange } from '../components/ui'
import { useLeagues, type League } from '../data'
import { percent, power } from '../format'
import { msg } from '../i18n'
import { leagueName } from '../leagues'
import { link } from '../router'
import { movers } from '../stats'
import type { Player, Team } from '../types'

function MoverList({ title, players, teams, by }: { title: string; players: Player[]; teams: Map<string, string>; by: 'elo' | 'value' }) {
  return (
    <div className="min-w-0">
      <h3 className="mb-1 text-sm text-soft">{title}</h3>
      {players.length === 0 && <p className="py-3 text-sm text-soft">{msg.league.nobody}</p>}
      <ol className="divide-y divide-line">
        {players.map((p) => (
          <li key={p.id} className="relative flex items-center justify-between gap-3 py-2 text-sm">
            <span className="min-w-0">
              <a href={link.player(p.id)} className="block truncate font-medium hover:underline max-md:after:absolute max-md:after:inset-0 max-md:after:content-['']">{p.name}</a>
              <span className="block truncate text-xs text-soft">{teams.get(p.team_id)}, {p.primary_position}</span>
            </span>
            <span className="whitespace-nowrap tabular-nums">
              {by === 'elo' ? <Change value={p.elo_delta_7d} /> : <ValueChange value={p.value_delta_7d} />}
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}

function MoversPanel({ league }: { league: League }) {
  const [by, setBy] = useState<'elo' | 'value'>('value')
  const { up, down } = useMemo(() => movers(league.players, by), [league, by])
  const teams = useMemo(() => new Map(league.teams.map((t) => [t.id, t.name])), [league])
  return (
    <Panel title={msg.league.movers}
      action={<Toggle label={msg.league.by} options={{ value: msg.metric.valueShort, elo: msg.metric.powerShort }} value={by} onChange={setBy} />}
      note={msg.league.moversNote}>
      {up.length + down.length === 0
        ? <p className="py-6 text-center text-sm text-soft">{msg.league.noMatches}</p>
        : <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
          <MoverList title={msg.league.up} players={up} teams={teams} by={by} />
          <MoverList title={msg.league.down} players={down} teams={teams} by={by} />
        </div>}
    </Panel>
  )
}

export function LeaguePage({ code, simulator }: { code: string; simulator: string }) {
  const { leagues, error } = useLeagues([code])
  const league = leagues.get(code)
  const [view, setView] = useState<'standings' | 'power'>('standings')
  if (!league) return <Notice error={error}>{msg.site.loadingName(leagueName(code))}</Notice>
  const top = (of: (t: Team) => number) => league.teams.reduce((a, b) => (of(b) > of(a) ? b : a))
  const favourite = top((t) => t.title_prob)
  const strongest = top((t) => t.elo)
  const best = top((t) => t.elo_delta_7d ?? 0)
  const riser = (best.elo_delta_7d ?? 0) > 0 ? best : undefined
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{leagueName(code)}</h1>
      <SubTabs label={msg.league.view} tabs={[
        { name: msg.league.standings, href: link.league(code), active: true },
        { name: msg.league.whatIf, href: simulator, active: false },
      ]} />
      <Highlights items={[
        { label: msg.league.favourite, name: favourite.name, href: link.team(favourite.id), value: percent(favourite.title_prob) },
        { label: msg.league.strongest, name: strongest.name, href: link.team(strongest.id), value: power(strongest.elo) },
        { label: msg.league.riser, name: riser?.name ?? msg.league.noRiser, href: riser && link.team(riser.id), value: riser ? <Change value={riser.elo_delta_7d} /> : '—' },
      ]} />
      <section aria-label={view === 'standings' ? msg.league.standings : msg.league.power}>
        <div className="mb-3 flex">
          <Toggle label={msg.common.table} options={{ standings: msg.league.standings, power: msg.league.power }} value={view} onChange={setView} />
        </div>
        {view === 'standings' ? <StandingsTable league={league} /> : <LeagueTable teams={league.teams} />}
      </section>
      <MoversPanel league={league} />
    </div>
  )
}
