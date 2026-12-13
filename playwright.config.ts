import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4173/tankforge/';

export default defineConfig({
  testDir: './e2e',
  retries: 0,
  use: { baseURL, viewport: { width: 1280, height: 720 } },
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium',
        launchOptions: { args: ['--use-angle=swiftshader'] },
      },
    },
    {
      name: 'firefox',
      use: {
        browserName: 'firefox',
        launchOptions: { firefoxUserPrefs: { 'webgl.force-enabled': true } },
      },
    },
  ],
  webServer: {
    command: 'node e2e/support/server.ts',
    url: baseURL,
  },
});
