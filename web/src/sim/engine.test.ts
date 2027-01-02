import { describe, expect, it } from 'vitest'
import { LEAGUES } from '../leagues'
import { readLeague } from '../testData'
import type { Fixture, Player } from '../types'
import {
  expectedGoals, goalAverages, runReplay, runWhatIf, simulateSeason, squadChanges, type Modifications, type ReplayRow, type SimPlayer,
} from './engine'

const none: Modifications = { removedPlayerIds: [], transferredPlayers: [] }
const PROBABILITIES = ['title_prob', 'top4_prob', 'relegation_prob'] as const

describe('expectedGoals', () => {
  const home = { attack_rating: 1.2, defense_rating: 0.9 }
  const away = { attack_rating: 0.8, defense_rating: 1.1 }
  const averages = { home: 1.6, away: 1.2 }
  const normal = expectedGoals(home, away, averages)
  it('değişiklik yokken kontrattaki formülün aynısıdır', () => {
    expect(normal.lambda_home).toBeCloseTo(1.6 * 1.2 * 1.1)
    expect(normal.lambda_away).toBeCloseTo(1.2 * 0.8 * 0.9)
  })
  it('hücum kaybı yalnızca atılan golü, savunma kaybı yalnızca yenen golü değiştirir', () => {
    const attack = expectedGoals(home, away, averages, { attack: -30, defense: 0 })
    expect(attack.lambda_home).toBeLessThan(normal.lambda_home)
    expect(attack.lambda_away).toBe(normal.lambda_away)
    const defense = expectedGoals(home, away, averages, { attack: 0, defense: -30 })
    expect(defense.lambda_home).toBe(normal.lambda_home)
    expect(defense.lambda_away).toBeGreaterThan(normal.lambda_away)
  })
  it('gol ortalaması yalnızca oynanmış maçlardan hesaplanır', () => {
    expect(goalAverages([])).toEqual({ home: 1.5, away: 1.2 })
    const { fixtures } = readLeague('TUR-1')
    expect(goalAverages(fixtures)).toEqual(goalAverages(fixtures.filter((f) => f.status === 'FINISHED')))
  })
})

describe('squadChanges', () => {
  const p: SimPlayer = {
    id: 'p', team_id: 'a', primary_position: 'AM', secondary_positions: [], effective_elo: 1700,
    impact_elo: 25, attack_impact_elo: 20, defense_impact_elo: 5, impact_weight: 0.3,
  }
  // Derinlik tablosu verilmeyen takımlarda etkiler düz toplanır.
  const plain = (mods: Modifications) => new Map([...squadChanges([p], mods, [])].map(([id, s]) => [id, s.change]))
  it('çıkarılan oyuncunun iki etkisi ayrı ayrı düşer', () => {
    expect([...plain({ ...none, removedPlayerIds: ['p'] })]).toEqual([['a', { attack: -20, defense: -5 }]])
  })
  it('transfer bir takımdan düşer, diğerine aynı miktarı ekler', () => {
    const c = plain({ ...none, transferredPlayers: [{ playerId: 'p', toTeamId: 'b' }] })
    expect(c.get('a')).toEqual({ attack: -20, defense: -5 })
    expect(c.get('b')).toEqual({ attack: 20, defense: 5 })
  })
  it('hem çıkarılan hem gönderilen oyuncu bir kez sayılır, kendi takımına transfer etkisizdir', () => {
    expect([...plain({ removedPlayerIds: ['p', 'p'], transferredPlayers: [{ playerId: 'p', toTeamId: 'b' }] })])
      .toEqual([['a', { attack: -20, defense: -5 }]])
    expect(plain({ ...none, transferredPlayers: [{ playerId: 'p', toTeamId: 'a' }] }).size).toBe(0)
  })
  it('bilinmeyen oyuncu hata verir', () => {
    expect(() => plain({ ...none, removedPlayerIds: ['yok'] })).toThrow('Bilinmeyen oyuncu')
  })
})

