import { useMemo, useSyncExternalStore } from 'react'
import { DEFAULT_LEAGUE, LEAGUES } from './leagues'
import { matchCompetition } from './matchPredictor'
import type { Modifications } from './sim/engine'
import { CUP_IDS, type CupId } from './types'

/**
 * Her sayfanın kendi adresi vardır (/player/espn-1). Doğrudan açılan adreste barındırma index.html'i verir
 * (public/_redirects). Sayfalar arası geçiş History API ile yapılır, sayfa yeniden yüklenmez.
 */
const PAGES = ['league', 'players', 'teams', 'uefa', 'national-teams', 'national-team', 'player', 'team', 'match', 'compare', 'simulator', 'match-simulator', 'builder'] as const
/** Lig sayfasının görünümleri; ilki adreste yazılmaz */
export const LEAGUE_VIEWS = ['table', 'week', 'players', 'season'] as const
export type LeagueView = (typeof LEAGUE_VIEWS)[number]
/** Sezon başından simülasyonun sekmeleri: bugüne kadar oynanan maçlar, bütün sezon */
export const REPLAY_VIEWS = ['today', 'season'] as const
export type ReplayView = (typeof REPLAY_VIEWS)[number]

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

/** `path`: adresin alan adından sonrası, sorgu dahil: "/team/galatasaray?view=fixtures" */
export function parsePath(url: string): Route {
  const [path = '', search] = url.replace(/^\//, '').split('?')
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
  mods?.fill && `fill=${mods.fill}`,
].filter(Boolean).join('&')

export const link = {
  league: (id: string, view: LeagueView = 'table', week?: number) => {
    const q = [view !== 'table' && `view=${view}`, week && `week=${week}`].filter(Boolean).join('&')
    return `/league/${id}${q && `?${q}`}`
  },
  list: (page: 'players' | 'teams', league = '', filters?: Record<string, string>) => {
    const q = new URLSearchParams(Object.entries(filters ?? {}).filter(([, v]) => v)).toString()
    return `/${page}${league && `/${league}`}${q && `?${q}`}`
  },
  uefa: (cup: CupId = 'UCL', view?: 'whatif', mods?: Modifications, team?: string) => {
    const q = [view && `view=${view}`, team && `team=${team}`, scenario(mods)].filter(Boolean).join('&')
    return `/uefa/${cup}${q && `?${q}`}`
  },
  nationalTeams: (confederation = '') => `/national-teams${confederation && `?conf=${confederation}`}`,
  nationalTeam: (id: string) => `/national-team/${id}`,
  player: (id: string) => `/player/${id}`,
  team: (id: string, view?: 'fixtures') => `/team/${id}${view ? `?view=${view}` : ''}`,
  match: (id: string, mods?: Modifications) => {
    const q = scenario(mods)
    return `/match/${id}${q && `?${q}`}`
  },
  /** İstenen iki takımın maçı; `mods` oynamayan oyuncuları taşır. */
  matchSimulator: (home?: string, away?: string, mods?: Modifications) => {
    const q = [home && `home=${home}`, away && `away=${away}`, scenario(mods)].filter(Boolean).join('&')
    return `/match-simulator${q && `?${q}`}`
  },
  /** Kurulan kadro ve simülasyon ayarları; boş değerler adrese yazılmaz. */
  builder: (state: Record<string, string> = {}) => {
    const q = Object.entries(state).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v).replaceAll('%2C', ',')}`).join('&')
    return `/builder${q && `?${q}`}`
  },
  compare: (a?: string, b?: string) => {
    const q = [a && `a=${a}`, b && `b=${b}`].filter(Boolean).join('&')
    return `/compare${q && `?${q}`}`
  },
  /** Senaryo adreste durur; bağlantı paylaşılınca aynı senaryo açılır. */
  simulator: (league: string, mods?: Modifications, team?: string, replay?: ReplayView | null) => {
    const q = [team && `team=${team}`, replay && `replay=${replay}`, scenario(mods)].filter(Boolean).join('&')
    return `/simulator/${league}${q && `?${q}`}`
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
    ...(query.get('fill') === 'average' && { fill: 'average' as const }),
  }
}

/** null: simülatör kalan maçları oynatır */
export const readReplay = (query: URLSearchParams): ReplayView | null => REPLAY_VIEWS.find((v) => v === query.get('replay')) ?? null

/** Lig sayfasının görünümü ve seçili haftası; geçersiz ya da eksik hafta `current` olur. */
export function readLeagueView(query: URLSearchParams, current: number, last: number): { view: LeagueView; week: number } {
  const week = Number(query.get('week'))
  return {
    view: LEAGUE_VIEWS.find((v) => v === query.get('view')) ?? 'table',
    week: Number.isInteger(week) && week >= 1 ? Math.min(week, last) : current,
  }
}

const listeners = new Set<() => void>()
const notify = () => listeners.forEach((listener) => listener())
const current = () => location.pathname + location.search

/** Eski sürümün paylaşılmış bağlantıları: "#/team/x" → "/team/x". Öyle bir bağlantı değilse null. */
export const fromHash = (hash: string) => (/^#\/?[a-z]/.test(hash) ? `/${hash.replace(/^#\/?/, '')}` : null)

function upgradeHash() {
  const path = fromHash(location.hash)
  if (path) history.replaceState(null, '', path)
}

/** Sayfadaki sıradan bağlantılar tam yükleme yapmadan açılır. Yeni sekme, indirme ve dış bağlantılar tarayıcıya kalır. */
function onLinkClick(e: MouseEvent) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  const a = (e.target as Element).closest?.('a')
  if (!a || a.target || a.hasAttribute('download') || a.origin !== location.origin) return
  e.preventDefault()
  go(a.pathname + a.search)
}

/** Sayfa çizilmeden önce bir kez çağrılır. */
export function startRouter() {
  upgradeHash()
  addEventListener('popstate', () => {
    upgradeHash()
    notify()
  })
  document.addEventListener('click', onLinkClick)
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useRoute(): Route {
  const path = useSyncExternalStore(subscribe, current)
  return useMemo(() => parsePath(path), [path])
}

export function go(path: string) {
  if (path === current()) return
  history.pushState(null, '', path)
  notify()
}

/** Geri tuşuna yeni bir adım eklemeden adresi değiştirir. */
export function replace(path: string) {
  history.replaceState(null, '', path)
  notify()
}
