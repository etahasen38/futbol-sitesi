import { useMemo, useState, type ReactNode } from 'react'
import { PlayerCards } from '../components/PlayerCards'
import { PositionText } from '../components/PositionText'
import { Sheet } from '../components/Sheet'
import { LineChips, ScoreChip } from '../components/Strength'
import { button, cell, Change, field, fromLg, fromSm, headCell, nameCell, tapLink, Notice, primaryButton, TableFrame } from '../components/ui'
import { byCountryName, countryName } from '../countries'
import { useExplore, type Index } from '../data'
import {
  AGES, filterPlayers, filterTeams, joinRows, MIN_MINUTES, PLAYER_SORTS, playerSort, readFilters, TEAM_AGES, TEAM_SORTS, TEAM_VALUES, sortLabel, teamSort, valueLabel, VALUES,
  type Filters, type PlayerRow, type PlayerSort, type Range, type TeamRow,
} from '../explore'
import { decimal, euroMillions, integer, power, ratio, searchKey } from '../format'
import { msg } from '../i18n'
import { LEAGUES, leagueName } from '../leagues'
import { link, replace } from '../router'
import { POSITIONS, type Position } from '../types'

type View = 'players' | 'teams'
const PAGE = 50
const perNinety = (p: PlayerRow) => (p.ga_per_90 === null || p.minutes < MIN_MINUTES ? '—' : ratio(p.ga_per_90))

function Select({ label, value, onChange, all, children }: {
  label: string; value: string; onChange: (value: string) => void; all?: string; children: ReactNode
}) {
  return (
    <label className="min-w-0 text-xs text-soft">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className={`${field} mt-1 w-full ${value && all ? 'border-accent' : ''}`}>
        {all && <option value="">{all}</option>}
        {children}
      </select>
    </label>
  )
}
const options = <K extends string>(ranges: Range<K>[], names: (range: Range<K>) => string) => ranges.map((r) => <option key={r.key} value={r.key}>{names(r)}</option>)

function PlayerTable({ rows, sort, teamName }: { rows: PlayerRow[]; sort: string; teamName: (id: string) => string }) {
  const strong = (column: string) => (sort === column ? 'font-semibold' : '')
  return (
    <TableFrame>
      <thead className="border-b border-line">
        <tr>
          <th scope="col" className={`${headCell} text-right`}>#</th>
          <th scope="col" className={`${headCell} text-left`}>{msg.common.player}</th>
          <th scope="col" className={`${headCell} ${fromSm} text-left`}>{msg.common.position}</th>
          <th scope="col" className={`${headCell} ${fromSm} text-right`}>{msg.common.age}</th>
          <th scope="col" className={`${headCell} ${fromLg} text-left`}>{msg.common.nationality}</th>
          <th scope="col" className={`${headCell} text-right`}>{msg.metric.power}</th>
          <th scope="col" title={msg.metric.impactHint} className={`${headCell} text-right`}>{msg.metric.impact}</th>
          <th scope="col" title={msg.metric.ga90Hint} className={`${headCell} text-right`}>{msg.metric.ga90}</th>
          <th scope="col" className={`${headCell} text-right`}>{msg.metric.value}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((p, i) => (
          <tr key={p.id} className="border-b border-line last:border-0 hover:bg-raised">
            <td className={`${cell} text-soft`}>{i + 1}</td>
            <th scope="row" className={nameCell}>
              <a href={link.player(p.id)} className="hover:underline">{p.name}</a>
              <span className="mt-0.5 block truncate text-xs font-normal text-soft">
                <a href={link.team(p.team)} className="hover:underline">{teamName(p.team)}</a>
              </span>
            </th>
            <td className={`px-3 py-3 whitespace-nowrap ${fromSm}`}>
              <PositionText player={{ primary_position: p.position!, secondary_positions: p.secondary_positions, position_estimated: p.position_estimated }} />
            </td>
            <td className={`${cell} ${fromSm}`}>{p.age ?? '—'}</td>
            <td className={`px-3 py-3 whitespace-nowrap text-soft ${fromLg}`}>{p.nationality ? countryName(p.nationality) : '—'}</td>
            <td className={`${cell} ${strong('power')}`}>{power(p.elo)}</td>
            <td className={`${cell} ${strong('impact')}`}>{decimal(p.impact_elo)}</td>
            <td className={`${cell} ${strong('ga')}`}>{perNinety(p)}</td>
            <td className={`${cell} ${strong('value')}`}>{euroMillions(p.market_value_eur)}</td>
          </tr>
        ))}
      </tbody>
    </TableFrame>
  )
}

