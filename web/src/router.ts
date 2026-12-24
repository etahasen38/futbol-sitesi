import { useMemo, useSyncExternalStore } from 'react'
import { DEFAULT_LEAGUE, LEAGUES } from './leagues'
import type { Modifications } from './sim/engine'

/**
 * Adres # işaretinden sonradır (/#/player/espn-1). Sunucuya hiç gitmediği için paylaşılan bağlantı
 * hangi barındırmada olursa olsun 404 vermez.
 */
export type Page = 'league' | 'players' | 'uefa' | 'player' | 'team' | 'compare' | 'simulator' | 'missing'

export interface Route {
  page: Page
  /** Lig kodu, oyuncu ya da takım kimliği */
  id: string
  query: URLSearchParams
}

const PAGES = ['league', 'players', 'uefa', 'player', 'team', 'compare', 'simulator']
// Önceki sürümün bağlantıları
const OLD: Record<string, Page> = { lig: 'league', oyuncular: 'players' }
const BY_LEAGUE = ['league', 'players', 'simulator']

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
  if (!PAGES.includes(name)) return { page: 'missing', id: '', query }
  if (BY_LEAGUE.includes(name) && id && !(id in LEAGUES)) return { page: 'missing', id, query }
  return { page: name as Page, id: BY_LEAGUE.includes(name) ? id || DEFAULT_LEAGUE : id, query }
}

export const link = {
  league: (id: string) => `#/league/${id}`,
  players: (id: string) => `#/players/${id}`,
  uefa: () => '#/uefa',
  player: (id: string) => `#/player/${id}`,
  team: (id: string) => `#/team/${id}`,
  compare: (a?: string, b?: string) => {
    const q = [a && `a=${a}`, b && `b=${b}`].filter(Boolean).join('&')
    return `#/compare${q && `?${q}`}`
  },
  /** Senaryo adreste durur; bağlantı paylaşılınca aynı senaryo açılır. */
  simulator: (league: string, mods?: Modifications) => {
    const q = [
      mods?.removedPlayerIds.length && `out=${mods.removedPlayerIds.join(',')}`,
      mods?.transferredPlayers.length && `in=${mods.transferredPlayers.map((t) => `${t.playerId}:${t.toTeamId}`).join(',')}`,
    ].filter(Boolean).join('&')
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

const subscribe = (notify: () => void) => {
  addEventListener('hashchange', notify)
  return () => removeEventListener('hashchange', notify)
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => location.hash)
  return useMemo(() => parseHash(hash), [hash])
}

export const go = (hash: string) => { location.hash = hash }

/** Geri tuşuna yeni bir adım eklemeden adresi değiştirir. */
export function replace(hash: string) {
  history.replaceState(null, '', hash)
  dispatchEvent(new HashChangeEvent('hashchange'))
}
