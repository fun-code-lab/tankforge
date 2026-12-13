import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, test } from 'vitest';
import manifest from '../package.json';

let fixture: string;

beforeEach(() => {
  fixture = mkdtempSync(join(tmpdir(), 'tankforge-release-'));
});

afterEach(() => {
  rmSync(fixture, { recursive: true, force: true });
});

function runReleaseCheck() {
  const script = fileURLToPath(new URL('./check-release.mjs', import.meta.url));
  return spawnSync(process.execPath, [script], {
    cwd: fixture,
    encoding: 'utf8',
  });
}

function writeBuild(javascript: string): void {
  mkdirSync(join(fixture, 'dist', 'assets'), { recursive: true });
  writeFileSync(
    join(fixture, 'dist', 'index.html'),
    '<script type="module" src="./assets/index.js"></script>',
  );
  writeFileSync(join(fixture, 'dist', 'assets', 'index.js'), javascript);
}

test('exposes the release check as an npm script', () => {
  expect(manifest.scripts).toHaveProperty(
    'check:release',
    'node scripts/check-release.mjs',
  );
});

test('passes for a production build without the E2E hook', () => {
  writeBuild('export {};');
  const result = runReleaseCheck();
  expect(result.status, result.stderr).toBe(0);
});

test('fails when the E2E hook is in the bundle', () => {
  writeBuild('window.__tankforge = { ready: true };');
  const result = runReleaseCheck();
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/E2E hook.*index\.js/);
});

test('fails when the production build is missing', () => {
  const result = runReleaseCheck();
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('npm run build');
});