describe.each(Object.keys(LEAGUES))('runWhatIf %s', (code) => {
  const { teams, players, fixtures } = readLeague(code)
  const run = (modifications = none) => runWhatIf({ teams, players, fixtures, league: code, modifications })
  const best = (teamId: string) =>
    players.filter((p) => p.team_id === teamId).reduce((a, b) => (b.impact_elo > a.impact_elo ? b : a))
  const base = run()
  const favourite = teams.reduce((a, b) => (b.title_prob > a.title_prob ? b : a))

  it('baseline puan durumuyla birebir aynı, olasılık toplamları tutarlı', () => {
    for (const t of base.teams) {
      const { expected_points, title_prob, top4_prob, relegation_prob } = teams.find((x) => x.id === t.teamId)!
      expect(t.baseline).toEqual({ expected_points, title_prob, top4_prob, relegation_prob })
      expect(t.delta).toEqual({ expected_points: 0, title_prob: 0, top4_prob: 0, relegation_prob: 0 })
    }
    const sum = (k: (typeof PROBABILITIES)[number]) => base.teams.reduce((s, t) => s + t.baseline[k], 0)
    expect(sum('title_prob')).toBeCloseTo(1, 2)
    expect(sum('top4_prob')).toBeCloseTo(4, 2)
    expect(sum('relegation_prob')).toBeCloseTo(LEAGUES[code]!.relegationSlots, 2)
  })

  it('tarayıcı simülasyonu pipeline simülasyonuyla aynı modeli kullanır', () => {
    const sim = simulateSeason(teams, fixtures, new Map(), LEAGUES[code]!, 10_000, 7)
    for (const t of teams) {
      const s = sim.get(t.id)!
      expect(Math.abs(s.expected_points - t.expected_points), t.id).toBeLessThan(0.4)
      for (const k of PROBABILITIES) expect(Math.abs(s[k] - t[k]), `${t.id} ${k}`).toBeLessThan(0.025)
    }
  })

  it('favorinin en etkili oyuncusu çıkınca şansı düşer', () => {
    const result = (id: string) => run({ ...none, removedPlayerIds: [id] }).teams.find((t) => t.teamId === favourite.id)!
    const top = result(best(favourite.id).id)
    expect(top.delta.expected_points).toBeLessThan(0)
    expect(top.delta.title_prob).toBeLessThan(0)
  })

  it('santrfor çıkınca en çok hücum, stoper ya da kaleci çıkınca en çok savunma zayıflar', () => {
    const strongest = (positions: string[]) => players.filter((p) => positions.includes(p.primary_position))
      .sort((a, b) => b.impact_elo - a.impact_elo).slice(0, 5)
    const change = (p: Player) => squadChanges(players, { ...none, removedPlayerIds: [p.id] }, teams).get(p.team_id)!.change
    for (const p of strongest(['ST'])) expect(change(p).attack, p.name).toBeLessThan(change(p).defense)
    for (const p of strongest(['CB', 'GK'])) expect(change(p).defense, p.name).toBeLessThan(change(p).attack)
  })

  it('transfer, alan takımı güçlendirir ve satanı zayıflatır', () => {
    const second = teams.filter((t) => t !== favourite).reduce((a, b) => (b.title_prob > a.title_prob ? b : a))
    const r = run({ ...none, transferredPlayers: [{ playerId: best(favourite.id).id, toTeamId: second.id }] })
    expect(r.teams.find((t) => t.teamId === favourite.id)!.delta.expected_points).toBeLessThan(0)
    expect(r.teams.find((t) => t.teamId === second.id)!.delta.expected_points).toBeGreaterThan(0)
  })
})

const match = (h: string, a: string, hg: number | null, ag: number | null, date = ''): Fixture => ({
  id: h + a + date, date, home_team_id: h, away_team_id: a, status: hg === null ? 'SCHEDULED' : 'FINISHED', home_goals: hg, away_goals: ag, home_elo: null, away_elo: null, elo_change: null })
const side = (id: string, points: number) => ({
  id, points, position: 1, elo: 1500, attack_rating: 1, defense_rating: 1, expected_points: 0, title_prob: 0, top4_prob: 0, relegation_prob: 0 })

