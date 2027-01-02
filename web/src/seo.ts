import type { Index } from './data'
import { euroMillions, percentShort, power, shortDate } from './format'
import { msg } from './i18n'
import { competitionName, leagueName } from './leagues'
import type { Match } from './matchPredictor'
import { link, type Route } from './router'
import type { Forecast } from './sim/match'
import type { CupId, CupTeam, IndexEntry, NationalTeam } from './types'

/**
 * Sayfaların başlığı, açıklaması ve adresi. Tarayıcıda sayfa değişince `applyMeta` yazar; paylaşılan bağlantının
 * önizlemesini hazırlayan botlar JavaScript çalıştırmadığı için derlemede `prerender.ts` de aynı metinleri HTML'e koyar.
 */
export interface PageMeta {
  title: string
  description: string
  /** Sorgusuz adres; görünüm ve senaryolar aynı sayfa sayılır */
  path: string
  /** Bulunamayan sayfa arama sonuçlarına girmez */
  missing?: boolean
}

/** Sitenin adresi (site.json ya da Cloudflare); bilinmiyorsa tarayıcıdaki adres */
declare const __SITE_URL__: string
const siteUrl = () => __SITE_URL__ || location.origin

export const fullTitle = (title: string) => `${title} | TransferLab`

export function entryMeta(e: IndexEntry, index: Index): PageMeta {
  if (e.type === 'team') {
    return { title: msg.seo.team(e.name), path: link.team(e.id),
      description: msg.seo.teamText(e.name, leagueName(e.league), power(e.elo), euroMillions(e.market_value_eur)) }
  }
  return { title: msg.seo.player(e.name), path: link.player(e.id),
    description: msg.seo.playerText(e.name, e.position ? msg.positions[e.position] : '', index.byId.get(e.team ?? '')?.name ?? '', euroMillions(e.market_value_eur), power(e.elo)) }
}

export const cupTeamMeta = (t: CupTeam, cup: CupId): PageMeta => ({
  title: msg.seo.outside(t.name), path: link.team(t.id), description: msg.seo.outsideText(t.name, msg.cups[cup], power(t.elo)) })

export const nationalMeta = (t: NationalTeam, name: string): PageMeta => ({
  title: msg.seo.national(name), path: link.nationalTeam(t.id), description: msg.seo.nationalText(name, t.rank, power(t.elo)) })

export function matchMeta({ fixture: f, home, away, competition }: Match, forecast: Forecast | null): PageMeta {
  const base = { path: link.match(f.id) }
  const date = shortDate(f.date, true)
  const name = competitionName(competition)
  if (f.status === 'FINISHED') {
    return { ...base, title: msg.seo.result(home.name, away.name, `${f.home_goals}-${f.away_goals}`), description: msg.seo.resultText(name, date) }
  }
  const best = forecast?.scores[0]
  return { ...base, title: msg.seo.match(home.name, away.name), description: forecast && best
    ? msg.seo.matchText(name, date, percentShort(forecast.home), percentShort(forecast.draw), percentShort(forecast.away), `${best.home}-${best.away}`)
    : msg.site.description }
}

/** Kendi kaydı olmayan sayfalar. Oyuncu, takım ve maç sayfası bulunamadıysa da buradan geçer. */
export function routeMeta({ page, id }: Route): PageMeta {
  const meta = (title: string, path: string): PageMeta => ({ title, path, description: msg.site.description })
  switch (page) {
    case 'league': return meta(msg.league.title(leagueName(id)), link.league(id))
    case 'players': return meta(id ? msg.explore.leaguePlayers(leagueName(id)) : msg.explore.players, link.list('players', id))
    case 'teams': return meta(id ? msg.explore.leagueTeams(leagueName(id)) : msg.explore.teams, link.list('teams', id))
    case 'uefa': return meta(msg.cups[id as CupId], link.uefa(id as CupId))
    case 'national-teams': return meta(msg.national.title, link.nationalTeams())
    case 'compare': return meta(msg.compare.title, link.compare())
    case 'simulator': return meta(`${leagueName(id)}, ${msg.league.whatIf}`, link.simulator(id))
    case 'match-simulator': return { ...meta(msg.nav.matchSimulator, link.matchSimulator()), description: msg.match.simulatorIntro }
    case 'builder': return { ...meta(msg.builder.title, link.builder()), description: msg.builder.intro }
    default: return { ...meta(msg.site.notFound, '/'), missing: true }
  }
}

export interface Tag {
  /** Etiketi belgede bulan seçici */
  find: string
  tag: 'meta' | 'link'
  key: [string, string]
  value: string
}

/** Sayfaya göre değişen etiketler; index.html'deki örneklerinin yerine geçer. */
export function metaTags(meta: PageMeta, origin: string): Tag[] {
  const url = origin + meta.path
  const named = (attribute: 'name' | 'property', key: string, value: string): Tag => ({ find: `meta[${attribute}="${key}"]`, tag: 'meta', key: [attribute, key], value })
  return [
    named('name', 'description', meta.description),
    named('property', 'og:title', meta.title),
    named('property', 'og:description', meta.description),
    named('property', 'og:url', url),
    named('property', 'og:image', `${origin}/og.png`),
    named('property', 'og:locale', msg.seo.locale),
    named('name', 'robots', meta.missing ? 'noindex' : 'index,follow'),
    { find: 'link[rel="canonical"]', tag: 'link', key: ['rel', 'canonical'], value: url },
  ]
}

/** Açık sayfanın başlığını ve etiketlerini yazar. */
export function applyMeta(meta: PageMeta) {
  document.title = fullTitle(meta.title)
  for (const { find, tag, key, value } of metaTags(meta, siteUrl())) {
    let element = document.head.querySelector(find)
    if (!element) {
      element = document.createElement(tag)
      element.setAttribute(...key)
      document.head.append(element)
    }
    element.setAttribute(tag === 'link' ? 'href' : 'content', value)
  }
}
