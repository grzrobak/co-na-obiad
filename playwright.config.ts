import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  use: {
    baseURL: 'http://localhost:4173/co-na-obiad/',
    channel: 'chrome',
    viewport: { width: 390, height: 844 },
    locale: 'pl-PL',
  },
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173/co-na-obiad/',
    env: { VITE_GOOGLE_CLIENT_ID: '123456-test.apps.googleusercontent.com' },
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
