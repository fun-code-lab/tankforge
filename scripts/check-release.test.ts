import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  checkBundle,
  checkLicenses,
  checkAssetLicenses,
} from './check-release.mjs';

const roots: string[] = [];
function temp(): string {
  const root = mkdtempSync(join(tmpdir(), 'tankforge-release-'));
  roots.push(root);
  return root;
}
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

describe('release checks', () => {
  it('fails when the bundle is over budget', () => {
    const root = temp();
    writeFileSync(join(root, 'index-abc.js'), randomBytes(620 * 1024));
    expect(() => {
      checkBundle(root);
    }).toThrow(/600 KB gzip/);
  });

  it('fails when the E2E hook is in the bundle', () => {
    const root = temp();
    writeFileSync(join(root, 'index-abc.js'), 'window.__tankforge = true');
    expect(() => {
      checkBundle(root);
    }).toThrow(/E2E hook/);
  });

  it('fails on a licence that is not allowed', () => {
    const root = temp();
    const lock = join(root, 'package-lock.json');
    writeFileSync(
      lock,
      JSON.stringify({
        packages: {
          '': { dependencies: { bad: '1.0.0' } },
          'node_modules/bad': { license: 'GPL-3.0' },
        },
      }),
    );
    expect(() => {
      checkLicenses(lock);
    }).toThrow(/disallowed licence/);
  });

  it('fails on an asset without a recorded licence', () => {
    const root = temp();
    const assets = join(root, 'assets');
    mkdirSync(assets);
    writeFileSync(join(assets, 'tank.png'), 'asset');
    const licenses = join(root, 'LICENSES.md');
    writeFileSync(licenses, 'No entries');
    expect(() => {
      checkAssetLicenses(assets, licenses);
    }).toThrow(/tank.png/);
  });
});
