import { useMemo, useSyncExternalStore } from 'react'
import { DEFAULT_LEAGUE, LEAGUES } from './leagues'
import { matchCompetition } from './matchPredictor'
import type { Modifications } from './sim/engine'
import { CUP_IDS, type CupId } from './types'

/**
 * Adres # işaretinden sonradır (/#/player/espn-1). Sunucuya hiç gitmediği için paylaşılan bağlantı
 * hangi barındırmada olursa olsun 404 vermez.
 */
const PAGES = ['league', 'players', 'teams', 'uefa', 'national-teams', 'national-team', 'player', 'team', 'match', 'compare', 'simulator'] as const
/** Lig sayfasının görünümleri; ilki adreste yazılmaz */
export const LEAGUE_VIEWS = ['table', 'week', 'players', 'season'] as const
export type LeagueView = (typeof LEAGUE_VIEWS)[number]

export type Page = (typeof PAGES)[number] | 'missing'

export interface Route {
  page: Page
  /** Lig ya da kupa kodu, oyuncu ya da takım kimliği */
  id: string
  query: URLSearchParams
}

// Önceki sürümün bağlantıları
const OLD: Record<string, Page> = { lig: 'league', oyuncular: 'players' }
const BY_LEAGUE = ['league', 'simulator']
/** Lig yazılmamışsa bütün ligler */
const LISTS = ['players', 'teams']

const decode = (s: string) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return ''
  }
}

export function parseHash(hash: string): Route {
  const [path = '', search] = hash.replace(/^#\/?/, '').split('?')
  const [first = '', second = ''] = path.split('/')
  const name = OLD[first] ?? (first || 'league')
  const query = new URLSearchParams(search)
  const id = decode(second)
  const page = PAGES.find((p) => p === name)
  if (!page) return { page: 'missing', id: '', query }
  if ((BY_LEAGUE.includes(name) || LISTS.includes(name)) && id && !(id in LEAGUES)) return { page: 'missing', id, query }
  if (page === 'uefa' && id && !CUP_IDS.some((c) => c === id)) return { page: 'missing', id, query }
  if (page === 'match' && !matchCompetition(id)) return { page: 'missing', id, query }
  return { page, id: id || (BY_LEAGUE.includes(name) ? DEFAULT_LEAGUE : page === 'uefa' ? CUP_IDS[0] : ''), query }
}

const scenario = (mods?: Modifications) => [
  mods?.removedPlayerIds.length && `out=${mods.removedPlayerIds.join(',')}`,
  mods?.transferredPlayers.length && `in=${mods.transferredPlayers.map((t) => `${t.playerId}:${t.toTeamId}`).join(',')}`,
].filter(Boolean).join('&')

export const link = {
  league: (id: string, view: LeagueView = 'table', week?: number) => {
    const q = [view !== 'table' && `view=${view}`, week && `week=${week}`].filter(Boolean).join('&')
    return `#/league/${id}${q && `?${q}`}`
  },
  list: (page: 'players' | 'teams', league = '', filters?: Record<string, string>) => {
    const q = new URLSearchParams(Object.entries(filters ?? {}).filter(([, v]) => v)).toString()
    return `#/${page}${league && `/${league}`}${q && `?${q}`}`
  },
  uefa: (cup: CupId = 'UCL', view?: 'whatif', mods?: Modifications, team?: string) => {
    const q = [view && `view=${view}`, team && `team=${team}`, scenario(mods)].filter(Boolean).join('&')
    return `#/uefa/${cup}${q && `?${q}`}`
  },
  nationalTeams: (confederation = '') => `#/national-teams${confederation && `?conf=${confederation}`}`,
  nationalTeam: (id: string) => `#/national-team/${id}`,
  player: (id: string) => `#/player/${id}`,
  team: (id: string, view?: 'fixtures') => `#/team/${id}${view ? `?view=${view}` : ''}`,
  match: (id: string, mods?: Modifications) => {
    const q = scenario(mods)
    return `#/match/${id}${q && `?${q}`}`
  },
  compare: (a?: string, b?: string) => {
    const q = [a && `a=${a}`, b && `b=${b}`].filter(Boolean).join('&')
    return `#/compare${q && `?${q}`}`
  },
  /** Senaryo adreste durur; bağlantı paylaşılınca aynı senaryo açılır. */
  simulator: (league: string, mods?: Modifications, team?: string) => {
    const q = [team && `team=${team}`, scenario(mods)].filter(Boolean).join('&')
    return `#/simulator/${league}${q && `?${q}`}`
  },
}

export function readScenario(query: URLSearchParams): Modifications {
  const list = (key: string) => (query.get(key) ?? '').split(',').filter(Boolean)
  const removedPlayerIds = [...new Set(list('out'))]
  const moves = new Map(list('in').map((x) => x.split(':') as [string, string | undefined]))
  return {
    removedPlayerIds,
    transferredPlayers: [...moves].flatMap(([playerId, toTeamId]) =>
      toTeamId && !removedPlayerIds.includes(playerId) ? [{ playerId, toTeamId }] : []),
  }
}

/** Lig sayfasının görünümü ve seçili haftası; geçersiz ya da eksik hafta `current` olur. */
export function readLeagueView(query: URLSearchParams, current: number, last: number): { view: LeagueView; week: number } {
  const week = Number(query.get('week'))
  return {
    view: LEAGUE_VIEWS.find((v) => v === query.get('view')) ?? 'table',
    week: Number.isInteger(week) && week >= 1 ? Math.min(week, last) : current,
  }
}

const subscribe = (notify: () => void) => {
  addEventListener('hashchange', notify)
  return () => removeEventListener('hashchange', notify)
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => location.hash)
  return useMemo(() => parseHash(hash), [hash])
}

export const setTitle = (page: string) => { document.title = `${page} | TransferLab` }

export const go = (hash: string) => { location.hash = hash }

/** Geri tuşuna yeni bir adım eklemeden adresi değiştirir. */
export function replace(hash: string) {
  history.replaceState(null, '', hash)
  dispatchEvent(new HashChangeEvent('hashchange'))
}
