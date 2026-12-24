import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LEAGUES } from '../leagues'
import type { Fixture, Player, Team } from '../types'
import { eloChanges, expectedGoals, goalAverages, runWhatIf, simulateSeason, type Modifications } from './engine'

const load = <T>(name: string): T =>
  JSON.parse(readFileSync(new URL(`../../public/data/${name}.json`, import.meta.url), 'utf8'))
const teams = load<Team[]>('teams')
const players = load<Player[]>('players')
const fixtures = load<Fixture[]>('fixtures')

const none: Modifications = { removedPlayerIds: [], transferredPlayers: [] }
const run = (league: string, modifications = none, iterations = 5000) =>
  runWhatIf({ teams, players, fixtures, league, modifications, iterations })
const best = (teamId: string) =>
  players.filter((p) => p.team_id === teamId).reduce((a, b) => (b.impact_elo > a.impact_elo ? b : a))
const team = (r: ReturnType<typeof run>, id: string) => r.teams.find((t) => t.teamId === id)!

describe('expectedGoals', () => {
  const home = { attack_rating: 1.2, defense_rating: 0.9 }
  const away = { attack_rating: 0.8, defense_rating: 1.1 }
  const averages = { home: 1.6, away: 1.2 }
  it('değişiklik yokken kontrattaki formülün aynısıdır', () => {
    const { lambda_home, lambda_away } = expectedGoals(home, away, averages)
    expect(lambda_home).toBeCloseTo(1.6 * 1.2 * 1.1)
    expect(lambda_away).toBeCloseTo(1.2 * 0.8 * 0.9)
  })
  it('zayıflayan ev sahibi daha az atar, daha çok yer', () => {
    const normal = expectedGoals(home, away, averages)
    const weaker = expectedGoals(home, away, averages, -40)
    expect(weaker.lambda_home).toBeLessThan(normal.lambda_home)
    expect(weaker.lambda_away).toBeGreaterThan(normal.lambda_away)
  })
  it('gol ortalaması yalnızca oynanmış maçlardan hesaplanır', () => {
    expect(goalAverages([])).toEqual({ home: 1.5, away: 1.2 })
    const done = fixtures.filter((f) => f.status === 'FINISHED')
    expect(goalAverages(fixtures)).toEqual(goalAverages(done))
  })
})

describe('eloChanges', () => {
  const p = players.find((x) => x.impact_elo > 20)!
  const other = teams.find((t) => t.id !== p.team_id)!
  it('çıkarılan oyuncu takımından impact_elo kadar düşürür', () => {
    expect([...eloChanges(players, teams, { ...none, removedPlayerIds: [p.id] })]).toEqual([[p.team_id, -p.impact_elo]])
  })
  it('transfer bir takımdan düşer, diğerine aynı miktarı ekler', () => {
    const c = eloChanges(players, teams, { ...none, transferredPlayers: [{ playerId: p.id, toTeamId: other.id }] })
    expect(c.get(p.team_id)).toBe(-p.impact_elo)
    expect(c.get(other.id)).toBe(p.impact_elo)
  })
  it('hem çıkarılan hem gönderilen oyuncu yalnızca bir kez sayılır', () => {
    const c = eloChanges(players, teams, {
      removedPlayerIds: [p.id, p.id], transferredPlayers: [{ playerId: p.id, toTeamId: other.id }] })
    expect([...c]).toEqual([[p.team_id, -p.impact_elo]])
  })
  it('kendi takımına transfer hiçbir şeyi değiştirmez, bilinmeyen kimlik hata verir', () => {
    expect(eloChanges(players, teams, { ...none, transferredPlayers: [{ playerId: p.id, toTeamId: p.team_id }] }).size).toBe(0)
    expect(() => eloChanges(players, teams, { ...none, removedPlayerIds: ['yok'] })).toThrow('Bilinmeyen oyuncu')
    expect(() => eloChanges(players, teams, { ...none, transferredPlayers: [{ playerId: p.id, toTeamId: 'yok' }] })).toThrow('Bilinmeyen takım')
  })
})

