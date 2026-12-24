import { defineConfig } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const port = Number(process.env.ARCADE_TEST_PORT || 5392);
const state = join(tmpdir(), 'knowhy-games-r4-d1-' + process.pid);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './tests',
  testMatch: '*.spec.mjs',
  workers: 1,
  fullyParallel: false,
  timeout: 45_000,
  reporter: 'line',
  use: { baseURL, browserName: 'chromium' },
  webServer: [
    {
      command: `npm run build && wrangler d1 migrations apply LEADERBOARD_DB --env preview --local --persist-to "${state}" && wrangler pages dev dist --ip 127.0.0.1 --port ${port} --d1 LEADERBOARD_DB=LEADERBOARD_DB --persist-to "${state}" --show-interactive-dev-session=false`,
      url: baseURL + '/signal-drift/',
      timeout: 60_000,
      reuseExistingServer: false,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
      env: { WRANGLER_SEND_METRICS: 'false' },
    },
    {
      command: `python3 -m http.server ${port + 1} --bind 127.0.0.1 --directory dist`,
      url: `http://127.0.0.1:${port + 1}/signal-drift/`,
      reuseExistingServer: false,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
    },
  ],
});
