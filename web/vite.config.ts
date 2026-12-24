import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // Site alan adının kökünde yayınlanır (Cloudflare). Alt klasörde yayınlanırsa dosyalar bulunamaz.
  base: '/',
  plugins: [react(), tailwindcss()],
})
