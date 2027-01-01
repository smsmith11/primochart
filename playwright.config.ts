import { existsSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { defineConfig, webkit } from '@playwright/test'

const macChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const executablePath = process.env.PLAYWRIGHT_CHROME_EXECUTABLE ||
  (existsSync(macChrome) ? macChrome : undefined)
const url = 'http://127.0.0.1:5186'

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // Print the affected steps and errors before a failing run can hit the
  // job timeout. A successful run still exercises every browser and test.
  reporter: process.env.CI ? 'list' : undefined,
  maxFailures: process.env.CI ? 3 : 0,
  // Leave room for the emulators on the hosted runner. Local previews
  // continue to use Playwright's own default worker count.
  workers: process.env.GITHUB_ACTIONS ? Math.min(3,availableParallelism()) : undefined,
  use: { baseURL: url, serviceWorkers: 'block' },
  projects: [
    { name: 'Chromium', use: { browserName: 'chromium', launchOptions: { executablePath } } },
    // A missing browser installation must fail CI instead of dropping half the suite.
    ...(process.env.CI || existsSync(webkit.executablePath())
      ? [{ name: 'WebKit', use: { browserName: 'webkit' as const } }]
      : [])
  ],
  webServer: {
    command: 'pnpm run dev --host 127.0.0.1 --port 5186 --strictPort',
    url,
    env: { VITE_USE_EMULATORS: 'true' },
    reuseExistingServer: !process.env.CI,
  }
})
