import { useMemo, useState } from 'react'
import { cell, field, nameCell, Notice, SortHeader, TableFrame } from '../components/ui'
import { useLeagues, type League } from '../data'
import { collator, decimal, euroMillions, integer, searchKey } from '../format'
import { leagueName, POSITION_NAMES } from '../leagues'
import { link } from '../router'
import { POSITIONS, type Player } from '../types'
import { useSort } from '../useSort'

type Row = Player & { team: string }

const COLUMNS = {
  name: (p: Row) => p.name,
  team: (p: Row) => p.team,
  age: (p: Row) => p.age,
  position: (p: Row) => POSITIONS.indexOf(p.primary_position),
  elo: (p: Row) => p.player_elo,
  impact: (p: Row) => p.impact_elo,
  value: (p: Row) => p.market_value_eur,
}
const PAGE = 100

/** Mevki; tahminiyse soru işaretiyle, yan mevkiler soluk. */
export function PositionText({ player }: { player: Pick<Player, 'primary_position' | 'secondary_positions' | 'position_estimated'> }) {
  return (
    <>
      <span title={player.position_estimated ? 'Tahmini mevki' : undefined}>
        {player.primary_position}{player.position_estimated && '?'}
      </span>
      {player.secondary_positions.length > 0 && <span className="text-soft"> {player.secondary_positions.join(', ')}</span>}
    </>
  )
}

function Players({ league }: { league: League }) {
  const [query, setQuery] = useState('')
  const [position, setPosition] = useState('')
  const [teamId, setTeamId] = useState('')
  const [limit, setLimit] = useState(PAGE)

  const teams = useMemo(() => [...league.teams].sort((a, b) => collator.compare(a.name, b.name)), [league])
  const rows = useMemo(() => {
    const names = new Map(teams.map((t) => [t.id, t.name]))
    const q = searchKey(query.trim())
    return league.players
      .filter((p) => (!teamId || p.team_id === teamId)
        && (!position || p.primary_position === position || p.secondary_positions.some((s) => s === position))
        && (!q || searchKey(p.name).includes(q)))
      .map((p): Row => ({ ...p, team: names.get(p.team_id)! }))
  }, [league, teams, query, position, teamId])
  const { sorted, sort } = useSort(rows, COLUMNS, 'value')

  return (
    <>
      <h1 className="sr-only">{leagueName(league.id)} oyuncuları</h1>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input type="search" aria-label="Bu ligde oyuncu ara" placeholder="Bu ligde oyuncu ara" value={query}
          onChange={(e) => setQuery(e.target.value)} className={`${field} w-full sm:w-64`} />
        <select aria-label="Mevki" value={position} onChange={(e) => setPosition(e.target.value)} className={field}>
          <option value="">Tüm mevkiler</option>
          {POSITIONS.map((p) => <option key={p} value={p}>{p}, {POSITION_NAMES[p]}</option>)}
        </select>
        <select aria-label="Takım" value={teamId} onChange={(e) => setTeamId(e.target.value)} className={field}>
          <option value="">Tüm takımlar</option>
          {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <span className="text-sm text-soft" aria-live="polite">{integer(rows.length)} oyuncu</span>
      </div>
      <TableFrame minWidth="min-w-[760px]">
        <thead className="border-b border-line">
          <tr>
            <SortHeader column="name" sort={sort} left>Oyuncu</SortHeader>
            <SortHeader column="team" sort={sort} left>Takım</SortHeader>
            <SortHeader column="age" sort={sort}>Yaş</SortHeader>
            <SortHeader column="position" sort={sort} left>Mevki</SortHeader>
            <SortHeader column="elo" sort={sort}>Oyuncu Elo</SortHeader>
            <SortHeader column="impact" sort={sort} title="Oyuncu çıkınca takımın kaybedeceği Elo (impact_elo)">Takıma etkisi</SortHeader>
            <SortHeader column="value" sort={sort}>Tahmini değer</SortHeader>
          </tr>
        </thead>
        <tbody>
          {sorted.slice(0, limit).map((p) => (
            <tr key={p.id} className="border-b border-line last:border-0 hover:bg-raised">
              <th scope="row" className={nameCell}><a href={link.player(p.id)} className="hover:underline">{p.name}</a></th>
              <td className="px-3 py-2.5 whitespace-nowrap text-soft"><a href={link.team(p.team_id)} className="hover:underline">{p.team}</a></td>
              <td className={cell}>{p.age ?? '—'}</td>
              <td className="px-3 py-2.5 whitespace-nowrap"><PositionText player={p} /></td>
              <td className={cell}>{Math.round(p.player_elo)}</td>
              <td className={cell}>{decimal(p.impact_elo)}</td>
              <td className={`${cell} font-semibold`}>{euroMillions(p.market_value_eur)}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr><td colSpan={7} className="px-3 py-10 text-center text-soft">Bu filtrelere uyan oyuncu yok.</td></tr>
          )}
        </tbody>
      </TableFrame>
      {rows.length > limit && (
        <button type="button" onClick={() => setLimit((n) => n + PAGE)}
          className="mt-3 cursor-pointer rounded-md border border-line px-4 py-2 text-sm hover:bg-raised">
          Daha fazla göster ({integer(rows.length - limit)} oyuncu kaldı)
        </button>
      )}
      <p className="mt-2 text-xs text-soft">Soru işaretli mevkiler tahminidir: oyuncu son iki sezonda hiç ilk 11'de başlamadı. Yaşı bilinmeyenlerde — yazar.</p>
    </>
  )
}

export function PlayersPage({ code }: { code: string }) {
  const { leagues, error } = useLeagues([code])
  const league = leagues.get(code)
  return league ? <Players key={code} league={league} /> : <Notice error={error}>{leagueName(code)} yükleniyor…</Notice>
}
