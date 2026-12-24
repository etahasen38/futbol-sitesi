import type { ReactNode } from 'react'
import { drawCompareCard } from '../card/cards'
import { DownloadButton } from '../components/DownloadButton'
import { LineChart } from '../components/LineChart'
import { Pitch } from '../components/Pitch'
import { SearchBox } from '../components/SearchBox'
import { Notice, Panel, TableFrame, ValueChange, Change, cell } from '../components/ui'
import { useLeagues, type Index, type League } from '../data'
import { compareRows, seasonRows, type CompareRow } from '../compare'
import { euroMillions, euroShort, fileSlug, shortDate } from '../format'
import { leagueName, POSITION_NAMES } from '../leagues'
import { link, replace } from '../router'
import type { IndexEntry, Player } from '../types'
import { HISTORY_NOTE } from './PlayerPage'

const COLORS = ['var(--color-first)', 'var(--color-second)'] as const
const onlyPlayers = (e: IndexEntry) => e.type === 'player'

function Slot({ side, player, entry, index, onPick }: {
  side: 0 | 1; player?: Player; entry?: IndexEntry; index: Index; onPick: (id: string) => void
}) {
  const place = side ? 'İkinci' : 'Birinci'
  return (
    <section aria-label={`${place} oyuncu`} className="min-w-0 rounded-lg border border-line bg-panel p-4" style={{ borderTopColor: COLORS[side], borderTopWidth: 3 }}>
      <SearchBox index={index} label={`${place} oyuncuyu seç`} placeholder={entry ? 'Oyuncuyu değiştir' : 'Oyuncu ara'} only={onlyPlayers}
        onPick={(e) => onPick(e.id)} />
      {!entry && <p className="py-16 text-center text-sm text-soft">{place} oyuncuyu ara ve seç.</p>}
      {entry && !player && <p className="py-16 text-center text-sm text-soft">Yükleniyor…</p>}
      {entry && player && (
        <>
          <h2 className="mt-4 text-lg font-semibold sm:text-xl"><a href={link.player(player.id)} className="hover:underline">{player.name}</a></h2>
          <p className="mb-4 text-sm text-soft">{index.byId.get(player.team_id)!.name}, {leagueName(entry.league)}</p>
          <Pitch player={player} color={COLORS[side]} />
          <p className="mt-2 text-center text-xs text-soft">
            {POSITION_NAMES[player.primary_position]}{player.position_estimated && ' (tahmini)'}
          </p>
        </>
      )}
    </section>
  )
}

function RowCell({ row, side }: { row: CompareRow; side: 0 | 1 }) {
  const better = row.better === side
  return (
    <td className={`${cell} w-[36%] ${side ? 'text-left!' : ''} ${better ? 'font-semibold' : 'text-soft'}`}>
      {better && <span className="sr-only">Daha yüksek: </span>}
      {better && <span aria-hidden="true" className="mr-2 inline-block size-2 rounded-full" style={{ background: COLORS[side] }} />}
      {row.text[side]}
    </td>
  )
}

