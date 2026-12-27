import { useState, type ReactNode } from 'react'
import type { Index } from '../data'
import { euroMillions, power } from '../format'
import { msg } from '../i18n'
import { leagueName } from '../leagues'
import { link } from '../router'
import type { Mover, MoverLists } from '../types'
import { cell, DeltaBadge, headCell, Panel, tapLink, Toggle, ValueBadge } from './ui'

type Measure = 'value' | 'elo'

function MoverTable({ title, rows, by, index, showLeague }: { title: string; rows: Mover[]; by: Measure; index: Index; showLeague: boolean }) {
  const now = by === 'elo' ? msg.metric.powerShort : msg.metric.valueShort
  return (
    <section className="min-w-0">
      <h3 className="mb-1 text-sm font-semibold">{title}</h3>
      {rows.length === 0 ? <p className="py-3 text-sm text-soft">{msg.league.nobody}</p> : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line">
              <th scope="col" className={`${headCell} pl-0! text-left`}>{msg.common.player}</th>
              <th scope="col" title={msg.league.nowHint} className={`${headCell} text-right`}>{now}</th>
              <th scope="col" className={`${headCell} pr-0! text-right`}>{msg.league.change}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p, i) => {
              const player = index.byId.get(p.id)
              const team = index.byId.get(p.team_id)
              const about = [team?.name, showLeague && team && leagueName(team.league), player?.position].filter(Boolean).join(', ')
              return (
                <tr key={p.id} className="border-b border-line last:border-0">
                  <th scope="row" className="w-full max-w-0 py-2.5 text-left font-medium">
                    <span className="flex items-baseline gap-2">
                      <span className="w-5 shrink-0 text-right text-xs font-normal text-soft tabular-nums">{i + 1}</span>
                      <span className="min-w-0">
                        <a href={link.player(p.id)} className={`block truncate max-md:overflow-visible max-md:whitespace-normal ${tapLink}`}>{player?.name ?? p.id}</a>
                        <span className="block text-xs font-normal text-soft">{about}</span>
                        <span className="block text-xs font-normal text-soft">{msg.league.playedLine(p.minutes, p.goals, p.assists)}</span>
                      </span>
                    </span>
                  </th>
                  <td className={cell}>{by === 'elo' ? power(p.elo) : euroMillions(p.market_value_eur)}</td>
                  <td className={`${cell} pr-0!`}>{by === 'elo' ? <DeltaBadge value={p.elo_delta ?? 0} /> : <ValueBadge value={p.value_delta ?? 0} />}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </section>
  )
}

/** Yükselen ve düşen oyuncular; ölçüt değer ya da Güç İndeksi. */
export function MoversTables({ title, lists, index, note, action, showLeague = false }: {
  title: string; lists: MoverLists; index: Index; note: string; action?: ReactNode; showLeague?: boolean
}) {
  const [by, setBy] = useState<Measure>('value')
  return (
    <Panel title={title} note={note} action={
      <div className="flex flex-wrap gap-2">
        {action}
        <Toggle label={msg.league.by} options={{ value: msg.metric.valueShort, elo: msg.metric.powerShort }} value={by} onChange={setBy} />
      </div>}>
      <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
        <MoverTable title={msg.league.up} rows={lists[`${by}_up`]} by={by} index={index} showLeague={showLeague} />
        <MoverTable title={msg.league.down} rows={lists[`${by}_down`]} by={by} index={index} showLeague={showLeague} />
      </div>
    </Panel>
  )
}
