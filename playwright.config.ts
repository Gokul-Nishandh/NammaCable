import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  use: { baseURL: 'http://localhost:4179', channel: process.env.PLAYWRIGHT_CHANNEL || undefined },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'], defaultBrowserType: 'chromium' } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: { command: 'npm run dev -- --host localhost --port 4179 --strictPort', url: 'http://localhost:4179', reuseExistingServer: false },
})