describe.each(Object.keys(LEAGUES))('runWhatIf %s', (league) => {
  const base = run(league)

  it('olasılık toplamları tutarlı, değişiklik yokken fark sıfır', () => {
    const sum = (k: 'title_prob' | 'top4_prob' | 'relegation_prob') => base.teams.reduce((s, t) => s + t.baseline[k], 0)
    expect(sum('title_prob')).toBeCloseTo(1)
    expect(sum('top4_prob')).toBeCloseTo(4)
    expect(sum('relegation_prob')).toBeCloseTo(LEAGUES[league]!.relegationSlots)
    for (const t of base.teams) {
      expect(t.delta).toEqual({ expected_points: 0, title_prob: 0, top4_prob: 0, relegation_prob: 0 })
      expect(t.baseline.expected_points).toBeGreaterThanOrEqual(teams.find((x) => x.id === t.teamId)!.points)
    }
  })

  it('baseline teams.json ile birebir aynı, değişiklik yapılınca da öyle kalır', () => {
    const scenario = run(league, { ...none, removedPlayerIds: [best(base.teams[0]!.teamId).id] })
    for (const r of [base, scenario]) {
      for (const t of r.teams) {
        const { expected_points, title_prob, top4_prob, relegation_prob } = teams.find((x) => x.id === t.teamId)!
        expect(t.baseline).toEqual({ expected_points, title_prob, top4_prob, relegation_prob })
      }
    }
  })

  it('tarayıcı simülasyonu pipeline simülasyonuyla aynı modeli kullanır', () => {
    const own = teams.filter((t) => t.league === league)
    const sim = simulateSeason(own, fixtures.filter((f) => f.league === league), new Map(), LEAGUES[league]!, 10_000, 7)
    for (const t of own) {
      const s = sim.get(t.id)!
      expect(Math.abs(s.expected_points - t.expected_points), t.id).toBeLessThan(0.4)
      for (const k of ['title_prob', 'top4_prob', 'relegation_prob'] as const) {
        expect(Math.abs(s[k] - t[k]), `${t.id} ${k}`).toBeLessThan(0.025)
      }
    }
  })

  it('en yüksek impact_elo\'lu oyuncusu çıkarılan takımın şampiyonluk ihtimali düşer', () => {
    // Şansı %1'in altında olanlarda fark simülasyon gürültüsünden ayırt edilemez.
    const contenders = base.teams.filter((t) => t.baseline.title_prob >= 0.01)
    expect(contenders.length).toBeGreaterThan(0)
    for (const { teamId } of contenders) {
      const r = team(run(league, { ...none, removedPlayerIds: [best(teamId).id] }), teamId)
      expect(r.scenarioElo).toBeLessThan(r.baselineElo)
      expect(r.delta.title_prob, teamId).toBeLessThan(0)
      expect(r.delta.expected_points, teamId).toBeLessThan(0)
    }
  })

  it('transfer, alan takımı güçlendirir ve satanı zayıflatır', () => {
    const [first, second] = [...base.teams].sort((a, b) => b.baseline.title_prob - a.baseline.title_prob)
    const r = run(league, { ...none, transferredPlayers: [{ playerId: best(first!.teamId).id, toTeamId: second!.teamId }] })
    expect(team(r, first!.teamId).delta.title_prob).toBeLessThan(0)
    expect(team(r, second!.teamId).delta.title_prob).toBeGreaterThan(0)
  })

  it('aynı tohum aynı sonucu verir', () => {
    expect(run(league)).toEqual(base)
  })
})

it('puan eşitliğinde ikili averaj Süper Lig\'de, genel averaj Premier League\'de belirler', () => {
  const ids = ['a', 'b', 'c']
  const match = (h: string, a: string, hg: number, ag: number): Fixture => ({
    id: h + a, league: 'x', date: '', home_team_id: h, away_team_id: a, status: 'FINISHED', home_goals: hg, away_goals: ag })
  // a ve b 7 puanda. İkili averaj a'nın, genel averaj b'nin lehine.
  const done = [match('a', 'b', 1, 0), match('b', 'a', 0, 0), match('a', 'c', 0, 1), match('c', 'a', 0, 1),
    match('b', 'c', 9, 0), match('c', 'b', 0, 1)]
  const three = ids.map((id) => ({ ...teams[0]!, id, points: id === 'c' ? 3 : 7 }))
  const champion = (tiebreak: 'head_to_head' | 'goal_difference') =>
    [...simulateSeason(three, done, new Map(), { name: '', relegationSlots: 1, tiebreak }, 20, 1)].find(([, o]) => o.title_prob === 1)![0]
  expect(champion('head_to_head')).toBe('a')
  expect(champion('goal_difference')).toBe('b')
})
