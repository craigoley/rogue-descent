import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

// Plays whole runs of the built game and writes play-report/. Run it with `npm run play`. Not part of
// `npm run test:e2e`: a run takes as long as a person's.
export default defineConfig({
  ...base,
  testDir: './e2e/play',
  testMatch: /\.play\.ts$/,
  testIgnore: [],
  retries: 0,
  workers: 1,
  timeout: 420_000,
  globalSetup: './e2e/play/setup.ts',
  globalTeardown: './e2e/play/teardown.ts',
  use: { ...base.use, trace: 'off' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