function TeamTable({ rows, position, nation }: { rows: TeamRow[]; position: Position | ''; nation: string }) {
  return (
    <TableFrame>
      <thead className="border-b border-line">
        <tr>
          <th scope="col" className={`${headCell} text-right`}>#</th>
          <th scope="col" className={`${headCell} text-left`}>{msg.common.team}</th>
          {position && <th scope="col" title={msg.metric.position} className={`${headCell} text-right`}>{msg.explore.positionScore(position)}</th>}
          {nation && <th scope="col" title={msg.explore.nationPlayers(countryName(nation))} className={`${headCell} ${fromSm} text-right`}>{countryName(nation)}</th>}
          <th scope="col" title={msg.common.lineOrder} className={`${headCell} ${fromLg} text-right`}>{msg.common.lineScores}</th>
          <th scope="col" className={`${headCell} ${fromSm} text-right`}>{msg.explore.averageAge}</th>
          <th scope="col" className={`${headCell} text-right`}>{msg.metric.power}</th>
          <th scope="col" className={`${headCell} ${fromSm} text-right`}>{msg.common.sevenDays}</th>
          <th scope="col" className={`${headCell} ${position ? fromSm : ''} text-right`}>{msg.metric.squadValue}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((t, i) => (
          <tr key={t.id} className="border-b border-line last:border-0 hover:bg-raised">
            <td className={`${cell} text-soft`}>{i + 1}</td>
            <th scope="row" className={nameCell}>
              <a href={link.team(t.id)} className={tapLink}>{t.name}</a>
              <span className="block truncate text-xs font-normal text-soft mt-0.5">{leagueName(t.league)}</span>
            </th>
            {position && <td className={cell}><ScoreChip score={t.positions[position]} /></td>}
            {nation && <td className={`${cell} ${fromSm}`}>{msg.common.players(t.nations.get(nation) ?? 0)}</td>}
            <td className={`${cell} ${fromLg}`}><LineChips lines={t.lines} /></td>
            <td className={`${cell} ${fromSm}`}>{t.avg_age === null ? '—' : decimal(t.avg_age)}</td>
            <td className={`${cell} font-semibold`}>{power(t.elo)}</td>
            <td className={`${cell} ${fromSm}`}><Change value={t.elo_delta_7d} /></td>
            <td className={`${cell} ${position ? fromSm : ''}`}>{euroMillions(t.market_value_eur)}</td>
          </tr>
        ))}
      </tbody>
    </TableFrame>
  )
}

