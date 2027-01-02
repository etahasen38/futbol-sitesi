import { useMemo, useState } from 'react'
import type { ScenarioTeam } from '../components/SquadPanel'
import { LeagueTabs } from '../components/LeagueTabs'
import { button, Notice } from '../components/ui'
import { PRECISION, WhatIf, type Precision } from '../components/WhatIf'
import { useLeagues, type Index, type League } from '../data'
import { msg } from '../i18n'
import { leagueName } from '../leagues'
import { LEAGUE_OUTCOMES } from '../outcomes'
import { link, readReplay, readScenario, replace, type ReplayView } from '../router'
import { knownScenario, playerIds, scenarioPlayers, summarize } from '../scenario'
import type { Modifications, ReplayInput, SimInput, Squad } from '../sim/engine'
import { useSimulation } from '../sim/useSimulation'
import type { Player } from '../types'

function Simulator({ index, league, players, squads, mods, dropped, wanted, view }: {
  index: Index; league: League; players: Player[]; squads: Squad[]; mods: Modifications; dropped: number; wanted: string | null
  /** null: kalan maçlar; değilse sezon ilk haftadan oynatılır */
  view: ReplayView | null
}) {
  const [precision, setPrecision] = useState<Precision>('fast')
  const [picked, setPicked] = useState('')
  const summary = useMemo(() => summarize(mods, players, index, squads), [mods, players, index, squads])
  // Açılışta bağlantıdaki takım, yoksa senaryodaki, o da yoksa ligin en güçlüsü seçilidir.
  const [first] = useState(() => {
    const own = new Set(league.teams.map((t) => t.id))
    if (wanted && own.has(wanted)) return wanted
    return mods.transferredPlayers.find((t) => own.has(t.toTeamId))?.toTeamId ?? summary.find((s) => own.has(s.teamId))?.teamId ?? league.teams.reduce((a, b) => (b.elo > a.elo ? b : a)).id
  })
  const teamId = picked || first

  const input = useMemo<SimInput>(() => ({
    league: league.id, fixtures: league.fixtures, modifications: mods, iterations: PRECISION[precision],
    teams: league.teams.map(({ elo_history: _, ...team }) => team),
    players: players.map(({ history: _, recent_matches: __, season_stats: ___, ...player }) => player),
  }), [league, players, mods, precision])
  const fromStart = view !== null
  const sim = useSimulation(fromStart ? null : input)
  const replaySim = useSimulation(useMemo<ReplayInput | null>(() => (fromStart ? { ...input, replay: true } : null), [input, fromStart]))
  const href = (next: Modifications, to: ReplayView | null) => link.simulator(league.id, next, undefined, to)
  const teams = useMemo(() => league.teams.map((t): ScenarioTeam =>
    ({ id: t.id, name: t.name, league: league.id, strength: t.positional_strength })), [league])
  const own = useMemo(() => league.players.filter((p) => p.team_id === teamId), [league, teamId])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{leagueName(league.id)}</h1>
        <a href={link.matchSimulator()} className={button}>{msg.match.open}</a>
      </div>
      <LeagueTabs code={league.id} active="simulator" simulator={href(mods, view)} />
      <WhatIf index={index} competition={leagueName(league.id)} teams={teams} own={own} involved={players} teamId={teamId} onTeam={setPicked}
        mods={mods} dropped={dropped} onChange={(next) => replace(href(next, view))} summary={summary}
        outcomes={LEAGUE_OUTCOMES} sim={sim} precision={precision} onPrecision={setPrecision}
        replay={{
          league: league.id, view, href: (to) => href(mods, to), onView: (to) => replace(href(mods, to)), sim: replaySim,
          playedMatches: league.fixtures.filter((f) => f.status === 'FINISHED').length,
        }} />
    </div>
  )
}

export function SimulatorPage({ code, query, index }: { code: string; query: URLSearchParams; index: Index }) {
  const { mods, dropped } = useMemo(() => knownScenario(readScenario(query), index), [query, index])
  const { leagues, ready, error } = useLeagues([code, ...playerIds(mods).map((id) => index.byId.get(id)!.league)])
  const players = useMemo(() => (ready ? scenarioPlayers(mods, index, leagues) : []), [ready, mods, index, leagues])
  const squads = useMemo(() => (ready ? [...leagues.values()].flatMap((l) => l.teams) : []), [ready, leagues, mods])
  if (!ready) return <Notice error={error}>{msg.site.loadingName(msg.nav.simulator)}</Notice>
  return <Simulator key={code} index={index} league={leagues.get(code)!} players={players} squads={squads} mods={mods} dropped={dropped} wanted={query.get('team')} view={readReplay(query)} />
}
