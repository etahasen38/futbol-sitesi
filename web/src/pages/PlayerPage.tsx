import { useMemo, type ReactNode } from 'react'
import { drawPlayerCard } from '../card/cards'
import { DownloadButton } from '../components/DownloadButton'
import { LineChart } from '../components/LineChart'
import { Pitch } from '../components/Pitch'
import { RecentMatches } from '../components/RecentMatches'
import { button, Change, Notice, Panel, primaryButton, Stat, ValueChange } from '../components/ui'
import { useLeagues, type Index, type League } from '../data'
import { decimal, euroMillions, euroShort, fileSlug, integer } from '../format'
import { leagueName, POSITION_NAMES } from '../leagues'
import { link } from '../router'
import { playerRanks } from '../stats'
import type { Player } from '../types'

export const HISTORY_NOTE = 'Geçmiş değerler bugünkü modelle geriye dönük hesaplanır; o gün yayımlanmış piyasa değerleri değildir. Oyuncu verisi 2025/26 sezonunda başlar.'

function Tag({ children, estimated }: { children: ReactNode; estimated?: boolean }) {
  return <span className={`rounded border px-2 py-0.5 text-sm ${estimated ? 'border-dashed border-soft text-soft' : 'border-line bg-raised'}`}>{children}</span>
}

function Profile({ player, league, updated }: { player: Player; league: League; updated: string }) {
  const team = league.teams.find((t) => t.id === player.team_id)!
  const ranks = useMemo(() => playerRanks(player, league.players), [player, league])
  const simulate = link.simulator(league.id, { removedPlayerIds: [player.id], transferredPlayers: [] })
  return (
    <div className="space-y-6">
      <section className="grid gap-6 rounded-lg border border-line bg-panel p-5 md:grid-cols-[minmax(0,1fr)_13rem]">
        <div className="min-w-0">
          <h1 tabIndex={-1} className="text-2xl font-semibold outline-none sm:text-3xl">{player.name}</h1>
          <p className="mt-1 text-sm text-soft">
            <a href={link.team(team.id)} className="text-ink underline decoration-line underline-offset-4 hover:decoration-ink">{team.name}</a>
            {', '}<a href={link.league(league.id)} className="hover:text-ink hover:underline">{leagueName(league.id)}</a>
            {', '}{player.age === null ? 'yaşı bilinmiyor' : `${player.age} yaşında`}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Tag estimated={player.position_estimated}>
              {player.primary_position}, {POSITION_NAMES[player.primary_position]}{player.position_estimated && ' (tahmini)'}
            </Tag>
            {player.secondary_positions.map((p) => <span key={p} className="text-sm text-soft">{p}, {POSITION_NAMES[p]}</span>)}
          </div>
          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">
            <Stat label="Oyuncu Elo" sub={<>7 gün: <Change value={player.elo_delta_7d} /></>}>{Math.round(player.player_elo)}</Stat>
            <Stat label="Tahmini piyasa değeri" sub={<>7 gün: <ValueChange value={player.value_delta_7d} /></>}>{euroMillions(player.market_value_eur)}</Stat>
            <Stat label="Hücum etkisi" sub={`Toplam etki ${decimal(player.impact_elo)} Elo`}>{decimal(player.attack_impact_elo)}</Stat>
            <Stat label="Savunma etkisi">{decimal(player.defense_impact_elo)}</Stat>
            <Stat label="Lig sıralaması (Elo)" sub={`${ranks.position.place}. ${player.primary_position} (${ranks.position.of} oyuncu)`}>
              {ranks.league.place}. <span className="text-sm font-normal text-soft">/ {ranks.league.of}</span>
            </Stat>
          </dl>
          <p className="mt-5 text-sm text-soft">
            Bu sezon ligde {integer(player.minutes_season)} dakika, {player.goals_season} gol, {player.assists_season} asist.
            {player.minutes_uefa > 0 && ` UEFA maçlarında ${integer(player.minutes_uefa)} dakika.`}
          </p>
          {(player.position_estimated || player.age === null) && (
            <ul className="mt-3 space-y-1 border-l-2 border-line pl-3 text-xs text-soft">
              {player.position_estimated && <li>Mevki tahminidir: son iki sezonda ilk 11'de başladığı maç yok, kadro listesindeki grubundan ({POSITION_NAMES[player.primary_position].toLocaleLowerCase('tr')}) alındı.</li>}
              {player.age === null && <li>Kaynakta doğum tarihi yok. Değer, 25 yaşındaymış gibi hesaplandı.</li>}
            </ul>
          )}
          <div className="mt-5 flex flex-wrap gap-2">
            <a href={simulate} className={primaryButton}>Bu oyuncuyu kadrodan çıkar ve ligi simüle et</a>
            <a href={link.compare(player.id)} className={button}>Başka oyuncuyla kıyasla</a>
            <DownloadButton fileName={fileSlug(player.name)} draw={() => drawPlayerCard({ player, team, league, ranks, updated })} />
          </div>
        </div>
        <Pitch player={player} />
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Tahmini piyasa değeri" note={HISTORY_NOTE}>
          <LineChart label={`${player.name} piyasa değeri geçmişi`} format={euroMillions} axisFormat={euroShort}
            series={[{ name: 'Değer', color: 'var(--color-accent)', points: player.history.map((h) => ({ date: h.date, value: h.market_value_eur })) }]} />
        </Panel>
        <Panel title="Oyuncu Elo" note="Ay sonu değerleri ve bugün.">
          <LineChart label={`${player.name} Elo geçmişi`} format={(v) => String(Math.round(v))}
            series={[{ name: 'Elo', color: 'var(--color-accent)', points: player.history.map((h) => ({ date: h.date, value: h.elo })) }]} />
        </Panel>
      </div>
      <Panel title="Son maçlar" note="Δ, maç günü sonundaki değerle bir önceki günün farkıdır. Piyasa değeri bir maçta en çok 2,5 milyon euro artar, 2 milyon euro düşer. Oyuncunun kayıtlardaki ilk 15 maçında değer değişimi gösterilmez.">
        <RecentMatches matches={player.recent_matches} />
      </Panel>
    </div>
  )
}

export function PlayerPage({ id, index }: { id: string; index: Index }) {
  const entry = index.byId.get(id)
  const known = entry?.type === 'player'
  const { leagues, error } = useLeagues(known ? [entry.league] : [])
  if (!known) return <Notice>Bu oyuncu bulunamadı. Kapsamdaki liglerden ayrılmış olabilir.</Notice>
  const league = leagues.get(entry.league)
  const player = league?.players.find((p) => p.id === id)
  if (!league || !player) return <Notice error={error}>{entry.name} yükleniyor…</Notice>
  return <Profile key={id} player={player} league={league} updated={index.lastUpdated} />
}
