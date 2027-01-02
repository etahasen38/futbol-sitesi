import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  changeFormation, FORMATION_NAMES, knownLeague, NAME_LIMIT, pickedPlayers, place, playMatch, readLineup, replaceTeam, SIZE,
  summarizeLineup, type Built, type Formation, type Picked,
} from '../builder'
import { drawBuilderCard, type BuilderResult } from '../card/builderCard'
import { DownloadButton } from '../components/DownloadButton'
import { LineupPitch } from '../components/LineupPitch'
import { Chances } from '../components/MatchPreview'
import { GoalsPanel, ScoresPanel, ScorersPanel, ScriptPanel } from '../components/MatchSimulation'
import { PlayerPicker } from '../components/PlayerPicker'
import { ReplayTiles, SeasonEndTable, ToDateTable } from '../components/SeasonReplay'
import { LineCards, StrengthMap } from '../components/Strength'
import { TeamSelect, useTeamGroups } from '../components/TeamSelect'
import { button, field, Notice, Panel, Stat, Toggle } from '../components/ui'
import { useLeagues, useTournaments, type Index, type League } from '../data'
import { decimal, euroMillions, fileSlug, integer, power } from '../format'
import { msg } from '../i18n'
import { DEFAULT_LEAGUE, LEAGUES, leagueName } from '../leagues'
import { link, replace } from '../router'
import { goalAverages, type ReplayInput } from '../sim/engine'
import { useSimulation } from '../sim/useSimulation'
import type { Team } from '../types'

/** Ekranda ve kartta aynı sonuç görünür; sonuç hazır değilken null bildirilir. */
type OnResult = (result: BuilderResult | null) => void
/** Kurulan takımın simülasyona hazır hali: 11 oyuncu dolu, ligleri inmiş */
interface Ready { name: string; built: Built; picked: Picked[] }

type View = 'match' | 'league'

function MatchView({ ready, opponentId, atHome, index, onOpponent, onSide, onResult }: {
  ready: Ready; opponentId: string; atHome: boolean; index: Index; onOpponent: (id: string) => void; onSide: (atHome: boolean) => void; onResult: OnResult
}) {
  const groups = useTeamGroups(index)
  const code = index.byId.get(opponentId)!.league
  const { leagues, error } = useLeagues([code])
  const league = leagues.get(code)
  const cups = useTournaments()
  const result = useMemo(() => {
    const opponent = league?.teams.find((t) => t.id === opponentId)
    if (!league || !opponent || !cups.data) return null
    const opponentPlayers = league.players.filter((p) => p.team_id === opponentId)
    const averages = cups.data.tournaments[0]?.goal_averages ?? goalAverages([])
    const names = new Map([...opponentPlayers, ...ready.picked.map((p) => p.player)].map((p): [string, string] => [p.id, p.name]))
    return { ...playMatch({ ...ready, opponent, opponentPlayers, atHome, averages, date: index.lastUpdated }), names }
  }, [league, cups.data, opponentId, atHome, ready, index])
  useEffect(() => {
    onResult(result && { kind: 'match', match: result.match, sim: result.sim })
    return () => onResult(null)
  }, [result, onResult])

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <TeamSelect label={msg.common.opponent} value={opponentId} groups={groups} onChange={onOpponent} />
        <Toggle label={msg.builder.venue} value={atHome ? 'home' : 'away'} options={{ home: msg.builder.atHome, away: msg.builder.atAway }} onChange={(v) => onSide(v === 'home')} />
      </div>
      {!result ? <Notice error={error ?? cups.error}>{msg.site.loadingName(msg.match.loading)}</Notice> : <>
        <Panel title={msg.match.chances} note={`${msg.match.simulated(integer(result.sim.iterations))} ${msg.builder.matchNote} ${msg.match.estimate}`}>
          <Chances match={result.match} forecast={result.sim} />
        </Panel>
        <div className="grid items-start gap-6 md:grid-cols-2">
          <ScoresPanel forecast={result.sim} />
          <GoalsPanel match={result.match} forecast={result.sim} />
        </div>
        <ScriptPanel match={result.match} sim={result.sim} strength={result.strength} />
        <p className="text-xs text-soft">{msg.builder.startersNote}</p>
        <ScorersPanel match={result.match} sim={result.sim} names={result.names} />
      </>}
    </div>
  )
}

