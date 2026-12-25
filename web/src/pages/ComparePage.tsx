import type { ReactNode } from 'react'
import { drawCompareCard } from '../card/cards'
import { DownloadButton } from '../components/DownloadButton'
import { LineChart } from '../components/LineChart'
import { Pitch } from '../components/Pitch'
import { MatchList } from '../components/RecentMatches'
import { SearchBox } from '../components/SearchBox'
import { Notice, Panel, TableFrame, cell } from '../components/ui'
import { useLeagues, type Index, type League } from '../data'
import { compareRows, seasonRows, type CompareRow } from '../compare'
import { euroMillions, euroShort, fileSlug, power } from '../format'
import { msg } from '../i18n'
import { leagueName } from '../leagues'
import { link, replace } from '../router'
import type { IndexEntry, Player } from '../types'

const COLORS = ['var(--color-first)', 'var(--color-second)'] as const
const onlyPlayers = (e: IndexEntry) => e.type === 'player'

function Slot({ side, player, entry, index, onPick }: {
  side: 0 | 1; player?: Player; entry?: IndexEntry; index: Index; onPick: (id: string) => void
}) {
  return (
    <section aria-label={msg.compare.slot[side]} className="min-w-0 rounded-lg border border-line bg-panel p-4" style={{ borderTopColor: COLORS[side], borderTopWidth: 3 }}>
      <SearchBox index={index} label={msg.compare.pick[side]!} placeholder={entry ? msg.compare.change : msg.compare.search} only={onlyPlayers}
        onPick={(e) => onPick(e.id)} />
      {!entry && <p className="py-16 text-center text-sm text-soft">{msg.compare.empty[side]}</p>}
      {entry && !player && <p className="py-16 text-center text-sm text-soft">{msg.site.loading}</p>}
      {entry && player && (
        <>
          {/* Telefonda saha adın yanında küçük durur; iki oyuncu aynı ekrana sığar. */}
          <div className="mt-4 max-sm:flex max-sm:items-center max-sm:justify-between max-sm:gap-4">
            <div className="min-w-0 sm:mb-4">
              <h2 className="text-lg font-semibold sm:text-xl"><a href={link.player(player.id)} className="hover:underline max-sm:flex max-sm:min-h-11 max-sm:items-center">{player.name}</a></h2>
              <p className="text-sm text-soft">{index.byId.get(player.team_id)!.name}, {leagueName(entry.league)}</p>
              <p className="mt-1 text-xs text-soft">
                {msg.positions[player.primary_position]}{player.position_estimated && ` (${msg.common.estimated})`}
              </p>
            </div>
            <div className="max-sm:w-24 max-sm:shrink-0"><Pitch player={player} color={COLORS[side]} /></div>
          </div>
        </>
      )}
    </section>
  )
}

function RowCell({ row, side }: { row: CompareRow; side: 0 | 1 }) {
  const better = row.better === side
  return (
    <td className={`${cell} w-[36%] ${side ? 'text-left!' : ''} ${better ? 'font-semibold' : 'text-soft'}`}>
      {better && <span className="sr-only">{msg.compare.higher} </span>}
      {better && <span aria-hidden="true" className="mr-2 inline-block size-2 rounded-full" style={{ background: COLORS[side] }} />}
      {row.text[side]}
    </td>
  )
}

function Trend({ player }: { player: Player }) {
  return (
    <div className="min-w-0">
      <h3 className="mb-1 text-sm font-medium">{player.name}</h3>
      <MatchList matches={player.recent_matches} />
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
        <TableFrame>
          <caption className="sr-only">{msg.compare.caption}</caption>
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
              <th scope="colgroup" colSpan={3} className="px-3 py-2 text-center text-xs font-semibold">{msg.compare.season}</th>
            </tr>
            {body(seasonRows(a.player, b.player))}
          </tbody>
        </TableFrame>
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title={msg.metric.marketValue} note={msg.common.historyNote}>
            <LineChart label={msg.compare.valueHistory} format={euroMillions} axisFormat={euroShort} series={series((h) => h.market_value_eur)} />
          </Panel>
          <Panel title={msg.metric.power}>
            <LineChart label={msg.compare.powerHistory} format={power} series={series((h) => h.elo)} />
          </Panel>
        </div>
        <Panel title={msg.common.recentMatches}>
          <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2"><Trend player={a.player} /><Trend player={b.player} /></div>
        </Panel>
      </>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{msg.compare.title}</h1>
        <DownloadButton disabled={!a || !b} fileName={a && b ? fileSlug(a.player.name, b.player.name) : ''}
          draw={(format) => drawCompareCard({ format,
            players: [a!.player, b!.player], updated: index.lastUpdated,
            teams: [a!, b!].map(({ player, league }) => `${index.byId.get(player.team_id)!.name}, ${leagueName(league.id)}`) as [string, string],
          })} />
      </div>
      {entries.some((e, i) => !e && ids[i]) && <p role="status" className="text-sm text-soft">{msg.compare.missing}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        {([0, 1] as const).map((side) => (
          <Slot key={side} side={side} index={index} entry={entries[side]} player={(side ? b : a)?.player} onPick={pick(side)} />
        ))}
      </div>
      {details}
    </div>
  )
}
