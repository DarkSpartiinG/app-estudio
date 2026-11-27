import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// base relativa: la app funciona igual en la laptop y publicada en GitHub Pages.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    // Hace la app instalable y guarda sus archivos para abrirla sin internet.
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.ico', 'icono.svg', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'Estudio',
        short_name: 'Estudio',
        description: 'Tu plan de estudio diario, repaso espaciado y tutor.',
        lang: 'es',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0f1115',
        theme_color: '#0f1115',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // mjs: el lector de PDF (pdf.js) trabaja en un archivo aparte con esa extensión.
        globPatterns: ['**/*.{js,mjs,css,html,ico,png,svg}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
})
