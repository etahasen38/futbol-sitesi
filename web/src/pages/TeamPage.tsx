import { useMemo } from 'react'
import { LineChart } from '../components/LineChart'
import { LineCards, StrengthMap } from '../components/Strength'
import { button, cell, Change, fromLg, fromSm, nameCell, Notice, Panel, SortHeader, Stat, TableFrame } from '../components/ui'
import { useLeagues, type Index, type League } from '../data'
import { decimal, euroMillions, integer, percent, power, shortDate } from '../format'
import { leagueName } from '../leagues'
import { link } from '../router'
import { DIFFICULTY, upcomingMatches } from '../stats'
import { POSITIONS, type Player, type Position, type Team } from '../types'
import { useSort } from '../useSort'
import { PositionText } from '../components/PositionText'

const COLUMNS = {
  name: (p: Player) => p.name,
  position: (p: Player) => POSITIONS.indexOf(p.primary_position),
  age: (p: Player) => p.age,
  minutes: (p: Player) => p.minutes_season,
  elo: (p: Player) => p.player_elo,
  impact: (p: Player) => p.impact_elo,
  value: (p: Player) => p.market_value_eur,
}

// Yeşilden kırmızıya; derece ayrıca yazıyla da belirtilir.
const DIFFICULTY_STYLE = [
  'bg-up/30 text-up', 'bg-up/15 text-up', 'bg-raised text-ink', 'bg-down/15 text-down', 'bg-down/30 text-down',
]

function Squad({ players }: { players: Player[] }) {
  const { sorted, sort } = useSort(players, COLUMNS, 'value')
  return (
    <TableFrame>
      <thead className="border-b border-line">
        <tr>
          <SortHeader column="name" sort={sort} left>Oyuncu</SortHeader>
          <SortHeader column="position" sort={sort} left className={fromSm}>Mevki</SortHeader>
          <SortHeader column="age" sort={sort} className={fromSm}>Yaş</SortHeader>
          <SortHeader column="minutes" sort={sort} title="Bu sezon ligde oynadığı dakika" className={fromLg}>Dakika</SortHeader>
          <SortHeader column="elo" sort={sort}>Güç İndeksi</SortHeader>
          <SortHeader column="impact" sort={sort} title="Oyuncu çıkınca takımın ne kadar zayıflayacağı" className={fromSm}>Etki Puanı</SortHeader>
          <SortHeader column="value" sort={sort}>Tahmini değer</SortHeader>
        </tr>
      </thead>
      <tbody>
        {sorted.map((p) => (
          <tr key={p.id} className="border-b border-line last:border-0 hover:bg-raised">
            <th scope="row" className={nameCell}><a href={link.player(p.id)} className="hover:underline">{p.name}</a>
              <span className="block truncate text-xs font-normal sm:hidden"><PositionText player={p} />{p.age !== null && `, ${p.age} yaş`}</span></th>
            <td className={`px-3 py-3 whitespace-nowrap ${fromSm}`}><PositionText player={p} /></td>
            <td className={`${cell} ${fromSm}`}>{p.age ?? '—'}</td>
            <td className={`${cell} ${fromLg}`}>{integer(p.minutes_season)}</td>
            <td className={cell}>{power(p.player_elo)}</td>
            <td className={`${cell} ${fromSm}`}>{decimal(p.impact_elo)}</td>
            <td className={`${cell} font-semibold`}>{euroMillions(p.market_value_eur)}</td>
          </tr>
        ))}
      </tbody>
    </TableFrame>
  )
}

function Upcoming({ league, team }: { league: League; team: Team }) {
  const matches = useMemo(() => upcomingMatches(league, team.id), [league, team])
  if (matches.length === 0) return <p className="py-6 text-center text-sm text-soft">Açıklanmış lig maçı kalmadı.</p>
  return (
    <ol className="divide-y divide-line">
      {matches.map((m) => (
        <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-3 text-sm">
          <div className="min-w-0">
            <a href={link.team(m.opponent.id)} className="font-medium hover:underline">{m.opponent.name}</a>
            <p className="text-xs text-soft">{shortDate(m.date)}, {m.home ? 'ev' : 'deplasman'}</p>
          </div>
          <span className={`rounded px-2 py-1 text-xs font-semibold tabular-nums ${DIFFICULTY_STYLE[m.difficulty]}`}>
            {DIFFICULTY[m.difficulty]}
          </span>
          <div className="col-span-2">
            <div aria-hidden="true" className="flex h-2 gap-0.5 overflow-hidden rounded-full">
              <div className="bg-up" style={{ width: `${m.win * 100}%` }} />
              <div className="bg-soft/50" style={{ width: `${m.draw * 100}%` }} />
              <div className="bg-down" style={{ width: `${m.loss * 100}%` }} />
            </div>
            <p className="mt-1 flex justify-between text-xs text-soft tabular-nums">
              <span>Galibiyet {percent(m.win)}</span><span>Beraberlik {percent(m.draw)}</span><span>Mağlubiyet {percent(m.loss)}</span>
            </p>
          </div>
        </li>
      ))}
    </ol>
  )
}

