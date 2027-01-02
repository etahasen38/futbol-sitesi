import { join } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, runnerImport, type Plugin } from 'vite'
import { siteUrl } from './site.ts'

/** Derleme bitince her sayfanın başlığını ve paylaşım etiketlerini taşıyan HTML'ini yazar (prerender.ts). */
function pageFiles(): Plugin {
  let root = ''
  let out = ''
  return {
    name: 'sayfa-dosyalari',
    apply: 'build',
    configResolved(config) {
      root = config.root
      out = join(config.root, config.build.outDir)
    },
    async closeBundle() {
      const { module } = await runnerImport<typeof import('./prerender')>(join(root, 'prerender.ts'), { configFile: false })
      module.prerender(root, out)
    },
  }
}

export default defineConfig({
  // Site alan adının kökünde yayınlanır (Cloudflare). Alt klasörde yayınlanırsa dosyalar bulunamaz.
  base: '/',
  define: { __SITE_URL__: JSON.stringify(siteUrl()) },
  plugins: [react(), tailwindcss(), pageFiles()],
})