function Trend({ player }: { player: Player }) {
  return (
    <div className="min-w-0">
      <h3 className="mb-1 text-sm font-medium">{player.name}</h3>
      {player.recent_matches.length === 0 && <p className="py-3 text-sm text-soft">Bu sezon maça çıkmadı.</p>}
      <ol className="divide-y divide-line text-sm">
        {player.recent_matches.map((m) => (
          <li key={m.date + m.opponent} className="flex items-center justify-between gap-3 py-1.5">
            <span className="min-w-0">
              <span className="block truncate">{m.opponent} <span className="text-xs text-soft">{m.opponent_elo}</span></span>
              <span className="block text-xs text-soft">{shortDate(m.date)}, {m.minutes} dk, {m.goals} gol, {m.assists} asist</span>
            </span>
            <span className="text-right text-xs whitespace-nowrap tabular-nums">
              <span className="block"><Change value={m.elo_delta} /> Elo</span>
              <span className="block"><ValueChange value={m.value_delta} /></span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}

export function ComparePage({ query, index }: { query: URLSearchParams; index: Index }) {
  const ids = [query.get('a') ?? '', query.get('b') ?? ''] as const
  const entries = ids.map((id) => {
    const e = index.byId.get(id)
    return e?.type === 'player' ? e : undefined
  })
  const { leagues, error } = useLeagues(entries.flatMap((e) => e?.league ?? []))
  const find = (e?: IndexEntry): { player: Player; league: League } | undefined => {
    const league = e && leagues.get(e.league)
    const player = league?.players.find((p) => p.id === e!.id)
    return league && player && { player, league }
  }
  const a = find(entries[0])
  const b = find(entries[1])
  const pick = (side: 0 | 1) => (id: string) =>
    replace(side ? link.compare(entries[0]?.id, id) : link.compare(id, entries[1]?.id))
  const series = (value: (h: Player['history'][number]) => number) => [a!, b!].map(({ player }, i) => ({
    name: player.name, color: COLORS[i]!, points: player.history.map((h) => ({ date: h.date, value: value(h) })),
  }))

  let details: ReactNode = null
  if (error) details = <Notice error={error}>{null}</Notice>
  else if (a && b) {
    const body = (rows: CompareRow[]) => rows.map((row) => (
      <tr key={row.label} className="border-b border-line last:border-0">
        <RowCell row={row} side={0} />
        <th scope="row" className="px-2 py-2.5 text-center text-xs font-normal text-soft">{row.label}</th>
        <RowCell row={row} side={1} />
      </tr>
    ))
    details = (
      <>
        <TableFrame minWidth="min-w-[340px]">
          <caption className="sr-only">Oyuncuların karşılaştırması</caption>
          <thead className="border-b border-line text-xs text-soft">
            <tr>
              <th scope="col" className="px-3 py-2 text-right font-medium">{a.player.name}</th>
              <td />
              <th scope="col" className="px-3 py-2 text-left font-medium">{b.player.name}</th>
            </tr>
          </thead>
          <tbody>{body(compareRows(a.player, b.player))}</tbody>
          <tbody>
            <tr className="border-y border-line bg-raised">
              <th scope="colgroup" colSpan={3} className="px-3 py-2 text-center text-xs font-semibold">Bu sezon, lig ve UEFA</th>
            </tr>
            {body(seasonRows(a.player, b.player))}
          </tbody>
        </TableFrame>
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Tahmini piyasa değeri" note={HISTORY_NOTE}>
            <LineChart label="İki oyuncunun piyasa değeri geçmişi" format={euroMillions} axisFormat={euroShort} series={series((h) => h.market_value_eur)} />
          </Panel>
          <Panel title="Oyuncu Elo">
            <LineChart label="İki oyuncunun Elo geçmişi" format={(v) => String(Math.round(v))} series={series((h) => h.elo)} />
          </Panel>
        </div>
        <Panel title="Son maçlar">
          <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2"><Trend player={a.player} /><Trend player={b.player} /></div>
        </Panel>
      </>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">Oyuncu kıyaslama</h1>
        <DownloadButton disabled={!a || !b} fileName={a && b ? fileSlug(a.player.name, b.player.name) : ''}
          draw={() => drawCompareCard({
            players: [a!.player, b!.player], updated: index.lastUpdated,
            teams: [a!, b!].map(({ player, league }) => `${index.byId.get(player.team_id)!.name}, ${leagueName(league.id)}`) as [string, string],
          })} />
      </div>
      {entries.some((e, i) => !e && ids[i]) && <p role="status" className="text-sm text-soft">Bağlantıdaki oyunculardan biri artık veride yok.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        {([0, 1] as const).map((side) => (
          <Slot key={side} side={side} index={index} entry={entries[side]} player={(side ? b : a)?.player} onPick={pick(side)} />
        ))}
      </div>
      {details}
    </div>
  )
}
