import { useEffect, useReducer, useState } from 'react'
import { msg } from './i18n'
import type { Explore, IndexEntry, LeagueFile, LeagueFixture, MatchPlayers, Meta, NationalTeams, Player, SeasonMovers, Team, UefaTournaments, WeeklyFile } from './types'

export interface League {
  id: string
  teams: Team[]
  players: Player[]
  fixtures: LeagueFixture[]
  currentRound: number
}

/** Arama dosyası; takım ve oyuncunun hangi ligde olduğunu da buradan biliriz. */
export interface Index {
  entries: IndexEntry[]
  byId: Map<string, IndexEntry>
  lastUpdated: string
}

const requests = new Map<string, Promise<unknown>>()

/** Her dosya bir kez indirilir. Başarısız istek saklanmaz; sayfaya yeniden girince tekrar denenir. */
function load<T>(name: string): Promise<T> {
  let request = requests.get(name) as Promise<T> | undefined
  if (!request) {
    request = fetch(`${import.meta.env.BASE_URL}data/${name}.json`).catch(() => {
      throw new Error(msg.site.offline)
    }).then((response) => {
      if (!response.ok) throw new Error(msg.site.fileFailed(`${name}.json`, response.status))
      return response.json() as Promise<T>
    })
    request.catch(() => requests.delete(name))
    requests.set(name, request)
  }
  return request
}

export function toLeague(file: LeagueFile): League {
  const table = new Map(file.standings.map((s) => [s.team_id, s]))
  return {
    id: file.id,
    players: file.players,
    fixtures: file.fixtures,
    currentRound: file.current_round,
    teams: file.teams.map((t) => ({ ...t, ...table.get(t.id)! })).sort((a, b) => a.position - b.position),
  }
}

export const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function useMeta() {
  return useFile(() => Promise.all([load<Meta>('meta'), load<IndexEntry[]>('search_index')]).then(([meta, entries]) => ({
    meta, index: { entries, byId: new Map(entries.map((e) => [e.id, e])), lastUpdated: meta.last_updated } satisfies Index,
  })))
}

export const useExplore = () => useFile(() => load<Explore>('explore'))
/** `wanted` false ise dosya indirilmez. */
export const useTournaments = (wanted = true) => useFile(wanted ? () => load<UefaTournaments>('uefa_tournaments') : null, wanted)
/** Lig ya da kupanın oynanmış maçlarında süre alanlar; `code` null ise indirilmez */
export const useMatchPlayers = (code: string | null) => useFile(code ? () => load<MatchPlayers>(`matches/${code}`) : null, code)
/** Ligin haftalık özetleri ve sezon listeleri; `code` null ise indirilmez */
export function useWeekly(code: string | null) {
  const { data, error } = useFile(code ? () => load<WeeklyFile>(`weekly/${code}`).then((file) => ({ code, file })) : null, code)
  return { data: data?.file ?? null, code: data?.code ?? null, error }
}
/** Bütün liglerin sezon listeleri; `wanted` false ise indirilmez */
export const useSeasonMovers = (wanted: boolean) => useFile(wanted ? () => load<SeasonMovers>('season_movers') : null, wanted)
export const useNationalTeams = () => useFile(() => load<NationalTeams>('national_teams'))

/** `key` değişince dosya yeniden istenir; dosya adı sabitse verilmez. */
function useFile<T>(start: (() => Promise<T>) | null, key?: unknown) {
  const [state, setState] = useState<{ data: T | null; error: string | null }>({ data: null, error: null })
  useEffect(() => {
    let live = true
    start?.().then((data) => live && setState({ data, error: null }), (e) => live && setState({ data: null, error: message(e) }))
    return () => { live = false }
  }, [key])
  return state
}

const loaded = new Map<string, League>()

/** Ligi önceden indirir; sonra useLeagues beklemeden hazır döner. */
export async function loadLeague(code: string) {
  const file = await load<LeagueFile>(`leagues/${code}`)
  if (!loaded.has(code)) loaded.set(code, toLeague(file))
}

/** Yalnızca istenen ligleri indirir. İnen ligler `leagues` içinde hemen kullanılabilir. */
export function useLeagues(codes: string[]) {
  const [, refresh] = useReducer((n: number) => n + 1, 0)
  const [error, setError] = useState<string | null>(null)
  const key = [...new Set(codes)].sort().join()
  useEffect(() => {
    let live = true
    setError(null)
    for (const code of key.split(',')) {
      if (!code || loaded.has(code)) continue
      loadLeague(code).then(() => {
        if (live) refresh()
      }).catch((e: unknown) => live && setError(message(e)))
    }
    return () => { live = false }
  }, [key])
  return { leagues: loaded as ReadonlyMap<string, League>, ready: codes.every((c) => loaded.has(c)), error }
}
