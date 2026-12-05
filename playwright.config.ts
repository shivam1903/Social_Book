import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  globalTeardown: './tests/e2e/teardown.ts',
  testDir: 'tests/e2e',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  use: { baseURL: 'http://localhost:4173', trace: 'off' },
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173',
    port: 4173,
    reuseExistingServer: true,
  },
  projects: [{ name: 'mobile', use: { ...devices['Pixel 7'] } }],
})