it('puan eşitliğini her ligin kendi kuralı bozar', () => {
  // a ve b 7 puanda. İkili averaj a'nın, genel averaj b'nin lehine.
  const done = [match('a', 'b', 1, 0), match('b', 'a', 0, 0), match('a', 'c', 0, 1), match('c', 'a', 0, 1),
    match('b', 'c', 9, 0), match('c', 'b', 0, 1)]
  const champion = (tiebreak: 'head_to_head' | 'goal_difference' | 'wins', fixtures = done, teams = [side('a', 7), side('b', 7), side('c', 3)]) =>
    [...simulateSeason(teams, fixtures, new Map(), { name: '', relegationSlots: 1, europeanPlaces: 1, tiebreak }, 20, 1)].find(([, o]) => o.title_prob === 1)?.[0]
  expect(champion('head_to_head')).toBe('a')
  expect(champion('goal_difference')).toBe('b')
  // b bir maçı 5-0 kazandı, a üç beraberlik aldı ama iki maç kazandı: Belçika'da galibiyet sayısı önce gelir.
  const wins = [match('a', 'c', 1, 0), match('c', 'a', 0, 1), match('b', 'c', 9, 0)]
  expect(champion('wins', wins, [side('a', 6), side('b', 6), side('c', 0)])).toBe('a')
})

it('bölünen ligde alt yarı, puanı daha yüksek olsa da üst yarıyı geçemez', () => {
  // 4 takım, 3 hafta sonra bölünme. Bölünme fikstürü açıklanmış: a-b üstte, c-d altta.
  const before = [match('a', 'b', 1, 0, '1'), match('c', 'd', 0, 0, '1'), match('a', 'c', 1, 0, '2'), match('b', 'd', 1, 0, '2'),
    match('a', 'd', 1, 0, '3'), match('b', 'c', 1, 0, '3')]
  const after = [match('a', 'b', 0, 0, '4'), match('c', 'd', 1, 0, '4')]
  const teams = [side('a', 10), side('b', 7), side('c', 20), side('d', 1)]
  const out = simulateSeason(teams, [...before, ...after], new Map(), { name: '', relegationSlots: 1, europeanPlaces: 1, tiebreak: 'goal_difference', splitAfter: 3 }, 10, 1)
  expect(out.get('a')!.title_prob).toBe(1)
  expect(out.get('d')!.relegation_prob).toBe(1)
})

