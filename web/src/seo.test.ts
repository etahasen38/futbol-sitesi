import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { pages, withMeta } from '../prerender'
import { siteUrl } from '../site'
import { parsePath } from './router'
import type { PageMeta } from './seo'

const file = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8')

describe('sayfa etiketleri', () => {
  let list: PageMeta[]
  beforeAll(() => { list = pages((name) => JSON.parse(file(`public/data/${name}.json`))) })

  it('sitemap.xml ile HTML dosyası yazılan sayfalar aynıdır ve hepsi açılır', () => {
    const urls = [...file('public/sitemap.xml').matchAll(/<loc>https:\/\/[^/]+([^<]*)<\/loc>/g)].map((m) => m[1]!)
    expect(urls.length).toBeGreaterThan(5000)
    expect([...list.map((p) => p.path), '/'].sort()).toEqual(urls.sort())
    expect(urls.filter((u) => parsePath(u).page === 'missing')).toEqual([])
    // Cloudflare Pages'in ücretsiz planında bir yayın en çok 20.000 dosyadır.
    expect(urls.length).toBeLessThan(19_000)
  })
  it('her sayfanın kendi başlığı ve açıklaması vardır', () => {
    expect(list.filter((p) => p.missing || !p.title.trim() || !p.description.trim() || /undefined|NaN/.test(p.title + p.description))).toEqual([])
    const of = (path: string) => list.find((p) => p.path === path)!
    expect(of('/team/galatasaray').title).toContain('Galatasaray')
    expect(list.find((p) => p.path.startsWith('/match/') && p.title.includes('simülasyonu'))!.description).toMatch(/En olası skor \d+-\d+/)
  })
  it('etiketler HTML\'e kaçışlı yazılır; adres bilinmiyorsa eksik adresli etiket konmaz', () => {
    const meta: PageMeta = { title: 'A "x" <b>$&', description: 'd', path: '/team/x' }
    const html = withMeta(file('index.html'), meta, 'https://a.dev')
    expect(html).toContain('<title>A &quot;x&quot; &lt;b&gt;$&amp; | TransferLab</title>')
    expect(html).toContain('<link rel="canonical" href="https://a.dev/team/x" />')
    expect(html.match(/<title>/g)).toHaveLength(1)
    expect(withMeta(file('index.html'), meta, '')).not.toMatch(/canonical|og:url|og:image/)
  })
  it('site adresi Cloudflare\'in yayın adresinden bulunur, site.json önceliklidir', () => {
    expect(siteUrl('', 'https://1a2b3c4d.proje.pages.dev')).toBe('https://proje.pages.dev')
    expect(siteUrl('', 'https://proje.pages.dev')).toBe('https://proje.pages.dev')
    expect(siteUrl('https://ornek.com/', 'https://x.proje.pages.dev')).toBe('https://ornek.com')
    expect(siteUrl('', undefined)).toBe('')
  })
})
