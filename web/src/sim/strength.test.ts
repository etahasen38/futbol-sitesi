import { describe, expect, it } from 'vitest'
import { LEAGUES } from '../leagues'
import { readLeague, readNationalTeams, readTournaments } from '../testData'
import { POSITIONS, type DepthChart, type Position } from '../types'
import type { Modifications } from './engine'
import { changeSquad, positionalStrength, type SimPlayer } from './strength'
import { runCupWhatIf, simulateTournament } from './tournament'

const none: Modifications = { removedPlayerIds: [], transferredPlayers: [] }
const total = (c: { attack: number; defense: number }) => c.attack + c.defense

/** Her mevkide bir asıl (1800) olan takım; yedekler parametreyle. */
function chart(reserves: Partial<Record<Position, [string, number][]>> = {}, slots: Partial<Record<Position, number>> = {}): DepthChart {
  return {
    emergency_elo: 1500, average_elo: 1600, level: 1,
    positions: Object.fromEntries(POSITIONS.map((p) => [p, {
      slots: slots[p] ?? 1,
      starters: Array.from({ length: slots[p] ?? 1 }, (_, i) => ({ id: `${p}${i}`, elo: 1800 })),
      reserves: (reserves[p] ?? []).map(([id, elo]) => ({ id, elo })),
    }])) as DepthChart['positions'],
  }
}
function player(id: string, position: Position, elo: number, replacement: number, extra: Partial<SimPlayer> = {}): SimPlayer {
  const impact = 45 * Math.tanh((0.2 * (0.5 * (elo - 1600) + 0.5 * Math.max(0, elo - replacement))) / 45)
  const attack = position === 'ST' ? 0.95 : 0.1
  return { id, team_id: 'a', primary_position: position, secondary_positions: [], effective_elo: elo, impact_weight: 0.2,
    impact_elo: impact, attack_impact_elo: impact * attack, defense_impact_elo: impact * (1 - attack), ...extra }
}

describe('changeSquad, ayrılanın yerine ortalama oyuncu', () => {
  const star = player('ST0', 'ST', 1900, 1550)
  const team = chart({ ST: [['yedek', 1550]] }) // kalan ilk 11'in ortalaması 1800
  it('kayıp, ayrılanla ortalama oyuncunun farkıdır ve yedekle devam etmekten azdır', () => {
    const r = changeSquad(team, [star], [], true)
    expect(r.fills).toEqual([{ playerId: 'ST0', position: 'ST', elo: 1800, benched: false }])
    expect(total(r.change)).toBeCloseTo(-45 * Math.tanh((0.2 * 100) / 45))
    expect(total(r.change)).toBeGreaterThan(total(changeSquad(team, [star], []).change))
    expect(r.strength!.after.positions.ST.starters).toBe(80)
  })
  it('ortalama düzeydeki oyuncu çıkınca takım değişmez', () => {
    expect(total(changeSquad(team, [player('ST0', 'ST', 1800, 1550)], [], true).change)).toBeCloseTo(0)
  })
  it('kadrodaki yedek ortalamadan iyiyse o oynar, sonuç telafisizle aynıdır', () => {
    const deep = chart({ ST: [['yedek', 1850]] })
    const p = player('ST0', 'ST', 1900, 1850)
    const r = changeSquad(deep, [p], [], true)
    expect(r.fills[0]!.benched).toBe(true)
    expect(total(r.change)).toBeCloseTo(total(changeSquad(deep, [p], []).change))
  })
  it('kulübeden ayrılan zayıf yedek takımı güçlendirmez', () => {
    expect(total(changeSquad(team, [player('yedek', 'ST', 1550, 1500)], [], true).change)).toBeCloseTo(0)
  })
})

describe('changeSquad', () => {
  it('santrfor çıkınca yalnızca ST ve ATT düşer; yedek zayıfsa düşüş serttir', () => {
    const drop = (reserve: number) => {
      const r = changeSquad(chart({ ST: [['yedek', reserve]] }), [player('ST0', 'ST', 1800, reserve)], [])
      const { before, after } = r.strength!
      expect(after.positions.CB).toEqual(before.positions.CB)
      expect(after.lines.DEF).toBe(before.lines.DEF)
      expect(after.lines.ATT!).toBeLessThan(before.lines.ATT!)
      return { score: before.positions.ST.score! - after.positions.ST.score!, elo: -total(r.change) }
    }
    const [strong, weak] = [drop(1780), drop(1550)]
    expect(weak.score).toBeGreaterThan(strong.score)
    expect(weak.elo).toBeGreaterThan(strong.elo * 1.5) // etkinin yarısı takım ortalamasına göredir
  })
  it('aynı mevkiden iki kişi çıkınca bir yedek yalnızca bir boşluğu doldurur', () => {
    const c = chart({ CB: [['y', 1700]] }, { CB: 2 })
    const [a, b] = [player('CB0', 'CB', 1800, 1700), player('CB1', 'CB', 1800, 1700)]
    const one = total(changeSquad(c, [a], []).change)
    expect(one).toBeCloseTo(-a.impact_elo)
    expect(total(changeSquad(c, [a, b], []).change)).toBeLessThan(2 * one - 5)
    expect(changeSquad(c, [b, a], []).change).toEqual(changeSquad(c, [a, b], []).change)
  })
  it('gelen oyuncu, yerini aldığı oyuncudan ne kadar iyiyse o kadar katkı verir', () => {
    const c = chart({ ST: [['y', 1600]] })
    const star = player('yeni', 'ST', 1900, 1500, { team_id: 'b' })
    const joins = changeSquad(c, [], [star])
    expect(total(joins.change)).toBeCloseTo(45 * Math.tanh(20 / 45))
    expect(joins.strength!.after.positions.ST.depth).toBe(80)   // eski santrfor yedeğe geçer
    const swap = changeSquad(c, [player('ST0', 'ST', 1800, 1600)], [star])
    expect(total(swap.change)).toBeGreaterThan(0)
    expect(total(swap.change)).toBeLessThan(total(joins.change) + 5)
    const spare = changeSquad(c, [], [player('orta', 'ST', 1700, 1500, { team_id: 'b' })])
    expect(total(spare.change)).toBeCloseTo(0.2 * 0.2 * 100, 1)
  })
})

