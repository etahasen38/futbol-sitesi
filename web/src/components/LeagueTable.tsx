import { decimal, euroMillions, percent, ratio } from '../format'
import { link } from '../router'
import type { Team } from '../types'
import { useSort } from '../useSort'
import { cell, Change, nameCell, SortHeader, TableFrame } from './ui'

const COLUMNS = {
  // Sıra küçükten büyüğe iyidir; eksiyle çevrilince ilk tıklamada lider üstte kalır.
  position: (t: Team) => -t.position,
  name: (t: Team) => t.name,
  played: (t: Team) => t.played,
  difference: (t: Team) => t.goal_difference,
  points: (t: Team) => t.points,
  elo: (t: Team) => t.elo,
  change: (t: Team) => t.elo_delta_7d,
  value: (t: Team) => t.total_market_value_eur,
  attack: (t: Team) => t.attack_rating,
  defense: (t: Team) => -t.defense_rating,
  expected: (t: Team) => t.expected_points,
  title: (t: Team) => t.title_prob,
  top4: (t: Team) => t.top4_prob,
  relegation: (t: Team) => t.relegation_prob,
}

export function LeagueTable({ teams }: { teams: Team[] }) {
  const { sorted, sort } = useSort(teams, COLUMNS, 'position')
  return (
    <div>
      <TableFrame minWidth="min-w-[1120px]">
        <thead className="border-b border-line">
          <tr>
            <SortHeader column="position" sort={sort} title="Puan durumundaki sıra">#</SortHeader>
            <SortHeader column="name" sort={sort} left>Takım</SortHeader>
            <SortHeader column="played" sort={sort} title="Oynanan maç">O</SortHeader>
            <SortHeader column="difference" sort={sort} title="Averaj">Av</SortHeader>
            <SortHeader column="points" sort={sort}>Puan</SortHeader>
            <SortHeader column="elo" sort={sort} title="Bütün liglerle ortak ölçek">Elo</SortHeader>
            <SortHeader column="change" sort={sort} title="Son 7 gündeki Elo değişimi">7 gün</SortHeader>
            <SortHeader column="value" sort={sort} title="Oyuncuların tahmini değerlerinin toplamı">Kadro değeri</SortHeader>
            <SortHeader column="attack" sort={sort} title="Gol atma çarpanı. Lig ortalaması 1,00; yüksek olan iyi">Hücum</SortHeader>
            <SortHeader column="defense" sort={sort} title="Gol yeme çarpanı. Lig ortalaması 1,00; düşük olan iyi">Savunma</SortHeader>
            <SortHeader column="expected" sort={sort} title="Simülasyona göre sezon sonu beklenen toplam puan">xPts</SortHeader>
            <SortHeader column="title" sort={sort} left>Şampiyonluk</SortHeader>
            <SortHeader column="top4" sort={sort}>İlk 4</SortHeader>
            <SortHeader column="relegation" sort={sort} title="Doğrudan küme düşme; play-off sırası dahil değil">Düşme</SortHeader>
          </tr>
        </thead>
        <tbody>
          {sorted.map((t) => (
            <tr key={t.id} className="border-b border-line last:border-0 hover:bg-raised">
              <td className={`${cell} text-soft`}>{t.position}</td>
              <th scope="row" className={nameCell}>
                <a href={link.team(t.id)} className="hover:underline">{t.name}</a>
              </th>
              <td className={cell}>{t.played}</td>
              <td className={cell}>{t.goal_difference > 0 ? '+' : t.goal_difference < 0 ? '−' : ''}{Math.abs(t.goal_difference)}</td>
              <td className={`${cell} font-semibold`}>{t.points}</td>
              <td className={`${cell} font-semibold`}>{Math.round(t.elo)}</td>
              <td className={cell}><Change value={t.elo_delta_7d} /></td>
              <td className={cell}>{euroMillions(t.total_market_value_eur)}</td>
              <td className={cell}>{ratio(t.attack_rating)}</td>
              <td className={cell}>{ratio(t.defense_rating)}</td>
              <td className={cell}>{decimal(t.expected_points)}</td>
              <td className="px-3 py-2.5">
                <div className="flex items-center gap-3">
                  <div aria-hidden="true" className="h-2 w-20 rounded-full bg-accent/15">
                    <div className="h-2 rounded-full bg-accent" style={{ width: `${t.title_prob * 100}%` }} />
                  </div>
                  <span className="w-14 text-right tabular-nums">{percent(t.title_prob)}</span>
                </div>
              </td>
              <td className={cell}>{percent(t.top4_prob)}</td>
              <td className={cell}>{percent(t.relegation_prob)}</td>
            </tr>
          ))}
        </tbody>
      </TableFrame>
      <p className="mt-2 text-xs text-soft">
        Hücumda yüksek, savunmada düşük sayı iyidir. Avrupa ihtimali olarak ilk 4 gösterilir; Avrupa kupası kontenjanı ligden lige değişir.
        Olasılıklar ve xPts (beklenen sezon sonu puanı) 10.000 simülasyondan gelir.
      </p>
    </div>
  )
}
