import { defineConfig } from '@playwright/test';

const port = process.env.PLAYWRIGHT_PORT ?? '3001';
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${port}`;

// Needs `npm run build` first. Uses the installed Edge, so no browser download.
export default defineConfig({
  testDir: 'e2e',
  workers: 2,
  reporter: 'list',
  use: { baseURL, channel: 'msedge', trace: 'retain-on-failure' },
  webServer: {
    command: `npx next start --port ${port}`,
    url: baseURL,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
