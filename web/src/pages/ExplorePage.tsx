import { useMemo, useState, type ReactNode } from 'react'
import { PositionText } from '../components/PositionText'
import { LineChips, ScoreChip } from '../components/Strength'
import { button, cell, Change, field, fromLg, fromSm, headCell, nameCell, Notice, TableFrame } from '../components/ui'
import { byCountryName, countryName } from '../countries'
import { useExplore, type Index } from '../data'
import {
  AGES, filterPlayers, filterTeams, joinRows, MIN_MINUTES, PLAYER_SORTS, playerSort, readFilters, TEAM_AGES, TEAM_SORTS, TEAM_VALUES, teamSort, VALUES,
  type Filters, type PlayerRow, type Range, type TeamRow,
} from '../explore'
import { decimal, euroMillions, integer, power, ratio } from '../format'
import { LEAGUES, leagueName, POSITION_NAMES } from '../leagues'
import { link, replace } from '../router'
import { POSITIONS, type Position } from '../types'

type View = 'players' | 'teams'
const PAGE = 50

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
const options = (ranges: Range[]) => ranges.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)

function PlayerTable({ rows, sort, teamName }: { rows: PlayerRow[]; sort: string; teamName: (id: string) => string }) {
  // Dar ekranda güç ve değer görünür; başka ölçüte göre sıralanınca değerin yerini o ölçüt alır.
  const narrow = (column: string) => (sort === column || (column === 'value' && sort === 'power') ? '' : fromSm)
  const strong = (column: string) => (sort === column ? 'font-semibold' : '')
  return (
    <TableFrame>
      <thead className="border-b border-line">
        <tr>
          <th scope="col" className={`${headCell} text-right`}>#</th>
          <th scope="col" className={`${headCell} text-left`}>Oyuncu</th>
          <th scope="col" className={`${headCell} ${fromSm} text-left`}>Mevki</th>
          <th scope="col" className={`${headCell} ${fromSm} text-right`}>Yaş</th>
          <th scope="col" className={`${headCell} ${fromLg} text-left`}>Uyruk</th>
          <th scope="col" className={`${headCell} text-right`}>Güç İndeksi</th>
          <th scope="col" title="Oyuncu çıkınca takımın ne kadar zayıflayacağı" className={`${headCell} ${narrow('impact')} text-right`}>Etki Puanı</th>
          <th scope="col" title="90 dakika başına gol ve asist" className={`${headCell} ${narrow('ga')} text-right`}>G+A / 90</th>
          <th scope="col" className={`${headCell} ${narrow('value')} text-right`}>Tahmini değer</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((p, i) => (
          <tr key={p.id} className="border-b border-line last:border-0 hover:bg-raised">
            <td className={`${cell} text-soft`}>{i + 1}</td>
            <th scope="row" className={nameCell}>
              <a href={link.player(p.id)} className="hover:underline">{p.name}</a>
              <span className="mt-0.5 block truncate text-xs font-normal text-soft">
                <span className="sm:hidden">{p.position}{p.position_estimated && '?'}, {p.age === null ? '' : `${p.age} yaş, `}</span>
                <a href={link.team(p.team)} className="hover:underline">{teamName(p.team)}</a>
              </span>
            </th>
            <td className={`px-3 py-3 whitespace-nowrap ${fromSm}`}>
              <PositionText player={{ primary_position: p.position!, secondary_positions: p.secondary_positions, position_estimated: p.position_estimated }} />
            </td>
            <td className={`${cell} ${fromSm}`}>{p.age ?? '—'}</td>
            <td className={`px-3 py-3 whitespace-nowrap text-soft ${fromLg}`}>{p.nationality ? countryName(p.nationality) : '—'}</td>
            <td className={`${cell} ${strong('power')}`}>{power(p.elo)}</td>
            <td className={`${cell} ${narrow('impact')} ${strong('impact')}`}>{decimal(p.impact_elo)}</td>
            <td className={`${cell} ${narrow('ga')} ${strong('ga')}`}>{p.ga_per_90 === null || p.minutes < MIN_MINUTES ? '—' : ratio(p.ga_per_90)}</td>
            <td className={`${cell} ${narrow('value')} ${strong('value')}`}>{euroMillions(p.market_value_eur)}</td>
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
          <th scope="col" className={`${headCell} text-left`}>Takım</th>
          {position && <th scope="col" title="Mevki Skoru" className={`${headCell} text-right`}>{position} skoru</th>}
          {nation && <th scope="col" title={`Kadrodaki ${countryName(nation)} oyuncuları`} className={`${headCell} ${fromSm} text-right`}>{countryName(nation)}</th>}
          <th scope="col" title="Kaleci, savunma, orta saha, hücum" className={`${headCell} ${fromLg} text-right`}>Hat skorları</th>
          <th scope="col" className={`${headCell} ${fromSm} text-right`}>Yaş ort.</th>
          <th scope="col" className={`${headCell} text-right`}>Güç İndeksi</th>
          <th scope="col" className={`${headCell} ${fromSm} text-right`}>7 gün</th>
          <th scope="col" className={`${headCell} ${position ? fromSm : ''} text-right`}>Kadro değeri</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((t, i) => (
          <tr key={t.id} className="border-b border-line last:border-0 hover:bg-raised">
            <td className={`${cell} text-soft`}>{i + 1}</td>
            <th scope="row" className={nameCell}>
              <a href={link.team(t.id)} className="hover:underline">{t.name}</a>
              <span className="mt-0.5 block truncate text-xs font-normal text-soft">{leagueName(t.league)}</span>
            </th>
            {position && <td className={cell}><ScoreChip score={t.positions[position]} /></td>}
            {nation && <td className={`${cell} ${fromSm}`}>{t.nations.get(nation)} oyuncu</td>}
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
  if (!rows) return <Notice error={error}>Liste yükleniyor…</Notice>

  const set = (change: Partial<Filters>, code = league) => replace(link.list(view, code, { ...filters, ...change }))
  const { q: _, sort: __, ...narrowing } = filters
  const count = Object.values(narrowing).filter(Boolean).length + Number(!!league)
  const position = POSITIONS.find((p) => p === filters.pos) ?? ''
  const sort = view === 'players' ? playerSort(filters) : teamSort(filters)
  const shown = rows.list.length

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-semibold">{view === 'players' ? 'Oyuncuları keşfet' : 'Takımları keşfet'}</h1>
        <nav aria-label="Liste" className="flex rounded-md border border-line bg-ground p-0.5 text-sm">
          {(['players', 'teams'] as const).map((v) => (
            // Yaş ve değer aralıkları iki listede farklıdır; ortak filtreler taşınır.
            <a key={v} href={link.list(v, league, { pos: filters.pos, nat: filters.nat })} aria-current={v === view ? 'page' : undefined}
              className={`rounded px-3 py-1 ${v === view ? 'bg-raised font-semibold' : 'text-soft hover:text-ink'}`}>{v === 'players' ? 'Oyuncular' : 'Takımlar'}</a>
          ))}
        </nav>
      </div>

      <section aria-label="Filtreler" className="rounded-xl border border-line bg-panel p-4">
        <div className="flex gap-2">
          <input type="search" aria-label="Listede ara" placeholder={view === 'players' ? 'Oyuncu ya da takım adı' : 'Takım adı'} value={filters.q}
            onChange={(e) => set({ q: e.target.value })} className={`${field} min-w-0 flex-1`} />
          <button type="button" aria-expanded={open} onClick={() => setOpen((x) => !x)} className={`${button} lg:hidden`}>
            Filtreler{count > 0 && ` (${count})`}
          </button>
        </div>
        <div className={`mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 ${open ? '' : 'max-lg:hidden'}`}>
          <Select label="Lig" value={league} onChange={(code) => set({}, code)} all="Tüm ligler">
            {Object.entries(LEAGUES).map(([code, l]) => <option key={code} value={code}>{l.name}</option>)}
          </Select>
          <Select label="Mevki" value={filters.pos} onChange={(pos) => set({ pos })} all="Tüm mevkiler">
            {POSITIONS.map((p) => <option key={p} value={p}>{p}, {POSITION_NAMES[p]}</option>)}
          </Select>
          <Select label={view === 'players' ? 'Yaş' : 'Kadro yaşı'} value={filters.age} onChange={(age) => set({ age })} all="Tüm yaşlar">
            {options(view === 'players' ? AGES : TEAM_AGES)}
          </Select>
          <Select label={view === 'players' ? 'Piyasa değeri' : 'Kadro değeri'} value={filters.value} onChange={(value) => set({ value })} all="Tüm değerler">
            {options(view === 'players' ? VALUES : TEAM_VALUES)}
          </Select>
          <Select label={view === 'players' ? 'Uyruk / milli takım' : 'Kadrosunda uyruk'} value={filters.nat} onChange={(nat) => set({ nat })} all="Tüm ülkeler">
            {nations.map((n) => <option key={n} value={n}>{countryName(n)}</option>)}
          </Select>
          <Select label="Sıralama" value={sort} onChange={(value) => set({ sort: value })}>
            {view === 'teams' && position && <option value="position">Mevki Skoru ({position})</option>}
            {Object.entries(view === 'players' ? PLAYER_SORTS : TEAM_SORTS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
          </Select>
        </div>
        <div className="mt-3 flex items-center justify-between gap-3 text-sm text-soft">
          <span aria-live="polite">{integer(shown)} {view === 'players' ? 'oyuncu' : 'takım'}</span>
          {(count > 0 || filters.q) && (
            <a href={link.list(view)} className="text-accent hover:underline">Filtreleri temizle</a>
          )}
        </div>
      </section>

      {shown === 0
        ? <Notice>Bu filtrelere uyan {view === 'players' ? 'oyuncu' : 'takım'} yok.</Notice>
        : rows.view === 'players'
          ? <PlayerTable rows={rows.list.slice(0, limit)} sort={sort} teamName={teamName} />
          : <TeamTable rows={rows.list.slice(0, limit)} position={position} nation={filters.nat} />}
      {shown > limit && (
        <button type="button" onClick={() => setMore({ key, limit: limit + PAGE })} className={`${button} w-full`}>
          Daha fazla göster ({integer(shown - limit)} kaldı)
        </button>
      )}
      <p className="text-xs text-soft">
        {view === 'players'
          ? <>Değerler model tahminidir. Soru işaretli mevkiler tahminidir. Bu sezon {MIN_MINUTES} dakikanın altında oynayanların G+A / 90 değeri gösterilmez.
            {(filters.age || filters.nat) && ' Yaşı ya da uyruğu bilinmeyen oyuncular bu filtrelerde listelenmez.'}</>
          : 'Güç İndeksi bütün liglerle ortak ölçektedir. Hat skorları sırasıyla kaleci, savunma, orta saha ve hücumdur.'}
      </p>
    </div>
  )
}
