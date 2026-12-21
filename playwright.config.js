import { defineConfig } from '@playwright/test';
const baseURL = 'http://127.0.0.1:8788';
export default defineConfig({
  testDir: './e2e',
  timeout: 45000,
  workers: 1,
  use: { baseURL, browserName: 'chromium', trace: 'retain-on-failure' },
  webServer: {
    command: 'npm run dev',
    url: baseURL + '/api/health',
    timeout: 180000,
    reuseExistingServer: false
  }
});
