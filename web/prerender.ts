import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { siteUrl } from './site'
import { countryName } from './src/countries'
import { toLeague, type Index } from './src/data'
import { LEAGUES } from './src/leagues'
import { allMatches, predict } from './src/matchPredictor'
import { link, parsePath } from './src/router'
import { cupTeamMeta, entryMeta, fullTitle, matchMeta, metaTags, nationalMeta, routeMeta, type PageMeta } from './src/seo'
import { CUP_IDS, type IndexEntry, type LeagueFile, type Meta, type NationalTeams, type UefaTournaments } from './src/types'

/** Pipeline'ın sitemap.xml ve robots.txt'te site.json boşken yazdığı adres; pipeline/sitemap.py ile aynı */
const PLACEHOLDER = 'https://site-adresi.invalid'

/** Kendi HTML dosyası olacak bütün sayfalar */
export function pages(read: <T>(name: string) => T): PageMeta[] {
  const entries = read<IndexEntry[]>('search_index')
  const index: Index = { entries, byId: new Map(entries.map((e) => [e.id, e])), lastUpdated: read<Meta>('meta').last_updated }
  const cups = read<UefaTournaments>('uefa_tournaments')
  const codes = Object.keys(LEAGUES)
  const fixed = [
    ...codes.flatMap((c) => [link.league(c), link.simulator(c), link.list('players', c), link.list('teams', c)]),
    ...CUP_IDS.map((c) => link.uefa(c)), link.list('players'), link.list('teams'), link.nationalTeams(), link.compare(), link.matchSimulator(), link.builder(),
  ]
  const matches = [...codes.map((c) => toLeague(read<LeagueFile>(`leagues/${c}`))), cups].flatMap(allMatches)
  return [
    ...fixed.map((path) => routeMeta(parsePath(path))),
    ...entries.map((e) => entryMeta(e, index)),
    ...new Map(cups.tournaments.flatMap((t) => t.teams.filter((x) => !x.league).map((x) => [x.id, cupTeamMeta(x, t.id)] as const))).values(),
    ...read<NationalTeams>('national_teams').teams.map((t) => nationalMeta(t, countryName(t.name))),
    ...matches.map((m) => matchMeta(m, predict(m))),
  ]
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** index.html'in <!--seo--> bölümünü sayfanın etiketleriyle değiştirir. Site adresi bilinmiyorsa tam adres isteyenler yazılmaz. */
export function withMeta(html: string, meta: PageMeta, origin: string): string {
  const tags = metaTags(meta, origin).filter((t) => origin || !/canonical|og:url|og:image/.test(t.find))
    .map(({ tag, key: [name, value], value: content }) => `<${tag} ${name}="${value}" ${tag === 'link' ? 'href' : 'content'}="${escape(content)}" />`)
  return html.replace(/<!--seo-->[\s\S]*?<!--\/seo-->/, () => [`<title>${escape(fullTitle(meta.title))}</title>`, ...tags].join('\n    '))
}

/**
 * Derlemeden sonra her sayfa için aynı uygulamayı açan, başlığı ve paylaşım etiketleri o sayfaya ait bir HTML yazar.
 * WhatsApp, X ve benzerlerinin önizleme botları JavaScript çalıştırmaz; etiketler yalnızca tarayıcıda değişseydi
 * her bağlantı aynı önizlemeyi gösterirdi.
 */
export function prerender(root: string, out: string) {
  const origin = siteUrl()
  const html = readFileSync(join(out, 'index.html'), 'utf8')
  const list = pages((name) => JSON.parse(readFileSync(join(root, 'public/data', `${name}.json`), 'utf8')))
  for (const meta of list) {
    const file = join(out, `${meta.path}.html`)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, withMeta(html, meta, origin))
  }
  const home = /<title>(?:[^|]*\| )?(.*?)<\/title>/.exec(html)?.[1] ?? ''
  const description = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? ''
  writeFileSync(join(out, 'index.html'), withMeta(html, { title: home, description, path: '/' }, origin))
  for (const name of ['sitemap.xml', 'robots.txt']) {
    const file = join(out, name)
    const text = readFileSync(file, 'utf8')
    if (origin) writeFileSync(file, text.replaceAll(PLACEHOLDER, origin))
    else if (text.includes(PLACEHOLDER)) rmSync(file)
  }
  console.log(`${list.length + 1} sayfanın HTML'i yazıldı, site adresi: ${origin || "bilinmiyor; sitemap.xml ve robots.txt yayınlanmadı, web/site.json'a yaz"}`)
}
