import { useState } from 'react'
import { cell, Change, nameCell, Notice, TableFrame, Toggle } from '../components/ui'
import { useUefa } from '../data'
import { decimal, euroMillions, ratio } from '../format'
import { leagueName } from '../leagues'
import { link } from '../router'
import type { UefaRankings } from '../types'

const head = 'px-3 py-2.5 text-xs font-medium text-soft whitespace-nowrap'
const Head = ({ left, right }: { left: string[]; right: string[] }) => (
  <thead className="border-b border-line">
    <tr>
      <th scope="col" className={`${head} w-10 text-right`}>#</th>
      {left.map((h) => <th key={h} scope="col" className={`${head} text-left`}>{h}</th>)}
      {right.map((h) => <th key={h} scope="col" className={`${head} text-right`}>{h}</th>)}
    </tr>
  </thead>
)

function Teams({ teams }: { teams: UefaRankings['teams'] }) {
  return (
    <TableFrame minWidth="min-w-[760px]">
      <Head left={['Takım', 'Lig']} right={['Elo', '7 gün', 'Kadro değeri', 'Yaş ort.', 'Hücum', 'Savunma']} />
      <tbody>
        {teams.map((t) => (
          <tr key={t.id} className="border-b border-line last:border-0 hover:bg-raised">
            <td className={`${cell} text-soft`}>{t.rank}</td>
            <th scope="row" className={nameCell}><a href={link.team(t.id)} className="hover:underline">{t.name}</a></th>
            <td className="px-3 py-2.5 whitespace-nowrap text-soft">{leagueName(t.league)}</td>
            <td className={`${cell} font-semibold`}>{Math.round(t.elo)}</td>
            <td className={cell}><Change value={t.elo_delta_7d} /></td>
            <td className={cell}>{euroMillions(t.total_market_value_eur)}</td>
            <td className={cell}>{t.avg_age === null ? '—' : decimal(t.avg_age)}</td>
            <td className={cell}>{ratio(t.attack_rating)}</td>
            <td className={cell}>{ratio(t.defense_rating)}</td>
          </tr>
        ))}
      </tbody>
    </TableFrame>
  )
}

function Players({ players }: { players: UefaRankings['players'] }) {
  return (
    <TableFrame minWidth="min-w-[760px]">
      <Head left={['Oyuncu', 'Takım', 'Lig', 'Mevki']} right={['Yaş', 'Oyuncu Elo', '7 gün', 'Takıma etkisi', 'Tahmini değer']} />
      <tbody>
        {players.map((p) => (
          <tr key={p.id} className="border-b border-line last:border-0 hover:bg-raised">
            <td className={`${cell} text-soft`}>{p.rank}</td>
            <th scope="row" className={nameCell}><a href={link.player(p.id)} className="hover:underline">{p.name}</a></th>
            <td className="px-3 py-2.5 whitespace-nowrap"><a href={link.team(p.team_id)} className="hover:underline">{p.team}</a></td>
            <td className="px-3 py-2.5 whitespace-nowrap text-soft">{leagueName(p.league)}</td>
            <td className="px-3 py-2.5">{p.primary_position}</td>
            <td className={cell}>{p.age ?? '—'}</td>
            <td className={`${cell} font-semibold`}>{Math.round(p.player_elo)}</td>
            <td className={cell}><Change value={p.elo_delta_7d} /></td>
            <td className={cell}>{decimal(p.impact_elo)}</td>
            <td className={cell}>{euroMillions(p.market_value_eur)}</td>
          </tr>
        ))}
      </tbody>
    </TableFrame>
  )
}

export function UefaPage() {
  const { data, error } = useUefa()
  const [view, setView] = useState<'teams' | 'players'>('teams')
  if (!data) return <Notice error={error}>Avrupa sıralaması yükleniyor…</Notice>
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">Avrupa'nın en güçlü 100 {view === 'teams' ? 'takımı' : 'oyuncusu'}</h1>
        <Toggle label="Sıralama" options={{ teams: 'Takımlar', players: 'Oyuncular' }} value={view} onChange={setView} />
      </div>
      {view === 'teams' ? <Teams teams={data.teams} /> : <Players players={data.players} />}
      <p className="mt-2 text-xs text-soft">
        On ligin takım ve oyuncuları, UEFA maçlarıyla birbirine bağlanan tek bir Elo ölçeğinde sıralanır.
        Hücum ve savunma çarpanları lig içidir, ligler arasında karşılaştırılmaz.
      </p>
    </>
  )
}
