import { defineConfig } from '@playwright/test'
const baseURL = 'http://127.0.0.1:18436'
export default defineConfig({
  testDir: 'tests',
  workers: 1,
  use: { baseURL, channel: process.env.NEST_BROWSER || 'chrome' },
  webServer: {
    command: 'python tests/serve.py',
    url: baseURL + '/api/state',
    reuseExistingServer: false,
  },
})
