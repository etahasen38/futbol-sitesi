import { useMemo } from 'react'
import { MatchPreview } from '../components/MatchPreview'
import { button, field, Notice } from '../components/ui'
import { useLeagues, useTournaments, type Index } from '../data'
import { collator } from '../format'
import { msg } from '../i18n'
import { DEFAULT_LEAGUE, LEAGUES, leagueName } from '../leagues'
import { customMatch, predict } from '../matchPredictor'
import { link, readScenario, replace } from '../router'
import { goalAverages } from '../sim/engine'
import type { IndexEntry } from '../types'

const SIDES = ['home', 'away'] as const

function TeamSelect({ label, value, groups, onChange }: { label: string; value: string; groups: { code: string; teams: IndexEntry[] }[]; onChange: (id: string) => void }) {
  return (
    <label className="min-w-0 flex-1 text-xs text-soft">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className={`${field} mt-1 w-full font-semibold`}>
        {groups.map((g) => (
          <optgroup key={g.code} label={leagueName(g.code)}>{g.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>
        ))}
      </select>
    </label>
  )
}

/** On ligden istenen iki takımı karşılaştırır; takımlar ve çıkarılan oyuncular adreste durur. */
export function MatchSimulatorPage({ query, index }: { query: URLSearchParams; index: Index }) {
  const groups = useMemo(() => Object.keys(LEAGUES).map((code) => ({
    code, teams: index.entries.filter((e) => e.type === 'team' && e.league === code).sort((a, b) => collator.compare(a.name, b.name)),
  })), [index])
  // Adreste takım yoksa varsayılan ligin en güçlü iki takımı
  const ids = useMemo(() => {
    const known = (key: string) => {
      const entry = index.byId.get(query.get(key) ?? '')
      return entry?.type === 'team' ? entry.id : null
    }
    const strongest = index.entries.filter((e) => e.type === 'team' && e.league === DEFAULT_LEAGUE).sort((a, b) => b.elo - a.elo)
    const home = known('home') ?? strongest.find((t) => t.id !== known('away'))!.id
    return { home, away: known('away') ?? strongest.find((t) => t.id !== home)!.id }
  }, [query, index])
  const codes = SIDES.map((s) => index.byId.get(ids[s])!.league)
  const sameLeague = codes[0] === codes[1]
  const { leagues, ready, error } = useLeagues(codes)
  // Farklı liglerin maçı UEFA maçı gibi hesaplanır.
  const cups = useTournaments(!sameLeague)

  const data = useMemo(() => {
    if (!ready || ids.home === ids.away || (!sameLeague && !cups.data)) return null
    const squad = (side: 0 | 1) => {
      const league = leagues.get(codes[side]!)!
      const team = league.teams.find((t) => t.id === ids[SIDES[side]])!
      return { team, players: league.players.filter((p) => p.team_id === team.id) }
    }
    const squads = { home: squad(0), away: squad(1) }
    const averages = sameLeague ? goalAverages(leagues.get(codes[0]!)!.fixtures)
      : cups.data!.tournaments[0]?.goal_averages ?? goalAverages([])
    const match = customMatch(squads.home.team, squads.away.team, sameLeague ? codes[0]! : 'UCL', averages, sameLeague, index.lastUpdated)
    const all = new Set([...squads.home.players, ...squads.away.players].map((p) => p.id))
    return { squads, match, forecast: predict(match)!, removed: readScenario(query).removedPlayerIds.filter((id) => all.has(id)) }
  }, [ready, leagues, ids, sameLeague, cups.data, query, index])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{msg.nav.matchSimulator}</h1>
        <p className="mt-1 text-sm text-soft">{msg.match.simulatorIntro}</p>
      </div>
      <div className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-4 sm:flex-row sm:items-end sm:p-5">
        <TeamSelect label={msg.match.homeTeam} value={ids.home} groups={groups} onChange={(id) => replace(link.matchSimulator(id, ids.away))} />
        <button type="button" onClick={() => replace(link.matchSimulator(ids.away, ids.home))} className={button}>{msg.match.swap}</button>
        <TeamSelect label={msg.match.awayTeam} value={ids.away} groups={groups} onChange={(id) => replace(link.matchSimulator(ids.home, id))} />
      </div>
      {ids.home === ids.away ? <Notice>{msg.match.sameTeam}</Notice>
        : !data ? <Notice error={error ?? cups.error}>{msg.site.loadingName(msg.match.loading)}</Notice>
          : <MatchPreview key={data.match.fixture.id} {...data} competition={msg.match.simulatorCompetition} index={index}
            onRemoved={(out) => replace(link.matchSimulator(ids.home, ids.away, { removedPlayerIds: out, transferredPlayers: [] }))} />}
    </div>
  )
}