function LeagueResults({ ready, league, replaced, index, onResult }: { ready: Ready; league: League; replaced: Team; index: Index; onResult: OnResult }) {
  const [part, setPart] = useState<'toDate' | 'season'>('toDate')
  const input = useMemo<ReplayInput>(() => ({
    replay: true, league: league.id, fixtures: league.fixtures, players: [], modifications: { removedPlayerIds: [], transferredPlayers: [] },
    teams: league.teams.map(({ elo_history: _, ...team }) => team),
    teamOverrides: [replaceTeam(league.teams, replaced.id, ready.built)],
  }), [league, replaced, ready])
  const { rows, running, error } = useSimulation(input)
  const own = rows?.find((r) => r.teamId === replaced.id) ?? null
  useEffect(() => {
    onResult(own && !running ? { kind: 'league', part, row: own, teams: league.teams.length, league: leagueName(league.id), replaced: replaced.name } : null)
    return () => onResult(null)
  }, [own, running, part, league, replaced, onResult])
  const nameOf = (id: string) => (id === replaced.id ? ready.name : index.byId.get(id)?.name ?? id)
  if (!rows || !own) return <Notice error={error}>{msg.whatIf.running}</Notice>
  const played = league.fixtures.some((f) => f.status === 'FINISHED')
  return (
    <div aria-busy={running} className={`space-y-5 ${running ? 'opacity-60' : ''}`}>
      <Toggle fill label={msg.replay.views} value={part} options={{ toDate: msg.replay.today, season: msg.replay.season }} onChange={setPart} />
      {part === 'toDate' && !played ? <Notice>{msg.replay.notPlayed}</Notice> : <>
        <div>
          <h3 className="font-semibold">{part === 'toDate' ? msg.builder.toDateTitle(ready.name) : msg.builder.seasonTitle(ready.name)}</h3>
          <p className="mt-1 text-sm text-soft">{msg.builder.leagueNote(replaced.name)}</p>
        </div>
        <ReplayTiles row={own} view={part === 'toDate' ? 'today' : 'season'} changed={false} />
        {part === 'toDate'
          ? <ToDateTable rows={rows} nameOf={nameOf} selected={replaced.id} />
          : <SeasonEndTable rows={rows} league={league.id} changed={false} nameOf={nameOf} selected={replaced.id} />}
        <p className="text-xs text-soft">{part === 'toDate' ? msg.replay.todayNote : msg.replay.seasonNote(LEAGUES[league.id]!.europeanPlaces)}</p>
      </>}
    </div>
  )
}

function LeagueView({ ready, replacedId, index, onReplaced, onResult }: { ready: Ready; replacedId: string; index: Index; onReplaced: (id: string) => void; onResult: OnResult }) {
  const groups = useTeamGroups(index)
  const code = index.byId.get(replacedId)!.league
  const { leagues, error } = useLeagues([code])
  const league = leagues.get(code)
  const replaced = league?.teams.find((t) => t.id === replacedId)
  const group = groups.filter((g) => g.code === code)
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="min-w-0 flex-1 text-xs text-soft">
          {msg.builder.league}
          <select value={code} className={`${field} mt-1 w-full font-semibold`}
            onChange={(e) => onReplaced(strongest(index, e.target.value))}>
            {groups.map((g) => <option key={g.code} value={g.code}>{leagueName(g.code)}</option>)}
          </select>
        </label>
        <TeamSelect label={msg.builder.replaced} value={replacedId} groups={group} onChange={onReplaced} />
      </div>
      {league && replaced
        ? <LeagueResults ready={ready} league={league} replaced={replaced} index={index} onResult={onResult} />
        : <Notice error={error}>{msg.site.loadingName(leagueName(code))}</Notice>}
    </div>
  )
}

const strongest = (index: Index, code: string) => index.entries.filter((e) => e.type === 'team' && e.league === code).reduce((a, b) => (b.elo > a.elo ? b : a)).id

