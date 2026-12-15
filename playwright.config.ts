/**
 * Oberflächentest: spielt ganze Partien im unsichtbaren Chrome (npm run test:ui).
 * Lokal: eigener Vite-Server (wie tools/shot.mjs, läuft neben `npm run dev`).
 * Online: frischer Build + `wrangler dev` mit leerem Speicher (tests/ui/online-server.mjs).
 * Browser: das installierte Chrome (Kanal „chrome“), sonst Edge – Playwright lädt keinen eigenen.
 * Dateien heißen *.pw.ts, damit vitest sie nicht aufsammelt.
 */
import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

const VITE_PORT = 5241;
const ONLINE_PORT = 8813;
// `--project=lokal` braucht keinen Online-Server (spart Build und wrangler)
const argv = process.argv.join(' ');
const onlyLocal = /--project[= ]lokal\b/.test(argv) && !/--project[= ]online\b/.test(argv);
const channel = existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') || process.platform !== 'win32' ? 'chrome' : 'msedge';

export default defineConfig({
  testDir: 'tests/ui',
  testMatch: '**/*.pw.ts',
  timeout: 240_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  outputDir: 'node_modules/.cache/playwright-ergebnisse',
  use: {
    channel,
    headless: true,
    viewport: { width: 1280, height: 800 },
    locale: 'de-DE',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'lokal', testMatch: 'lokal.pw.ts', use: { baseURL: `http://127.0.0.1:${VITE_PORT}` } },
    { name: 'online', testMatch: 'online.pw.ts', use: { baseURL: `http://127.0.0.1:${ONLINE_PORT}` } },
  ],
  webServer: [
    {
      command: `node node_modules/vite/bin/vite.js --port ${VITE_PORT} --strictPort --host 127.0.0.1 --bypass-lock`,
      url: `http://127.0.0.1:${VITE_PORT}/`,
      timeout: 60_000,
      reuseExistingServer: false,
    },
    ...(onlyLocal
      ? []
      : [
          {
            command: `node tests/ui/online-server.mjs ${ONLINE_PORT}`,
            url: `http://127.0.0.1:${ONLINE_PORT}/`,
            timeout: 240_000,
            reuseExistingServer: false,
          },
        ]),
  ],
});
