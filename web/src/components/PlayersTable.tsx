import { useMemo, useState } from 'react'
import { collator, decimal, euroMillions, integer, searchKey } from '../format'
import type { Player, Team } from '../types'
import { useSort } from '../useSort'
import { cell, field, nameCell, SortHeader, TableFrame } from './ui'

type Row = Player & { team: string }

const POSITIONS = ['GK', 'DEF', 'MID', 'FWD'] as const
const COLUMNS = {
  name: (p: Row) => p.name,
  team: (p: Row) => p.team,
  age: (p: Row) => p.age,
  position: (p: Row) => POSITIONS.indexOf(p.position),
  elo: (p: Row) => p.player_elo,
  impact: (p: Row) => p.impact_elo,
  value: (p: Row) => p.market_value_eur,
}
const PAGE = 100

export function PlayersTable({ teams, players, league }: { teams: Team[]; players: Player[]; league: string }) {
  const [query, setQuery] = useState('')
  const [position, setPosition] = useState('')
  const [teamId, setTeamId] = useState('')
  const [limit, setLimit] = useState(PAGE)

  const own = useMemo(
    () => teams.filter((t) => t.league === league).sort((a, b) => collator.compare(a.name, b.name)), [teams, league])
  const rows = useMemo(() => {
    const names = new Map(own.map((t) => [t.id, t.name]))
    const q = searchKey(query.trim())
    return players
      .filter((p) => names.has(p.team_id)
        && (!teamId || p.team_id === teamId)
        && (!position || p.position === position)
        && (!q || searchKey(p.name).includes(q)))
      .map((p): Row => ({ ...p, team: names.get(p.team_id)! }))
  }, [players, own, query, position, teamId])
  const { sorted, sort } = useSort(rows, COLUMNS, 'value')

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input type="search" aria-label="Oyuncu ara" placeholder="Oyuncu ara" value={query}
          onChange={(e) => setQuery(e.target.value)} className={`${field} w-full sm:w-64`} />
        <select aria-label="Pozisyon" value={position} onChange={(e) => setPosition(e.target.value)} className={field}>
          <option value="">Tüm pozisyonlar</option>
          {POSITIONS.map((p) => <option key={p}>{p}</option>)}
        </select>
        <select aria-label="Takım" value={teamId} onChange={(e) => setTeamId(e.target.value)} className={field}>
          <option value="">Tüm takımlar</option>
          {own.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <span className="text-sm text-soft" aria-live="polite">{integer(rows.length)} oyuncu</span>
      </div>
      <TableFrame minWidth="min-w-[760px]">
        <thead className="border-b border-line">
          <tr>
            <SortHeader column="name" sort={sort} left>Oyuncu</SortHeader>
            <SortHeader column="team" sort={sort} left>Takım</SortHeader>
            <SortHeader column="age" sort={sort}>Yaş</SortHeader>
            <SortHeader column="position" sort={sort} left>Pozisyon</SortHeader>
            <SortHeader column="elo" sort={sort}>Oyuncu Elo</SortHeader>
            <SortHeader column="impact" sort={sort} title="Takımın Elo'suna net katkısı (impact_elo)">Takıma etkisi</SortHeader>
            <SortHeader column="value" sort={sort}>Tahmini değer</SortHeader>
          </tr>
        </thead>
        <tbody>
          {sorted.slice(0, limit).map((p) => (
            <tr key={p.id} className="border-b border-line last:border-0 hover:bg-raised">
              <th scope="row" className={nameCell}>{p.name}</th>
              <td className="px-3 py-2.5 whitespace-nowrap text-soft">{p.team}</td>
              <td className={cell}>{p.age ?? '—'}</td>
              <td className="px-3 py-2.5 text-soft">{p.position}</td>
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
    </>
  )
}
