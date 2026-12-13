import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4173/tankforge/';

export default defineConfig({
  testDir: './e2e',
  retries: 0,
  // Software WebGL (SwiftShader) is CPU-bound. Two pages rendering at once
  // starve each other and make frame-dependent steps time out (DECISIONS #30).
  workers: 1,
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
