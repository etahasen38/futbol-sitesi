import { useMemo } from 'react'
import { LineChart } from '../components/LineChart'
import { LineCards, LineChips, StrengthMap } from '../components/Strength'
import { Badge, cell, fromLg, fromSm, headCell, nameCell, Notice, Panel, Stat, TableFrame } from '../components/ui'
import { countryName } from '../countries'
import { useNationalTeams, type Index } from '../data'
import { euroMillions, power } from '../format'
import { leagueName, POSITION_NAMES } from '../leagues'
import { link } from '../router'
import { POSITIONS, type NationalTeam, type Position } from '../types'

const CONFEDERATIONS: Record<NationalTeam['confederation'], string> = {
  UEFA: 'Avrupa', CONMEBOL: 'Güney Amerika', CAF: 'Afrika', AFC: 'Asya', CONCACAF: 'Kuzey ve Orta Amerika', OFC: 'Okyanusya',
}
const FULL_SQUAD = 26

/** Kadro değeri yalnızca on ligdeki oyuncuları sayar; eksik kadroda bunun nedeni yanında yazar. */
function PartialSquad({ team }: { team: NationalTeam }) {
  if (team.squad.length >= FULL_SQUAD) return null
  return <Badge title="Kadro değeri ve hat skorları yalnızca bu oyunculardan hesaplanır">Avrupa Top 10 liglerinden {team.squad.length} oyuncu</Badge>
}

