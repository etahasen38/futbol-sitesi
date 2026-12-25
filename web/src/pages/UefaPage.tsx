import { useMemo, useState } from 'react'
import type { ScenarioTeam } from '../components/SquadPanel'
import { Badge, cell, Chance, fromLg, fromSm, headCell, heat, Highlights, nameCell, Notice, TableFrame } from '../components/ui'
import { PRECISION, WhatIf, type Precision } from '../components/WhatIf'
import { useLeagues, useTournaments, type Index } from '../data'
import { goalDifference, percent } from '../format'
import { CUP_NAMES } from '../leagues'
import { cupOutcomes } from '../outcomes'
import { link, readScenario, replace } from '../router'
import { knownScenario, playerIds, scenarioPlayers, summarize } from '../scenario'
import type { Modifications, SimPlayer, Squad } from '../sim/engine'
import type { CupInput } from '../sim/tournament'
import { useSimulation } from '../sim/useSimulation'
import type { CupId, Player, Tournament } from '../types'

const OUTSIDE_NOTE = 'Genel Güç İndeksi ile simüle edilir'

const ZONES = [
  { name: 'İlk 8, son 16 turuna doğrudan', color: 'var(--color-up)', until: 8 },
  { name: '9-24, play-off', color: 'var(--color-mid)', until: 24 },
  { name: '25-36, elenir', color: 'var(--color-down)', until: 36 },
]
const zone = (position: number) => ZONES.find((z) => position <= z.until)!