describe.each(Object.keys(LEAGUES))('mevki güçleri %s', (code) => {
  const { teams, players } = readLeague(code)
  it('dosyadaki skorlar derinlik tablosundan aynen çıkar', () => {
    for (const t of teams) {
      const s = positionalStrength(t.depth_chart)
      for (const p of POSITIONS) expect(Math.abs(s.positions[p].score! - t.positional_strength.positions[p].score!), `${t.id} ${p}`).toBeLessThan(0.11)
      for (const k of ['GK', 'DEF', 'MID', 'ATT'] as const) expect(Math.abs(s.lines[k]! - t.positional_strength.lines[k]!)).toBeLessThan(0.11)
    }
  })
  it('her oyuncunun tek başına çıkışı, yayımlanan etkisi kadardır', () => {
    const byId = new Map(teams.map((t) => [t.id, t]))
    for (const p of players) {
      const { change } = changeSquad(byId.get(p.team_id)!.depth_chart, [p], [])
      expect(change.attack, p.name).toBeCloseTo(-p.attack_impact_elo, 5)
      expect(change.defense, p.name).toBeCloseTo(-p.defense_impact_elo, 5)
    }
  })
})

describe.each(readTournaments().map((t) => [t.id, t] as const))('turnuva %s', (_, tournament) => {
  it('tarayıcı simülasyonu pipeline ile aynı modeli kullanır', () => {
    // Dosyadaki sayılar 10.000 simülasyondan gelir; bu taraf daha çok oynatır ki fark şanstan eşiği aşmasın.
    const sim = simulateTournament(tournament, new Map(), 40_000, 7)
    for (const row of tournament.standings) {
      const s = sim.get(row.team_id)!
      expect(Math.abs(s.expected_points - row.expected_points), row.team_id).toBeLessThan(0.15)
      for (const k of ['top8_prob', 'playoff_prob', 'eliminated_prob', 'final_prob', 'title_prob'] as const) {
        expect(Math.abs(s[k] - row[k]), `${row.team_id} ${k}`).toBeLessThan(0.025)
      }
    }
  })
  it('favorinin en etkili oyuncusu çıkınca şampiyonluk şansı düşer', () => {
    const favourite = tournament.standings.filter((r) => tournament.teams.find((t) => t.id === r.team_id)!.league)
      .reduce((a, b) => (b.title_prob > a.title_prob ? b : a)).team_id
    const league = readLeague(tournament.teams.find((t) => t.id === favourite)!.league!)
    const best = league.players.filter((p) => p.team_id === favourite).reduce((a, b) => (b.impact_elo > a.impact_elo ? b : a))
    const input = { tournament, players: league.players, squads: league.teams }
    const row = (mods: Modifications) => runCupWhatIf({ ...input, modifications: mods }).find((r) => r.teamId === favourite)!
    expect(row(none).delta.title_prob).toBe(0)
    const r = row({ ...none, removedPlayerIds: [best.id] })
    expect(r.delta.title_prob).toBeLessThan(0)
    expect(r.strength!.after.positions[best.primary_position].score!).toBeLessThan(r.strength!.before.positions[best.primary_position].score!)
  })
})

it('eleme turlarında oynanmış maçlar ve penaltılar sonucu belirler', () => {
  const t = structuredClone(readTournaments()[0]!)
  const [a, b] = t.teams.map((x) => x.id) as [string, string]
  t.fixtures.push({ id: 'final', date: '2027-06-05T19:00:00Z', stage: 'final', home_team_id: a, away_team_id: b, status: 'FINISHED',
    home_goals: 1, away_goals: 1, home_elo: null, away_elo: null, elo_change: null, extra_time: true, advances: 'away' })
  expect(simulateTournament(t, new Map(), 50, 1).get(b)!.title_prob).toBe(1)
})

it('milli takımlar sıralı ve kadrolar en çok 26 kişi', () => {
  const teams = readNationalTeams()
  expect(teams.map((t) => t.elo)).toEqual(teams.map((t) => t.elo).sort((x, y) => y - x))
  expect(teams.every((t) => t.squad.length <= 26)).toBe(true)
})

it('ilk 11\'de asıl mevkisi dışında oynayan çıkınca o yeri oradaki yedek alır', () => {
  const team = chart({ DM: [['dm-yedek', 1700]], CM: [['cm-yedek', 1650]] })
  const { strength } = changeSquad(team, [player('DM0', 'CM', 1800, 1700)], [])
  expect(strength!.after.positions.DM.starters).toBeLessThan(strength!.before.positions.DM.starters!)
  expect(strength!.after.positions.DM.starters).toBe(67.5) // 1700
  expect(strength!.after.positions.CM).toEqual(strength!.before.positions.CM)
})
