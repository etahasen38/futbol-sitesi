import site from './site.json' with { type: 'json' }

/**
 * Sitenin adresi: site.json'daki, boşsa Cloudflare Pages'in verdiği "https://<yayın>.<proje>.pages.dev" adresinin
 * projeye ait kısmı. İkisi de yoksa boştur.
 */
export function siteUrl(configured = site.url, pagesUrl = process.env.CF_PAGES_URL): string {
  if (configured) return configured.replace(/\/+$/, '')
  const project = /^https:\/\/(?:[^./]+\.)?([^./]+\.pages\.dev)/.exec(pagesUrl ?? '')?.[1]
  return project ? `https://${project}` : ''
}
