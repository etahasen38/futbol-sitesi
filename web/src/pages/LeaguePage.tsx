import { useState } from 'react'
import { LeagueTable } from '../components/LeagueTable'
import { LeagueTabs } from '../components/LeagueTabs'
import { MoversTables } from '../components/MoversTables'
import { RoundFixtures } from '../components/RoundFixtures'
import { StandingsTable } from '../components/StandingsTable'
import { Change, ChanceBadge, DeltaBadge, Highlights, Notice, Panel, Toggle } from '../components/ui'
import { WeekPicker } from '../components/WeekPicker'
import { WeekTable } from '../components/WeekTable'
import { useLeagues, useSeasonMovers, useWeekly, type Index, type League } from '../data'
import { percent, power, shortDate } from '../format'
import { msg } from '../i18n'
import { leagueName } from '../leagues'
import { link, readLeagueView, replace } from '../router'
import type { MoverLists, Team, Week } from '../types'

function LeagueHighlights({ league }: { league: League }) {
  const top = (of: (t: Team) => number) => league.teams.reduce((a, b) => (of(b) > of(a) ? b : a))
  const favourite = top((t) => t.title_prob)
  const strongest = top((t) => t.elo)
  const best = top((t) => t.elo_delta_7d ?? 0)
  const riser = (best.elo_delta_7d ?? 0) > 0 ? best : undefined
  return (
    <Highlights items={[
      { label: msg.league.favourite, name: favourite.name, href: link.team(favourite.id), value: percent(favourite.title_prob) },
      { label: msg.league.strongest, name: strongest.name, href: link.team(strongest.id), value: power(strongest.elo) },
      { label: msg.league.riser, name: riser?.name ?? msg.league.noRiser, href: riser && link.team(riser.id), value: riser ? <Change value={riser.elo_delta_7d} /> : '—' },
    ]} />
  )
}

function Tables({ league }: { league: League }) {
  const [view, setView] = useState<'standings' | 'power'>('standings')
  return (
    <section aria-label={view === 'standings' ? msg.league.standings : msg.league.power}>
      <div className="mb-3 flex">
        <Toggle label={msg.common.table} options={{ standings: msg.league.standings, power: msg.league.power }} value={view} onChange={setView} />
      </div>
      {view === 'standings' ? <StandingsTable league={league} /> : <LeagueTable teams={league.teams} />}
    </section>
  )
}

/** Haftanın en büyük şampiyonluk ve Güç İndeksi hareketleri */
function WeekHighlights({ week, index }: { week: Week; index: Index }) {
  const pick = (key: 'title_prob_delta' | 'elo_delta', sign: 1 | -1) =>
    week.teams.reduce((a, b) => (b[key] * sign > a[key] * sign ? b : a))
  const item = (label: string, key: 'title_prob_delta' | 'elo_delta', sign: 1 | -1) => {
    const t = pick(key, sign)
    const moved = t[key] * sign >= (key === 'elo_delta' ? 0.05 : 0.0005)
    return {
      label, name: moved ? index.byId.get(t.team_id)?.name ?? t.team_id : msg.league.noRiser, href: moved ? link.team(t.team_id) : undefined,
      value: !moved ? '—' : key === 'elo_delta' ? <DeltaBadge value={t.elo_delta} /> : <ChanceBadge value={t.title_prob_delta} />,
    }
  }
  return (
    <Highlights items={[
      item(msg.league.titleUp, 'title_prob_delta', 1), item(msg.league.titleDown, 'title_prob_delta', -1), item(msg.league.powerUp, 'elo_delta', 1),
    ]} />
  )
}

function Season({ code, own, index }: { code: string; own: MoverLists; index: Index }) {
  const [scope, setScope] = useState<'league' | 'all'>('league')
  const all = useSeasonMovers(scope === 'all')
  const lists = scope === 'league' ? own : all.data?.players
  if (!lists) return <Notice error={all.error}>{msg.site.loadingName(msg.league.tabs.season.name)}</Notice>
  return (
    <MoversTables title={msg.league.seasonTitle} lists={lists} index={index} note={msg.league.seasonNote} showLeague={scope === 'all'}
      action={<Toggle label={msg.league.scope} options={{ league: leagueName(code), all: msg.league.allLeagues }} value={scope} onChange={setScope} />} />
  )
}

export function LeaguePage({ code, query, index, simulator }: { code: string; query: URLSearchParams; index: Index; simulator: string }) {
  const { leagues, error } = useLeagues([code])
  const league = leagues.get(code)
  const last = league ? Math.max(1, ...league.fixtures.map((f) => f.round)) : 1
  const { view, week } = readLeagueView(query, league?.currentRound ?? 1, last)
  const weekly = useWeekly(view === 'table' ? null : code)
  if (!league) return <Notice error={error}>{msg.site.loadingName(leagueName(code))}</Notice>

  const current = league.currentRound
  // Özeti yalnızca başlamış haftaların vardır; fikstürde ileri bir hafta seçiliyse güncel hafta gösterilir.
  const shown = view === 'table' ? week : Math.min(week, current)
  const picker = (to: number) => (
    <WeekPicker week={shown} last={to} current={current} onChange={(n) => replace(link.league(code, view, n === current ? undefined : n))} />
  )
  // Lig değişince önceki ligin dosyası bir an daha elde kalır; onunla çizim yapılmaz.
  const data = weekly.code === code ? weekly.data : null
  const summary = data?.rounds.find((r) => r.round === shown)
  const days = summary && msg.league.days(shortDate(summary.first_day), shortDate(summary.last_day))

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{leagueName(code)}</h1>
      <LeagueTabs code={code} active={view} week={week === current ? undefined : week} simulator={simulator} />
      {view === 'table' ? (
        <>
          <LeagueHighlights league={league} />
          <Panel title={msg.league.fixtures} action={picker(last)} note={`${msg.league.fixturesNote} ${msg.match.estimate}`}>
            <RoundFixtures league={league} week={shown} />
          </Panel>
          <Tables league={league} />
        </>
      ) : !data ? <Notice error={weekly.error}>{msg.site.loadingName(msg.league.tabs[view].name)}</Notice>
        : view === 'season' ? <Season code={code} own={data.season} index={index} />
          : !summary ? <Notice>{msg.league.notStarted}</Notice>
            : view === 'week' ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-semibold">{msg.league.weekTeams}<span className="block text-xs font-normal text-soft">{days}</span></h2>
                  {picker(current)}
                </div>
                <WeekHighlights week={summary} index={index} />
                <WeekTable league={league} week={summary} current={shown === current} />
              </>
            ) : <MoversTables title={msg.league.weekPlayers} lists={summary.players} index={index} action={picker(current)} note={`${days}. ${msg.league.moversNote}`} />}
    </div>
  )
}
