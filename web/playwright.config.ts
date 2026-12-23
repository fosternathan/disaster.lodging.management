import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run against an already-running stack (web + API + SQL Server):
 *   - locally:  `npm run dev` (5173) + the API (https://localhost:7133) — the defaults below
 *   - in CI:    docker compose test stack — see .github/workflows/deploy.yml (e2e job)
 * Override with E2E_BASE_URL (web) and E2E_API_URL (API, including the /api suffix).
 */
export default defineConfig({
  testDir: './e2e',
  // Hides the hotels, contracts and lodging requests the run created (see e2e/global-teardown.ts). Runs after every run, even a failed one.
  globalTeardown: './e2e/global-teardown.ts',
  // Tests share one database and edit shared settings, so run them one at a time.
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [['list'], ['junit', { outputFile: '../results/e2e/e2e.junit.xml' }], ['html', { open: 'never', outputFolder: 'playwright-report' }]]
    : [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    ignoreHTTPSErrors: true, // local API uses the dotnet dev certificate
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