describe.each(Object.keys(LEAGUES))('runReplay %s', (code) => {
  const { teams, players, fixtures } = readLeague(code)
  const run = (modifications = none, teamOverrides?: typeof teams) => runReplay({ replay: true, teams, players, fixtures, league: code, modifications, teamOverrides, iterations: 2000 })
  const base = run()
  const sum = (value: (r: ReplayRow) => number, rows = base) => rows.reduce((s, r) => s + value(r), 0)
  const done = fixtures.filter((f) => f.status === 'FINISHED')

  it('bugüne kadar: gerçek tabloyla karşılaştırır, yalnızca oynanmış maçları sayar', () => {
    for (const r of base) {
      const t = teams.find((x) => x.id === r.teamId)!
      expect(r.toDate).toMatchObject({ played: t.played, actualPoints: t.points, actualRank: t.position })
      expect(r.toDate.points).toBeLessThanOrEqual(3 * t.played)
      expect(r.toDate.pointsDelta).toBeCloseTo(r.toDate.points - t.points)
      expect(r.toDate.rankDelta).toBe(t.position - r.toDate.rank)
    }
    expect(base.map((r) => r.toDate.rank).sort((a, b) => a - b)).toEqual(teams.map((_, i) => i + 1))
    const total = sum((r) => r.toDate.points)
    expect(total).toBeGreaterThan(2 * done.length)
    expect(total).toBeLessThan(3 * done.length)
  })

  it('sezon sonu: gerçek sonuçlardan etkilenmez, olasılık toplamları sıraların sayısıdır', () => {
    const { europeanPlaces, relegationSlots } = LEAGUES[code]!
    expect(sum((r) => r.season.outcome.title_prob)).toBeCloseTo(1)
    expect(sum((r) => r.season.outcome.europe_prob)).toBeCloseTo(europeanPlaces)
    expect(sum((r) => r.season.outcome.relegation_prob)).toBeCloseTo(relegationSlots)
    // Aynı gol ortalamasıyla, skorlar takımlar arasında yer değiştirse de sezon sonu aynı çıkar.
    const points = new Map(teams.map((t) => [t.id, 0]))
    const swapped = fixtures.map((f) => {
      if (f.status !== 'FINISHED') return f
      const other = done[done.length - 1 - done.indexOf(f)]!
      const gap = other.home_goals! - other.away_goals!
      points.set(f.home_team_id, points.get(f.home_team_id)! + (gap > 0 ? 3 : gap === 0 ? 1 : 0))
      points.set(f.away_team_id, points.get(f.away_team_id)! + (gap < 0 ? 3 : gap === 0 ? 1 : 0))
      return { ...f, home_goals: other.home_goals, away_goals: other.away_goals }
    })
    const again = runReplay({ replay: true, teams: teams.map((t) => ({ ...t, points: points.get(t.id)! })), players, fixtures: swapped, league: code, modifications: none, iterations: 2000 })
    expect(again.map((r) => r.season.outcome)).toEqual(base.map((r) => r.season.outcome))
  })

  it('en etkili oyuncu çıkınca iki görünümde de puan düşer; takım yerine başka takım konabilir', () => {
    const star = players.reduce((a, b) => (b.impact_elo > a.impact_elo ? b : a))
    const row = run({ ...none, removedPlayerIds: [star.id] }).find((r) => r.teamId === star.team_id)!
    expect(row.toDate.points).toBeLessThan(row.toDate.before.points)
    expect(row.season.outcome.expected_points).toBeLessThan(row.season.before.expected_points)
    const best = teams.reduce((a, b) => (b.elo > a.elo ? b : a))
    const worst = teams.reduce((a, b) => (b.elo < a.elo ? b : a))
    const swap = run(none, [{ ...best, id: worst.id }]).find((r) => r.teamId === worst.id)!
    expect(swap.season.outcome.expected_points).toBeGreaterThan(swap.season.before.expected_points + 10)
    expect(swap.season.before).toEqual(base.find((r) => r.teamId === worst.id)!.season.outcome)
  })

  it('ortalama oyuncuyla telafi hiçbir asıl oyuncuda kaybı büyütmez', () => {
    for (const t of teams) for (const p of players.filter((x) => x.team_id === t.id)) {
      if (!Object.values(t.depth_chart.positions).some((c) => c.slots && c.starters.some((s) => s.id === p.id))) continue
      const total = (fill?: 'average') => {
        const c = squadChanges(players, { ...none, removedPlayerIds: [p.id], fill }, teams).get(t.id)!
        return c.change.attack + c.change.defense
      }
      expect(total('average'), p.name).toBeGreaterThanOrEqual(total() - 0.15) // yayımlanan etki yuvarlanmıştır
    }
  })
})

it('silinen puan sezon başından simülasyonda da geçerlidir', () => {
  const teams = [side('a', 0), side('b', 0)] // a'nın 3 puanı silinmiş
  const fixtures = [match('a', 'b', 1, 0, '1'), match('b', 'a', null, null, '2')]
  const rows = runReplay({ replay: true, teams, players: [], fixtures, league: 'TUR-1', modifications: none, iterations: 500 })
  const clean = runReplay({ replay: true, teams: [side('a', 3), side('b', 0)], players: [], fixtures, league: 'TUR-1', modifications: none, iterations: 500 })
  expect(rows[0]!.toDate.points).toBeCloseTo(clean[0]!.toDate.points - 3)
  expect(rows[0]!.season.outcome.expected_points).toBeCloseTo(clean[0]!.season.outcome.expected_points - 3)
})
