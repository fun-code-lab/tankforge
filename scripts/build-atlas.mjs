// Builds public/assets/atlas.png and atlas.json from Kenney's "Top-down Tanks
// Redux" (CC0). Re-runnable: node scripts/build-atlas.mjs [source-dir]
// The source folder is git-ignored (assets-src/). pngjs is a dev dependency.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import process from 'node:process';
import console from 'node:console';
import { PNG } from 'pngjs';

const source = resolve(
  process.argv[2] ?? 'assets-src/kenney_topdownTanksRedux/PNG/Default size',
);
const out = resolve('public/assets');

/** Atlas frame -> [source file, output size (square), content scale, optional brightness]. */
export const FRAMES = {
  'terrain.ground': ['tileSand1', 32, 0.5],
  'terrain.brick': ['crateWood', 32, 32 / 28],
  'terrain.steel': ['crateMetal', 32, 32 / 28],
  'terrain.forest': ['treeGreen_large', 32, 0.5],
  'tank.player1': ['tank_green', 64, 1.4],
  'tank.player2': ['tank_blue', 64, 1.4, 1.45],
  'tank.raider': ['tank_red', 64, 1.3],
  'tank.hunter': ['tank_bigRed', 64, 1.3],
  'tank.sniper': ['tank_dark', 64, 1.4],
};

function load(name) {
  return PNG.sync.read(readFileSync(join(source, `${name}.png`)));
}

/** Bilinear resample into a square canvas, centred. */
function render(image, size, scale, shade = 1) {
  const out = new PNG({ width: size, height: size });
  const w = image.width * scale;
  const h = image.height * scale;
  const ox = (size - w) / 2;
  const oy = (size - h) / 2;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const sx = (x + 0.5 - ox) / scale - 0.5;
      const sy = (y + 0.5 - oy) / scale - 0.5;
      const t = (y * size + x) * 4;
      if (
        sx < -0.5 ||
        sy < -0.5 ||
        sx > image.width - 0.5 ||
        sy > image.height - 0.5
      )
        continue;
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const fx = sx - x0;
      const fy = sy - y0;
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (const [dx, dy, wt] of [
        [0, 0, (1 - fx) * (1 - fy)],
        [1, 0, fx * (1 - fy)],
        [0, 1, (1 - fx) * fy],
        [1, 1, fx * fy],
      ]) {
        const px = Math.min(image.width - 1, Math.max(0, x0 + dx));
        const py = Math.min(image.height - 1, Math.max(0, y0 + dy));
        const s = (py * image.width + px) * 4;
        const al = (image.data[s + 3] / 255) * wt;
        r += image.data[s] * al;
        g += image.data[s + 1] * al;
        b += image.data[s + 2] * al;
        a += al;
      }
      if (a > 0) {
        out.data[t] = Math.min(255, Math.round((r / a) * shade));
        out.data[t + 1] = Math.min(255, Math.round((g / a) * shade));
        out.data[t + 2] = Math.min(255, Math.round((b / a) * shade));
        out.data[t + 3] = Math.round(a * 255);
      }
    }
  return out;
}

const entries = Object.entries(FRAMES).map(
  ([key, [file, size, scale, shade]]) => ({
    key,
    file,
    image: render(load(file), size, scale, shade),
  }),
);

// Shelf packing: 4 columns of 64 px cells is plenty for 9 frames.
const sheet = new PNG({ width: 256, height: 128 });
const frames = {};
let x = 0;
let y = 0;
let rowHeight = 0;
for (const entry of entries.sort((a, b) => b.image.height - a.image.height)) {
  const { width, height } = entry.image;
  if (x + width > sheet.width) {
    x = 0;
    y += rowHeight;
    rowHeight = 0;
  }
  PNG.bitblt(entry.image, sheet, 0, 0, width, height, x, y);
  frames[entry.key] = {
    frame: { x, y, w: width, h: height },
    sourceSize: { w: width, h: height },
    spriteSourceSize: { x: 0, y: 0, w: width, h: height },
  };
  x += width;
  rowHeight = Math.max(rowHeight, height);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'atlas.png'), PNG.sync.write(sheet));
writeFileSync(
  join(out, 'atlas.json'),
  `${JSON.stringify({ frames, meta: { image: 'atlas.png', size: { w: sheet.width, h: sheet.height }, scale: '1' } }, null, 2)}\n`,
);
console.log(`Atlas written: ${entries.length} frames.`);