export function NationalTeamsPage({ query }: { query: URLSearchParams }) {
  const { data, error } = useNationalTeams()
  if (!data) return <Notice error={error}>Milli takımlar yükleniyor…</Notice>
  const keys = (Object.keys(CONFEDERATIONS) as NationalTeam['confederation'][]).filter((c) => data.teams.some((t) => t.confederation === c))
  const picked = keys.find((c) => c === query.get('conf'))
  const teams = data.teams.filter((t) => !picked || t.confederation === picked)
  const pill = (active: boolean) =>
    `rounded-full border px-3 py-1.5 text-sm whitespace-nowrap ${active ? 'border-accent bg-accent/15 font-semibold' : 'border-line text-soft hover:bg-raised hover:text-ink'}`
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Milli Takım Güç Sıralaması</h1>
        <p className="mt-1 text-sm text-soft">Dünyanın en güçlü {data.teams.length} milli takımı, milli maç sonuçlarına göre.</p>
      </div>
      <nav aria-label="Konfederasyon" className="flex flex-wrap gap-2">
        <a href={link.nationalTeams()} aria-current={picked ? undefined : 'page'} className={pill(!picked)}>Tümü</a>
        {keys.map((c) => <a key={c} href={link.nationalTeams(c)} title={CONFEDERATIONS[c]} aria-current={c === picked ? 'page' : undefined} className={pill(c === picked)}>{c}</a>)}
      </nav>
      <TableFrame>
        <thead className="border-b border-line">
          <tr>
            <th scope="col" title="Dünya sırası" className={`${headCell} text-right`}>#</th>
            <th scope="col" className={`${headCell} text-left`}>Milli takım</th>
            <th scope="col" title="Kaleci, savunma, orta saha, hücum" className={`${headCell} ${fromSm} text-right`}>Hat skorları</th>
            <th scope="col" title="Milli takımların kendi ölçeği" className={`${headCell} text-right`}>Güç İndeksi</th>
            <th scope="col" className={`${headCell} text-right`}>Kadro değeri</th>
          </tr>
        </thead>
        <tbody>
          {teams.map((t) => (
            <tr key={t.id} className="border-b border-line last:border-0 hover:bg-raised">
              <td className={`${cell} text-soft`}>{t.rank}</td>
              <th scope="row" className={nameCell}>
                <a href={link.nationalTeam(t.id)} className="hover:underline">{countryName(t.name)}</a>
                <span className="block text-xs font-normal text-soft">{t.confederation}</span>
              </th>
              <td className={`${cell} ${fromSm}`}><LineChips lines={t.positional_strength.lines} /></td>
              <td className={`${cell} text-base font-semibold`}>{power(t.elo)}</td>
              <td className="px-2 py-3 text-right tabular-nums sm:px-3">
                <span className="flex flex-col items-end justify-end gap-x-3 gap-y-1 lg:flex-row lg:items-center">
                  <span className="whitespace-nowrap lg:order-last">{t.squad.length > 0 ? euroMillions(t.squad_value_eur) : '—'}</span>
                  <span className="w-32 leading-none lg:w-auto lg:max-w-none lg:whitespace-nowrap"><PartialSquad team={t} /></span>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </TableFrame>
      <p className="text-xs text-soft">
        Milli takımların Güç İndeksi kulüplerinkiyle aynı ölçekte değildir. Kadro değeri ve hat skorları yalnızca Avrupa'nın on ligindeki
        oyunculardan hesaplanır; yeterli oyuncusu olmayan hatta — yazar. Hat skorları sırasıyla kaleci, savunma, orta saha ve hücumdur.
      </p>
    </div>
  )
}

function Profile({ team, index }: { team: NationalTeam; index: Index }) {
  const name = countryName(team.name)
  const squad = useMemo(() => [...team.squad].sort((a, b) =>
    POSITIONS.indexOf(a.position) - POSITIONS.indexOf(b.position) || b.player_elo - a.player_elo), [team])
  const people = (position: Position) => [{ label: 'Kadrodaki oyuncular', players: squad.filter((p) => p.position === position) }]
  const missing = Object.values(team.positional_strength.lines).some((s) => s === null)
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-line bg-panel p-5">
        <h1 tabIndex={-1} className="text-2xl font-semibold outline-none sm:text-3xl">{name}</h1>
        <p className="mt-1 text-sm text-soft">
          <a href={link.nationalTeams(team.confederation)} className="text-ink underline decoration-line underline-offset-4 hover:decoration-ink">{team.confederation}</a>
          {`, ${CONFEDERATIONS[team.confederation]}`}
        </p>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
          <Stat label="Dünya sırası">{team.rank}.</Stat>
          <Stat label="Güç İndeksi" sub="Milli takım ölçeği">{power(team.elo)}</Stat>
          <Stat label="Kadro değeri" sub={<PartialSquad team={team} />}>{team.squad.length > 0 ? euroMillions(team.squad_value_eur) : '—'}</Stat>
        </dl>
      </section>
      {team.squad.length > 0 && (
        <Panel title="Kadro Güç Haritası"
          note={`Skorlar kulüp takımlarıyla aynı 0-100 ölçeğindedir ve yalnızca aşağıdaki kadrodan hesaplanır.${missing ? ' On ligde oyuncusu olmayan mevkide ve o mevkinin hattında — yazar.' : ''}`}>
          <div className="space-y-5">
            <LineCards strength={team.positional_strength} />
            <StrengthMap strength={team.positional_strength} people={people} />
          </div>
        </Panel>
      )}
      <Panel title="Güç İndeksi geçmişi" note="Maç oynanan ayların sonundaki değerler.">
        <LineChart label={`${name} Güç İndeksi geçmişi`} format={power}
          series={[{ name: 'Güç İndeksi', color: 'var(--color-accent)', points: team.elo_history.map((h) => ({ date: h.date, value: h.elo })) }]} />
      </Panel>
      <Panel title="Milli Takım Kadrosu" action={<PartialSquad team={team} />}
        note={`Avrupa'nın on ligindeki oyunculardan en güçlü ${FULL_SQUAD} kişi seçilir; resmi aday kadro değildir.${squad.some((p) => p.called_up) ? ' İşaretli oyuncular açıklanan son kadroda da vardı.' : ''}`}>
        {squad.length === 0
          ? <p className="py-6 text-center text-sm text-soft">On ligde bu ülkeden oyuncu yok.</p>
          : <TableFrame>
            <thead className="border-b border-line">
              <tr>
                <th scope="col" className={`${headCell} text-left`}>Oyuncu</th>
                <th scope="col" className={`${headCell} ${fromSm} text-left`}>Mevki</th>
                <th scope="col" className={`${headCell} ${fromLg} text-left`}>Kulüp</th>
                <th scope="col" className={`${headCell} text-right`}>Güç İndeksi</th>
                <th scope="col" className={`${headCell} text-right`}>Tahmini değer</th>
              </tr>
            </thead>
            <tbody>
              {squad.map((p) => {
                const club = index.byId.get(p.team_id)?.name ?? leagueName(p.league)
                return (
                  <tr key={p.id} className="border-b border-line last:border-0 hover:bg-raised">
                    <th scope="row" className={nameCell}>
                      <a href={link.player(p.id)} className="hover:underline">{p.name}</a>
                      {p.called_up && <span title="Açıklanan son kadrodaydı" className="ml-2 text-xs text-accent">✓<span className="sr-only"> açıklanan son kadroda</span></span>}
                      <span className="block truncate text-xs font-normal text-soft lg:hidden"><span className="sm:hidden">{p.position}, </span>{club}</span>
                    </th>
                    <td className={`px-3 py-3 whitespace-nowrap ${fromSm}`}>{POSITION_NAMES[p.position]}</td>
                    <td className={`px-3 py-3 whitespace-nowrap text-soft ${fromLg}`}><a href={link.team(p.team_id)} className="hover:underline">{club}</a></td>
                    <td className={cell}>{power(p.player_elo)}</td>
                    <td className={`${cell} font-semibold`}>{euroMillions(p.market_value_eur)}</td>
                  </tr>
                )
              })}
            </tbody>
          </TableFrame>}
      </Panel>
    </div>
  )
}

export function NationalTeamPage({ id, index }: { id: string; index: Index }) {
  const { data, error } = useNationalTeams()
  if (!data) return <Notice error={error}>Milli takım yükleniyor…</Notice>
  const team = data.teams.find((t) => t.id === id)
  return team ? <Profile key={id} team={team} index={index} /> : <Notice>Bu milli takım sıralamada yok.</Notice>
}
