import { useMemo, type ReactNode } from 'react'
import { drawPlayerCard } from '../card/cards'
import { DownloadButton } from '../components/DownloadButton'
import { LineChart } from '../components/LineChart'
import { Pitch } from '../components/Pitch'
import { RecentMatches } from '../components/RecentMatches'
import { SeasonStats } from '../components/SeasonStats'
import { button, Change, Notice, Panel, primaryButton, Stat, tapLink, ValueChange } from '../components/ui'
import { countryName } from '../countries'
import { useLeagues, type Index, type League } from '../data'
import { decimal, euroMillions, euroShort, fileSlug, lower, power } from '../format'
import { msg } from '../i18n'
import { leagueName } from '../leagues'
import { link } from '../router'
import { playerRanks } from '../stats'
import type { Player } from '../types'

function Tag({ children, estimated }: { children: ReactNode; estimated?: boolean }) {
  return <span className={`rounded border px-2 py-0.5 text-sm ${estimated ? 'border-dashed border-soft text-soft' : 'border-line bg-raised'}`}>{children}</span>
}

function Profile({ player, league, updated }: { player: Player; league: League; updated: string }) {
  const team = league.teams.find((t) => t.id === player.team_id)!
  const ranks = useMemo(() => playerRanks(player, league.players), [player, league])
  const simulate = link.simulator(league.id, { removedPlayerIds: [player.id], transferredPlayers: [] })
  return (
    <div className="space-y-6">
      <section className="grid gap-6 rounded-xl border border-line bg-panel p-5 md:grid-cols-[minmax(0,1fr)_13rem]">
        <div className="min-w-0">
          <h1 tabIndex={-1} className="text-2xl font-semibold outline-none sm:text-3xl">{player.name}</h1>
          <p className="mt-1 text-sm text-soft">
            <a href={link.team(team.id)} className={`text-ink underline decoration-line underline-offset-4 hover:decoration-ink ${tapLink}`}>{team.name}</a>
            {', '}<a href={link.league(league.id)} className={`hover:text-ink ${tapLink}`}>{leagueName(league.id)}</a>
            {', '}{player.age === null ? msg.common.ageUnknown : msg.common.years(player.age)}
            {player.nationality && <>{', '}<a href={link.list('players', '', { nat: player.nationality })} className={`hover:text-ink ${tapLink}`}>{countryName(player.nationality)}</a></>}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Tag estimated={player.position_estimated}>
              {player.primary_position}, {msg.positions[player.primary_position]}{player.position_estimated && ` (${msg.common.estimated})`}
            </Tag>
            {player.secondary_positions.map((p) => <span key={p} className="text-sm text-soft">{p}, {msg.positions[p]}</span>)}
          </div>
          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
            <Stat label={msg.metric.power} sub={<>{msg.common.sevenDays}: <Change value={player.elo_delta_7d} /></>}>{power(player.player_elo)}</Stat>
            <Stat label={msg.metric.marketValue} sub={<>{msg.common.sevenDays}: <ValueChange value={player.value_delta_7d} /></>}>{euroMillions(player.market_value_eur)}</Stat>
            <Stat label={msg.metric.impact} sub={msg.player.impactSub}>{decimal(player.impact_elo)}</Stat>
            <Stat label={msg.player.leagueRank} sub={msg.player.positionRank(ranks.position.place, player.primary_position, ranks.position.of)}>
              {msg.player.rank(ranks.league.place)} <span className="text-sm font-normal text-soft">/ {ranks.league.of}</span>
            </Stat>
          </dl>
          {(player.position_estimated || player.age === null) && (
            <ul className="mt-3 space-y-1 border-l-2 border-line pl-3 text-xs text-soft">
              {player.position_estimated && <li>{msg.player.positionNote(lower(msg.positions[player.primary_position]))}</li>}
              {player.age === null && <li>{msg.player.ageNote}</li>}
            </ul>
          )}
          <div className="mt-5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <a href={simulate} className={`${primaryButton} max-sm:col-span-2`}>{msg.player.simulate}</a>
            <a href={link.compare(player.id)} className={button}>{msg.player.compare}</a>
            <DownloadButton fileName={fileSlug(player.name)} draw={(format) => drawPlayerCard({ format, player, team, league, ranks, updated })} />
          </div>
        </div>
        <Pitch player={player} />
      </section>
      <SeasonStats player={player} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title={msg.metric.marketValue} note={msg.common.historyNote}>
          <LineChart label={msg.common.valueHistoryOf(player.name)} format={euroMillions} axisFormat={euroShort}
            series={[{ name: msg.metric.valueShort, color: 'var(--color-accent)', points: player.history.map((h) => ({ date: h.date, value: h.market_value_eur })) }]} />
        </Panel>
        <Panel title={msg.metric.power} note={msg.player.monthEnds}>
          <LineChart label={msg.common.powerHistoryOf(player.name)} format={power}
            series={[{ name: msg.metric.power, color: 'var(--color-accent)', points: player.history.map((h) => ({ date: h.date, value: h.elo })) }]} />
        </Panel>
      </div>
      <Panel title={msg.common.recentMatches} note={msg.player.matchesNote}>
        <RecentMatches matches={player.recent_matches} />
      </Panel>
    </div>
  )
}

export function PlayerPage({ id, index }: { id: string; index: Index }) {
  const entry = index.byId.get(id)
  const known = entry?.type === 'player'
  const { leagues, error } = useLeagues(known ? [entry.league] : [])
  if (!known) return <Notice>{msg.player.missing}</Notice>
  const league = leagues.get(entry.league)
  const player = league?.players.find((p) => p.id === id)
  if (!league || !player) return <Notice error={error}>{msg.site.loadingName(entry.name)}</Notice>
  return <Profile key={id} player={player} league={league} updated={index.lastUpdated} />
}
