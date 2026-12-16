import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { TEXTURE_KEYS } from './texture-keys';

const directory = join(process.cwd(), 'public', 'assets');

interface AtlasFile {
  frames: Record<
    string,
    { frame: { x: number; y: number; w: number; h: number } }
  >;
  meta: { size: { w: number; h: number } };
}

const atlas = JSON.parse(
  readFileSync(join(directory, 'atlas.json'), 'utf8'),
) as AtlasFile;

test('the atlas has every key it declares', () => {
  const png = readFileSync(join(directory, 'atlas.png'));
  expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
  expect(png.readUInt32BE(16)).toBe(atlas.meta.size.w);
  expect(png.readUInt32BE(20)).toBe(atlas.meta.size.h);
  expect(png.byteLength).toBeLessThanOrEqual(300 * 1024);

  const names = Object.keys(atlas.frames);
  expect(names.length).toBeGreaterThan(0);
  for (const name of names) {
    expect(TEXTURE_KEYS as readonly string[], name).toContain(name);
    const { x, y, w, h } = atlas.frames[name].frame;
    expect(x + w).toBeLessThanOrEqual(atlas.meta.size.w);
    expect(y + h).toBeLessThanOrEqual(atlas.meta.size.h);
  }
  for (const key of [
    'tank.player1',
    'tank.player2',
    'tank.raider',
    'tank.hunter',
    'tank.sniper',
  ])
    expect(names, key).toContain(key);
});

test('every asset has a recorded licence', () => {
  const recorded = readFileSync(join(directory, 'LICENSES.md'), 'utf8');
  const files = readdirSync(directory).filter((f) => f !== 'LICENSES.md');
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) expect(recorded, file).toContain(file);
  expect(recorded).toContain('CC0');
});