export function ExplorePage({ view, league, query, index }: { view: View; league: string; query: URLSearchParams; index: Index }) {
  const { data, error } = useExplore()
  const all = useMemo(() => data && joinRows(index, data), [data, index])
  const filters = readFilters(query)
  const key = `${view}/${league}?${query}`
  const [more, setMore] = useState({ key, limit: PAGE })
  const limit = more.key === key ? more.limit : PAGE
  const [open, setOpen] = useState(false)

  const teamName = (id: string) => index.byId.get(id)?.name ?? id
  // Adres değişince liste de değişir; filtreler paylaşılan bağlantıda durur.
  const rows = useMemo(() => {
    if (!all) return null
    const f = readFilters(query)
    return view === 'players' ? { view, list: filterPlayers(all.players, league, f, teamName) } : { view, list: filterTeams(all.teams, league, f) }
  }, [all, view, league, query])
  const nations = useMemo(() => [...new Set(all?.players.flatMap((p) => p.nationality ?? []))].sort(byCountryName), [all])
  if (!rows) return <Notice error={error}>{msg.explore.loading}</Notice>

  const set = (change: Partial<Filters>, code = league) => replace(link.list(view, code, { ...filters, ...change }))
  const { q: _, sort: __, ...narrowing } = filters
  const count = Object.values(narrowing).filter(Boolean).length + Number(!!league)
  const position = POSITIONS.find((p) => p === filters.pos) ?? ''
  const sort = view === 'players' ? playerSort(filters) : teamSort(filters)
  const shown = rows.list.length
  const result = view === 'players' ? msg.common.players(integer(shown)) : msg.common.teams(integer(shown))
  // Oyuncu ararken adı uyan takımlar da çıkar.
  const wanted = searchKey(filters.q.trim())
  const matching = view === 'players' && wanted.length > 1 ? all!.teams.filter((t) => searchKey(t.name).includes(wanted)).slice(0, 6) : []

  const selects = (
    <>
      <Select label={msg.explore.league} value={league} onChange={(code) => set({}, code)} all={msg.explore.allLeagues}>
        {Object.entries(LEAGUES).map(([code, l]) => <option key={code} value={code}>{l.name}</option>)}
      </Select>
      <Select label={msg.common.position} value={filters.pos} onChange={(pos) => set({ pos })} all={msg.explore.allPositions}>
        {POSITIONS.map((p) => <option key={p} value={p}>{p}, {msg.positions[p]}</option>)}
      </Select>
      <Select label={view === 'players' ? msg.common.age : msg.explore.squadAge} value={filters.age} onChange={(age) => set({ age })} all={msg.explore.allAges}>
        {view === 'players' ? options(AGES, (r) => msg.explore.ages[r.key]) : options(TEAM_AGES, (r) => msg.explore.teamAges[r.key])}
      </Select>
      <Select label={view === 'players' ? msg.explore.marketValue : msg.metric.squadValue} value={filters.value} onChange={(value) => set({ value })} all={msg.explore.allValues}>
        {view === 'players' ? options(VALUES, valueLabel) : options(TEAM_VALUES, valueLabel)}
      </Select>
      <Select label={view === 'players' ? msg.explore.nation : msg.explore.squadNation} value={filters.nat} onChange={(nat) => set({ nat })} all={msg.explore.allCountries}>
        {nations.map((n) => <option key={n} value={n}>{countryName(n)}</option>)}
      </Select>
      <Select label={msg.common.sort} value={sort} onChange={(value) => set({ sort: value })}>
        {view === 'teams' && position && <option value="position">{msg.explore.positionSort(position)}</option>}
        {(view === 'players' ? Object.keys(PLAYER_SORTS) : Object.keys(TEAM_SORTS)).map((k) => <option key={k} value={k}>{sortLabel(k as PlayerSort, view)}</option>)}
      </Select>
    </>
  )

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{view === 'players' ? msg.explore.playersTitle : msg.explore.teamsTitle}</h1>
        <nav aria-label={msg.explore.list} className="flex rounded-md border border-line bg-ground p-0.5 text-sm">
          {(['players', 'teams'] as const).map((v) => (
            // Yaş ve değer aralıkları iki listede farklıdır; ortak filtreler ve arama taşınır.
            <a key={v} href={link.list(v, league, { pos: filters.pos, nat: filters.nat, q: filters.q })} aria-current={v === view ? 'page' : undefined}
              className={`flex items-center rounded px-3 py-1 max-md:min-h-11 ${v === view ? 'bg-raised font-semibold' : 'text-soft hover:text-ink'}`}>{msg.explore[v]}</a>
          ))}
        </nav>
      </div>

      <section aria-label={msg.explore.filters} className="lg:rounded-xl lg:border lg:border-line lg:bg-panel lg:p-4">
        <div className="flex gap-2">
          <input type="search" enterKeyHint="search" aria-label={msg.explore.searchLabel} placeholder={view === 'players' ? msg.explore.searchPlayers : msg.explore.searchTeams} value={filters.q}
            onChange={(e) => set({ q: e.target.value })} className={`${field} min-w-0 flex-1`} />
          <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={`${button} lg:hidden ${count > 0 ? 'border-accent' : ''}`}>
            <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 fill-none stroke-current" strokeWidth="1.5" strokeLinecap="round"><path d="M2 4.5h12M4.5 8h7M6.5 11.5h3" /></svg>
            {msg.explore.filter}{count > 0 && ` (${count})`}
          </button>
        </div>
        <div className="mt-3 grid grid-cols-6 gap-3 max-lg:hidden">{selects}</div>
        <div className="mt-3 flex items-center justify-between gap-3 text-sm text-soft">
          <span aria-live="polite">{result}</span>
          {(count > 0 || filters.q) && (
            <a href={link.list(view)} className="flex items-center text-accent hover:underline max-md:min-h-11">{msg.explore.clear}</a>
          )}
        </div>
      </section>
      {open && (
        <Sheet title={msg.explore.filters} onClose={() => setOpen(false)} footer={<>
          <button type="button" disabled={count === 0} onClick={() => replace(link.list(view, '', { q: filters.q }))} className={`${button} min-h-11`}>{msg.explore.clear}</button>
          <button type="button" onClick={() => setOpen(false)} className={`${primaryButton} min-h-11`}>{msg.explore.show(result)}</button>
        </>}>
          <div className="grid gap-4">{selects}</div>
        </Sheet>
      )}

      {matching.length > 0 && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-soft">{msg.explore.matchingTeams}</span>
          {matching.map((t) => <a key={t.id} href={link.team(t.id)} className="flex items-center rounded-full border border-line px-3 py-1 hover:bg-raised max-md:min-h-11">{t.name}</a>)}
        </p>
      )}

      {shown === 0
        ? <Notice>{view === 'players' ? msg.explore.noPlayers : msg.explore.noTeams}</Notice>
        : rows.view === 'players'
          ? <>
            <PlayerCards players={rows.list.slice(0, limit).map((p, i) => ({
              id: p.id, rank: i + 1, name: p.name, position: p.position!, estimated: p.position_estimated,
              note: [teamName(p.team), p.age !== null && msg.common.yearsShort(p.age)].filter(Boolean).join(', '),
              stats: [[msg.metric.power, power(p.elo)], [msg.metric.impact, decimal(p.impact_elo)], [msg.metric.ga90, perNinety(p)], [msg.metric.valueShort, euroMillions(p.market_value_eur)]],
            }))} />
            <div className={fromSm}><PlayerTable rows={rows.list.slice(0, limit)} sort={sort} teamName={teamName} /></div>
          </>
          : <TeamTable rows={rows.list.slice(0, limit)} position={position} nation={filters.nat} />}
      {shown > limit && (
        <button type="button" onClick={() => setMore({ key, limit: limit + PAGE })} className={`${button} w-full`}>{msg.common.more(integer(shown - limit))}</button>
      )}
      <p className="text-xs text-soft">
        {view === 'players' ? [msg.explore.playersNote(MIN_MINUTES), (filters.age || filters.nat) && msg.explore.unknownNote].filter(Boolean).join(' ') : msg.explore.teamsNote}
      </p>
    </div>
  )
}