function Profile({ team, league }: { team: Team; league: League }) {
  const squad = useMemo(() => league.players.filter((p) => p.team_id === team.id), [league, team])
  const people = (position: Position) => {
    const { slots, starters, reserves } = team.depth_chart.positions[position]
    const known = (list: { id: string }[]) => list.flatMap(({ id }) => squad.find((p) => p.id === id) ?? [])
    return [{ label: slots ? 'İlk 11' : 'Oynayabilecekler', players: known(starters) }, { label: 'Yedekler', players: known(reserves).slice(0, 3) }]
  }
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-line bg-panel p-5">
        <h1 tabIndex={-1} className="text-2xl font-semibold outline-none sm:text-3xl">{team.name}</h1>
        <p className="mt-1 text-sm text-soft">
          <a href={link.league(league.id)} className="text-ink underline decoration-line underline-offset-4 hover:decoration-ink">{leagueName(league.id)}</a>
          {`, ${team.position}. sırada, ${team.played} maçta ${team.points} puan`}
        </p>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
          <Stat label="Güç İndeksi" sub={<>7 gün: <Change value={team.elo_delta_7d} /></>}>{power(team.elo)}</Stat>
          <Stat label="Kadro değeri" sub={`${team.squad_size} oyuncu`}>{euroMillions(team.total_market_value_eur)}</Stat>
          <Stat label="Yaş ortalaması">{team.avg_age === null ? '—' : decimal(team.avg_age)}</Stat>
          <Stat label="Şampiyonluk" sub={`İlk 4: ${percent(team.top4_prob)}, düşme: ${percent(team.relegation_prob)}`}>{percent(team.title_prob)}</Stat>
        </dl>
      </section>
      <Panel title="Kadro Güç Haritası" action={<a href={link.simulator(league.id, undefined, team.id)} className={button}>Simülatörde dene</a>}
        note="Mevki Skoru 0-100 arasıdır; 50, on ligin ortalama ilk 11 düzeyidir. İlk 11 ve yedekler birlikte değerlendirilir. Güçlü ve zayıf halkalar takımın kendi içindedir.">
        <div className="space-y-5">
          <LineCards strength={team.positional_strength} />
          <StrengthMap strength={team.positional_strength} people={people} />
        </div>
      </Panel>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Güç İndeksi geçmişi" note="Ay sonu değerleri. Takımın kapsamdaki on ligden birinde olmadığı sezonlarda çizgi kopar.">
          <LineChart label={`${team.name} Güç İndeksi geçmişi`} format={power}
            series={[{ name: 'Güç İndeksi', color: 'var(--color-accent)', points: team.elo_history.map((h) => ({ date: h.date, value: h.elo })) }]} />
        </Panel>
        <Panel title="Önümüzdeki 5 lig maçı" note="Zorluk, rakibin ligdeki güç sırasına göredir. Kupa ve UEFA maçları listede yoktur.">
          <Upcoming league={league} team={team} />
        </Panel>
      </div>
      <Panel title="Kadro" note="Soru işaretli mevkiler tahminidir. Yaşı bilinmeyenlerde — yazar.">
        <Squad players={squad} />
      </Panel>
    </div>
  )
}

export function TeamPage({ id, index }: { id: string; index: Index }) {
  const entry = index.byId.get(id)
  const known = entry?.type === 'team'
  const { leagues, error } = useLeagues(known ? [entry.league] : [])
  if (!known) return <Notice>Bu takım bulunamadı.</Notice>
  const league = leagues.get(entry.league)
  const team = league?.teams.find((t) => t.id === id)
  if (!league || !team) return <Notice error={error}>{entry.name} yükleniyor…</Notice>
  return <Profile key={id} team={team} league={league} />
}