/** Boş sahaya istenen 11'i dizer; kadro ve simülasyon ayarları adreste durur. */
export function BuilderPage({ query, index }: { query: URLSearchParams; index: Index }) {
  const lineup = useMemo(() => readLineup(query, index), [query, index])
  const [slot, setSlot] = useState<number | null>(null)
  const [draft, setDraft] = useState(lineup.name)
  const [result, setResult] = useState<BuilderResult | null>(null)
  const onResult = useCallback<OnResult>((r) => setResult(r), [])

  const view: View = query.get('view') === 'league' ? 'league' : 'match'
  const team = (key: string) => {
    const entry = index.byId.get(query.get(key) ?? '')
    return entry?.type === 'team' && knownLeague(entry.league) ? entry.id : strongest(index, DEFAULT_LEAGUE)
  }
  const [opponent, replaced, atHome] = [team('vs'), team('as'), query.get('side') !== 'away']
  const update = (next: Record<string, string>) => replace(link.builder({ ...Object.fromEntries(query), ...next }))
  const save = (next: typeof lineup) => update({ f: next.formation, xi: next.players.some(Boolean) ? next.players.map((id) => id ?? '').join(',') : '' })

  const codes = lineup.players.flatMap((id) => index.byId.get(id ?? '')?.league ?? [])
  const { leagues, ready: loaded, error } = useLeagues(codes)
  const picked = useMemo(() => pickedPlayers(lineup, index, leagues), [lineup, index, leagues, loaded])
  const count = lineup.players.filter(Boolean).length
  const built = useMemo(() => (loaded ? summarizeLineup(picked) : null), [loaded, picked])
  const name = lineup.name || msg.builder.defaultName
  const ready = useMemo<Ready | null>(() => (built?.complete ? { name, built, picked: picked.filter((p) => p !== null) } : null), [built, name, picked])
  const misfits = picked.filter((p) => p && p.fit !== 'natural').length

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">{msg.builder.title}</h1>
          <p className="mt-1 max-w-2xl text-sm text-soft">{msg.builder.intro}</p>
        </div>
        <DownloadButton disabled={!ready || !result} fileName={fileSlug(name, ...(result?.kind === 'match' ? [index.byId.get(opponent)!.name] : result ? [result.league] : []))}
          draw={(format) => drawBuilderCard({ format, name, lineup, picked: ready!.picked, built: ready!.built, result: result!, updated: index.lastUpdated })} />
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)]">
        <section aria-label={msg.builder.lineup} className="space-y-4">
          <div className="flex items-end gap-2">
            <label className="min-w-0 flex-1 text-xs text-soft">
              {msg.builder.name}
              <input type="text" value={draft} maxLength={NAME_LIMIT} placeholder={msg.builder.defaultName} autoComplete="off"
                onChange={(e) => setDraft(e.target.value)} onBlur={() => update({ name: draft.trim() })}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} className={`${field} mt-1 w-full font-semibold`} />
            </label>
            <label className="text-xs text-soft">
              {msg.builder.formation}
              <select value={lineup.formation} onChange={(e) => save(changeFormation(lineup, e.target.value as Formation))} className={`${field} mt-1 w-full font-semibold`}>
                {FORMATION_NAMES.map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
            </label>
            <button type="button" disabled={count === 0} onClick={() => save({ ...lineup, players: lineup.players.map(() => null) })} className={button}>{msg.builder.clear}</button>
          </div>
          <LineupPitch lineup={lineup} picked={picked} index={index} onPick={setSlot} />
          <p role="status" className="text-center text-sm text-soft">{count < SIZE ? msg.builder.progress(count, SIZE) : msg.builder.full}</p>
          {misfits > 0 && <p className="text-xs text-soft">{msg.builder.misfitNote}</p>}
        </section>

        <div className="min-w-0 space-y-6">
          <Panel title={name} note={built ? msg.builder.powerNote : undefined}>
            {built ? (
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                <Stat label={msg.metric.power} sub={built.complete ? undefined : msg.builder.soFar(built.count)}>{power(built.elo)}</Stat>
                <Stat label={msg.builder.totalValue}>{euroMillions(built.value)}</Stat>
                <Stat label={msg.team.averageAge} sub={built.unknownAges ? msg.builder.unknownAges(built.unknownAges) : undefined}>{built.age === null ? '—' : decimal(built.age)}</Stat>
              </dl>
            ) : error ? <Notice error={error}>{null}</Notice> : <p className="text-sm text-soft">{count ? msg.site.loading : msg.builder.start}</p>}
          </Panel>
          {built && (
            <Panel title={msg.metric.map} note={msg.builder.mapNote}>
              <div className="space-y-5">
                <LineCards strength={built.strength} />
                <StrengthMap strength={built.strength} />
              </div>
            </Panel>
          )}
        </div>
      </div>

      <section aria-label={msg.builder.simulate} className="space-y-5 border-t border-line pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{msg.builder.simulate}</h2>
          <Toggle label={msg.builder.simulate} value={view} options={{ match: msg.builder.match, league: msg.builder.leagueSim }} onChange={(v) => update({ view: v === 'league' ? v : '' })} />
        </div>
        {!ready ? <Notice>{count < SIZE ? msg.builder.needAll(SIZE - count) : msg.site.loading}</Notice>
          : view === 'match'
            ? <MatchView ready={ready} opponentId={opponent} atHome={atHome} index={index} onResult={onResult}
              onOpponent={(id) => update({ vs: id })} onSide={(home) => update({ side: home ? '' : 'away' })} />
            : <LeagueView ready={ready} replacedId={replaced} index={index} onResult={onResult} onReplaced={(id) => update({ as: id })} />}
      </section>

      {slot !== null && (
        <PlayerPicker index={index} lineup={lineup} slot={slot} onClose={() => setSlot(null)}
          onPick={(id) => { save(place(lineup, slot, id)); setSlot(null) }} />
      )}
    </div>
  )
}
