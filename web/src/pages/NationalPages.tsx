import { useEffect, useMemo } from 'react'
import { LineChart } from '../components/LineChart'
import { PlayerCards } from '../components/PlayerCards'
import { LineCards, LineChips, StrengthMap } from '../components/Strength'
import { Badge, cell, fromLg, fromSm, headCell, nameCell, Notice, Panel, Stat, tapLink, TableFrame } from '../components/ui'
import { countryName } from '../countries'
import { useNationalTeams, type Index } from '../data'
import { euroMillions, power } from '../format'
import { msg } from '../i18n'
import { leagueName } from '../leagues'
import { link } from '../router'
import { applyMeta, nationalMeta, routeMeta } from '../seo'
import { POSITIONS, type NationalTeam, type Position } from '../types'

const CONFEDERATIONS = ['UEFA', 'CONMEBOL', 'CAF', 'AFC', 'CONCACAF', 'OFC'] as const
const FULL_SQUAD = 26

/** Kadro değeri yalnızca on ligdeki oyuncuları sayar; eksik kadroda bunun nedeni yanında yazar. */
function PartialSquad({ team }: { team: NationalTeam }) {
  if (team.squad.length >= FULL_SQUAD) return null
  return <Badge title={msg.national.partialHint}>{msg.national.partial(team.squad.length)}</Badge>
}

