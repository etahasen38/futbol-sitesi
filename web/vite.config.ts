import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // Göreli yol: site bir alt dizinde (ör. GitHub Pages) yayınlansa da veriler bulunur.
  base: './',
  plugins: [react(), tailwindcss()],
})
