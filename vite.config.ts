import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// Adres na GitHub Pages: https://<konto>.github.io/<repozytorium>/
const base = process.env.BASE_PATH ?? '/co-na-obiad/'

export default defineConfig({
  base,
  define: { __BUILD__: JSON.stringify((process.env.GITHUB_SHA ?? 'lokalna').slice(0, 7)) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Co na obiad',
        short_name: 'Co na obiad',
        description: 'Planowanie obiadów i wspólna lista zakupów',
        lang: 'pl',
        start_url: base,
        scope: base,
        display: 'standalone',
        background_color: '#f2f5ee',
        theme_color: '#7d1846',
        icons: [
          { src: 'icon-64.png', sizes: '64x64', type: 'image/png' },
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: { include: ['tests/unit/**/*.test.ts'] },
})