function Standings({ tournament }: { tournament: Tournament }) {
  const teams = new Map(tournament.teams.map((t) => [t.id, t]))
  return (
    <div>
      <TableFrame>
        <caption className="sr-only">{CUP_NAMES[tournament.id]} lig aşaması puan durumu</caption>
        <thead className="border-b border-line">
          <tr>
            <th scope="col" title="Sıra" className={`${headCell} text-right`}>#</th>
            <th scope="col" className={`${headCell} text-left`}>Takım</th>
            <th scope="col" title="Oynanan maç" className={`${headCell} ${fromSm} text-right`}>O</th>
            <th scope="col" title="Galibiyet" className={`${headCell} ${fromLg} text-right`}>G</th>
            <th scope="col" title="Beraberlik" className={`${headCell} ${fromLg} text-right`}>B</th>
            <th scope="col" title="Mağlubiyet" className={`${headCell} ${fromLg} text-right`}>M</th>
            <th scope="col" title="Averaj" className={`${headCell} ${fromSm} text-right`}>Av</th>
            <th scope="col" title="Puan" className={`${headCell} text-right`}>P</th>
            <th scope="col" className={`${headCell} text-right`}>İlk 8</th>
            <th scope="col" className={`${headCell} text-right`}>Play-off</th>
            <th scope="col" className={`${headCell} text-right`}><span className="sm:hidden">Şamp.</span><span className="max-sm:hidden">Şampiyonluk</span></th>
          </tr>
        </thead>
        <tbody>
          {tournament.standings.map((r) => {
            const team = teams.get(r.team_id)!
            const { color } = zone(r.position)
            const last = r.position === 8 || r.position === 24
            return (
              <tr key={r.team_id} className={`border-b last:border-0 hover:bg-raised ${last ? 'border-soft/60' : 'border-line'}`}>
                <td className={cell} style={{ boxShadow: `inset 3px 0 0 ${color}`, color }}>{r.position}</td>
                <th scope="row" className={nameCell}>
                  {team.league ? <a href={link.team(team.id)} className="hover:underline">{team.name}</a> : team.name}
                  {!team.league && <span className="ml-2 font-normal max-sm:hidden"><Badge title={OUTSIDE_NOTE}>Genel indeks</Badge></span>}
                </th>
                <td className={`${cell} ${fromSm}`}>{r.played}</td>
                <td className={`${cell} ${fromLg}`}>{r.won}</td>
                <td className={`${cell} ${fromLg}`}>{r.drawn}</td>
                <td className={`${cell} ${fromLg}`}>{r.lost}</td>
                <td className={`${cell} ${fromSm}`}>{goalDifference(r.goal_difference)}</td>
                <td className={`${cell} text-base font-bold`}>{r.points}</td>
                <td className={cell} style={heat(r.top8_prob, 'up')}><Chance value={r.top8_prob} /></td>
                <td className={cell} style={heat(r.playoff_prob, 'mid')}><Chance value={r.playoff_prob} /></td>
                <td className={cell} style={heat(r.title_prob)}><Chance value={r.title_prob} /></td>
              </tr>
            )
          })}
        </tbody>
      </TableFrame>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-soft">
        {ZONES.map((z) => <li key={z.name} className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-[3px]" style={{ background: z.color }} />{z.name}</li>)}
      </ul>
      <p className="mt-2 text-xs text-soft">
        {tournament.league_phase_complete
          ? 'Lig aşaması tamamlandı; ilk 8 ve play-off kesinleşti. Şampiyonluk olasılığı eleme turlarının simülasyonundan gelir.'
          : 'İlk 8 ve play-off, lig aşaması sonundaki sıra için; şampiyonluk, kupanın sonu için hesaplanan olasılıktır.'}
        {' '}On ligin dışından gelen takımların kadro verisi yoktur, bu takımlar Genel Güç İndeksi ile simüle edilir.
      </p>
    </div>
  )
}

function CupSimulator({ index, tournament, players, squads, mods, dropped, wanted }: {
  index: Index; tournament: Tournament; players: Player[]; squads: Squad[]; mods: Modifications; dropped: number; wanted: string | null
}) {
  const [precision, setPrecision] = useState<Precision>('fast')
  const [picked, setPicked] = useState('')
  const summary = useMemo(() => summarize(mods, players, index, squads), [mods, players, index, squads])
  const [first] = useState(() => {
    const known = (id?: string | null) => tournament.teams.find((t) => t.id === id)?.id
    return known(wanted) ?? summary.map((s) => known(s.teamId)).find(Boolean)
      ?? tournament.standings.filter((r) => tournament.teams.find((t) => t.id === r.team_id)!.league)
        .reduce((a, b) => (b.title_prob > a.title_prob ? b : a)).team_id
  })
  const teamId = picked || first

  const input = useMemo<CupInput>(() => ({
    tournament, modifications: mods, iterations: PRECISION[precision], squads,
    players: players.map(({ history: _, recent_matches: __, season_stats: ___, ...player }): SimPlayer => player),
  }), [tournament, players, squads, mods, precision])
  const sim = useSimulation(input)
  const teams = useMemo(() => tournament.teams.map((t): ScenarioTeam =>
    ({ id: t.id, name: t.name, league: t.league, strength: t.positional_strength })), [tournament])

  // Seçili takımın kadrosu, ligi inince gelir; sonuçlar bu sırada ekranda kalır.
  const code = teams.find((t) => t.id === teamId)?.league
  const { leagues, error } = useLeagues(code ? [code] : [])
  const league = code ? leagues.get(code) : undefined
  const own = useMemo(() => league?.players.filter((p) => p.team_id === teamId) ?? null, [league, teamId])

  return (
    <>
      {error && <p role="alert" className="mb-3 text-sm text-down">Kadro yüklenemedi: {error}</p>}
      <WhatIf index={index} competition={CUP_NAMES[tournament.id]} teams={teams} own={own} involved={players} teamId={teamId} onTeam={setPicked}
        mods={mods} dropped={dropped} onChange={(next) => replace(link.uefa(tournament.id, 'whatif', next))} summary={summary}
        outcomes={cupOutcomes(tournament.league_phase_complete)} sim={sim} precision={precision} onPrecision={setPrecision} />
    </>
  )
}

function CupScenario({ index, tournament, query }: { index: Index; tournament: Tournament; query: URLSearchParams }) {
  const { mods, dropped } = useMemo(() => knownScenario(readScenario(query), index), [query, index])
  const leagueOf = (id: string) => index.byId.get(id)!.league
  const { leagues, ready, error } = useLeagues([...playerIds(mods), ...mods.transferredPlayers.map((t) => t.toTeamId)].map(leagueOf))
  const players = useMemo(() => (ready ? scenarioPlayers(mods, index, leagues) : []), [ready, mods, index, leagues])
  // Worker'a yalnızca kadrosu değişen takımlar gider.
  const squads = useMemo(() => {
    const changed = new Set([...players.map((p) => p.team_id), ...mods.transferredPlayers.map((t) => t.toTeamId)])
    return ready ? [...leagues.values()].flatMap((l) => l.teams).filter((t) => changed.has(t.id)).map(({ id, depth_chart }) => ({ id, depth_chart })) : []
  }, [ready, players, leagues, mods])
  if (!ready) return <Notice error={error}>Simülatör yükleniyor…</Notice>
  return <CupSimulator index={index} tournament={tournament} players={players} squads={squads} mods={mods} dropped={dropped} wanted={query.get('team')} />
}

export function UefaPage({ cup, query, index }: { cup: CupId; query: URLSearchParams; index: Index }) {
  const { data, error } = useTournaments()
  if (!data) return <Notice error={error}>UEFA turnuvaları yükleniyor…</Notice>
  const tournament = data.tournaments.find((t) => t.id === cup)
  if (!tournament) return <Notice>{CUP_NAMES[cup]} kurası henüz çekilmedi.</Notice>
  const mods = readScenario(query)
  const whatIf = query.get('view') === 'whatif' || mods.removedPlayerIds.length + mods.transferredPlayers.length > 0
  const name = new Map(tournament.teams.map((t) => [t.id, t]))
  const favourites = [...tournament.standings].sort((a, b) => b.title_prob - a.title_prob).slice(0, 3)
  const tab = (active: boolean) => `border-b-2 px-1 pb-2 text-sm ${active ? 'border-accent font-semibold' : 'border-transparent text-soft hover:text-ink'}`
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{CUP_NAMES[cup]}</h1>
      <nav aria-label="Turnuva görünümü" className="flex gap-6 border-b border-line">
        <a href={link.uefa(cup)} aria-current={whatIf ? undefined : 'page'} className={tab(!whatIf)}>Puan durumu ve olasılıklar</a>
        <a href={link.uefa(cup, 'whatif', mods)} aria-current={whatIf ? 'page' : undefined} className={tab(whatIf)}>What-If simülatörü</a>
      </nav>
      {whatIf
        ? <CupScenario key={cup} index={index} tournament={tournament} query={query} />
        : <>
          <Highlights items={favourites.map((r, i) => {
            const team = name.get(r.team_id)!
            return { label: `Şampiyonluk favorisi, ${i + 1}.`, name: team.name, href: team.league ? link.team(team.id) : undefined, value: percent(r.title_prob) }
          })} />
          <Standings tournament={tournament} />
        </>}
    </div>
  )
}
