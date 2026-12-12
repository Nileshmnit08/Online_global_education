import { defineConfig } from '@playwright/test';

// Needs `npm run build` first. Uses the installed Edge, so no browser download.
export default defineConfig({
  testDir: 'e2e',
  workers: 2,
  reporter: 'list',
  use: { baseURL: 'http://localhost:3001', channel: 'msedge', trace: 'retain-on-failure' },
  webServer: { command: 'npm run start', url: 'http://localhost:3001', reuseExistingServer: true, timeout: 60_000 },
});