export function NationalTeamsPage({ query }: { query: URLSearchParams }) {
  const { data, error } = useNationalTeams()
  if (!data) return <Notice error={error}>{msg.site.loadingName(msg.nav.national)}</Notice>
  const keys = CONFEDERATIONS.filter((c) => data.teams.some((t) => t.confederation === c))
  const picked = keys.find((c) => c === query.get('conf'))
  const teams = data.teams.filter((t) => !picked || t.confederation === picked)
  const pill = (active: boolean) =>
    `flex items-center rounded-full border px-3 py-1.5 max-md:min-h-11 text-sm whitespace-nowrap ${active ? 'border-accent bg-accent/15 font-semibold' : 'border-line text-soft hover:bg-raised hover:text-ink'}`
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">{msg.national.title}</h1>
        <p className="mt-1 text-sm text-soft">{msg.national.intro(data.teams.length)}</p>
      </div>
      <nav aria-label={msg.national.confederation} className="flex flex-wrap gap-2">
        <a href={link.nationalTeams()} aria-current={picked ? undefined : 'page'} className={pill(!picked)}>{msg.national.all}</a>
        {keys.map((c) => <a key={c} href={link.nationalTeams(c)} title={msg.national.regions[c]} aria-current={c === picked ? 'page' : undefined} className={pill(c === picked)}>{c}</a>)}
      </nav>
      <TableFrame>
        <thead className="border-b border-line">
          <tr>
            <th scope="col" title={msg.national.worldRank} className={`${headCell} text-right`}>#</th>
            <th scope="col" className={`${headCell} text-left`}>{msg.national.team}</th>
            <th scope="col" title={msg.common.lineOrder} className={`${headCell} ${fromSm} text-right`}>{msg.common.lineScores}</th>
            <th scope="col" title={msg.national.ownScaleHint} className={`${headCell} text-right`}>{msg.metric.power}</th>
            <th scope="col" className={`${headCell} text-right`}>{msg.metric.squadValue}</th>
          </tr>
        </thead>
        <tbody>
          {teams.map((t) => (
            <tr key={t.id} className="border-b border-line last:border-0 hover:bg-raised">
              <td className={`${cell} text-soft`}>{t.rank}</td>
              <th scope="row" className={nameCell}>
                <a href={link.nationalTeam(t.id)} className={tapLink}>{countryName(t.name)}</a>
                <span className="block text-xs font-normal text-soft">{t.confederation}</span>
              </th>
              <td className={`${cell} ${fromSm}`}><LineChips lines={t.positional_strength.lines} /></td>
              <td className={`${cell} text-base font-semibold`}>{power(t.elo)}</td>
              <td className="px-2 py-3 text-right tabular-nums sm:px-3">
                <span className="flex flex-col items-end justify-end gap-x-3 gap-y-1 lg:flex-row lg:items-center">
                  <span className="whitespace-nowrap lg:order-last">{t.squad.length > 0 ? euroMillions(t.squad_value_eur) : '—'}</span>
                  <span className="w-28 leading-none lg:w-auto lg:max-w-none lg:whitespace-nowrap"><PartialSquad team={t} /></span>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </TableFrame>
      <p className="text-xs text-soft">
        {msg.national.note}
      </p>
    </div>
  )
}

function Profile({ team, index }: { team: NationalTeam; index: Index }) {
  const name = countryName(team.name)
  const squad = useMemo(() => [...team.squad].sort((a, b) =>
    POSITIONS.indexOf(a.position) - POSITIONS.indexOf(b.position) || b.player_elo - a.player_elo), [team])
  const people = (position: Position) => [{ label: msg.strength.inSquad, players: squad.filter((p) => p.position === position) }]
  const missing = Object.values(team.positional_strength.lines).some((s) => s === null)
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-line bg-panel p-5">
        <h1 tabIndex={-1} className="text-2xl font-semibold outline-none sm:text-3xl">{name}</h1>
        <p className="mt-1 text-sm text-soft">
          <a href={link.nationalTeams(team.confederation)} className={`text-ink underline decoration-line underline-offset-4 hover:decoration-ink ${tapLink}`}>{team.confederation}</a>
          {`, ${msg.national.regions[team.confederation]}`}
        </p>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
          <Stat label={msg.national.worldRank}>{msg.national.ordinal(team.rank)}</Stat>
          <Stat label={msg.metric.power} sub={msg.national.ownScale}>{power(team.elo)}</Stat>
          <Stat label={msg.metric.squadValue} sub={<PartialSquad team={team} />}>{team.squad.length > 0 ? euroMillions(team.squad_value_eur) : '—'}</Stat>
        </dl>
      </section>
      {team.squad.length > 0 && (
        <Panel title={msg.metric.map}
          note={[msg.national.mapNote, missing && msg.national.mapMissing].filter(Boolean).join(' ')}>
          <div className="space-y-5">
            <LineCards strength={team.positional_strength} />
            <StrengthMap strength={team.positional_strength} people={people} />
          </div>
        </Panel>
      )}
      <Panel title={msg.common.powerHistory} note={msg.national.historyNote}>
        <LineChart label={msg.common.powerHistoryOf(name)} format={power}
          series={[{ name: msg.metric.power, color: 'var(--color-accent)', points: team.elo_history.map((h) => ({ date: h.date, value: h.elo })) }]} />
      </Panel>
      <Panel title={msg.national.squad} action={<PartialSquad team={team} />}
        note={[msg.national.squadNote(FULL_SQUAD), squad.some((p) => p.called_up) && msg.national.calledNote].filter(Boolean).join(' ')}>
        {squad.length === 0
          ? <p className="py-6 text-center text-sm text-soft">{msg.national.noPlayers}</p>
          : <>
          <PlayerCards players={squad.map((p) => ({
            id: p.id, name: p.name, position: p.position, note: index.byId.get(p.team_id)?.name ?? leagueName(p.league), badge: p.called_up ? msg.national.called : undefined,
            stats: [[msg.metric.power, power(p.player_elo)], [msg.metric.valueShort, euroMillions(p.market_value_eur)]],
          }))} />
          <div className={fromSm}><TableFrame>
            <thead className="border-b border-line">
              <tr>
                <th scope="col" className={`${headCell} text-left`}>{msg.common.player}</th>
                <th scope="col" className={`${headCell} ${fromSm} text-left`}>{msg.common.position}</th>
                <th scope="col" className={`${headCell} ${fromLg} text-left`}>{msg.common.club}</th>
                <th scope="col" className={`${headCell} text-right`}>{msg.metric.power}</th>
                <th scope="col" className={`${headCell} text-right`}>{msg.metric.value}</th>
              </tr>
            </thead>
            <tbody>
              {squad.map((p) => {
                const club = index.byId.get(p.team_id)?.name ?? leagueName(p.league)
                return (
                  <tr key={p.id} className="border-b border-line last:border-0 hover:bg-raised">
                    <th scope="row" className={nameCell}>
                      <a href={link.player(p.id)} className="hover:underline">{p.name}</a>
                      {p.called_up && <span title={msg.national.called} className="ml-2 text-xs text-accent">✓<span className="sr-only"> {msg.national.called}</span></span>}
                      <span className="block truncate text-xs font-normal text-soft lg:hidden"><span className="sm:hidden">{p.position}, </span>{club}</span>
                    </th>
                    <td className={`px-3 py-3 whitespace-nowrap ${fromSm}`}>{msg.positions[p.position]}</td>
                    <td className={`px-3 py-3 whitespace-nowrap text-soft ${fromLg}`}><a href={link.team(p.team_id)} className="hover:underline">{club}</a></td>
                    <td className={cell}>{power(p.player_elo)}</td>
                    <td className={`${cell} font-semibold`}>{euroMillions(p.market_value_eur)}</td>
                  </tr>
                )
              })}
            </tbody>
          </TableFrame></div></>}
      </Panel>
    </div>
  )
}

export function NationalTeamPage({ id, index }: { id: string; index: Index }) {
  const { data, error } = useNationalTeams()
  const team = data?.teams.find((t) => t.id === id)
  useEffect(() => {
    if (data) applyMeta(team ? nationalMeta(team, countryName(team.name)) : routeMeta({ page: 'national-team', id, query: new URLSearchParams() }))
  }, [data, team])
  if (!data) return <Notice error={error}>{msg.site.loadingName(msg.national.team)}</Notice>
  return team ? <Profile key={id} team={team} index={index} /> : <Notice>{msg.national.missing}</Notice>
}
