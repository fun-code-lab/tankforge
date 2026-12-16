import { FIELD_HEIGHT, FIELD_WIDTH } from '../core/level/types';
import type { EditorDocument } from '../editor/model/document';
import { t } from '../i18n';

/** Pixels per field cell. */
export const THUMB_SCALE = 3;
export const THUMB_WIDTH = FIELD_WIDTH * THUMB_SCALE;
export const THUMB_HEIGHT = FIELD_HEIGHT * THUMB_SCALE;

type Rgb = readonly [number, number, number];

const GROUND: Rgb = [0x52, 0x6a, 0x48];
const COLORS: Readonly<Record<string, Rgb>> = {
  B: [0xb4, 0x53, 0x2f],
  S: [0x9a, 0xa5, 0xad],
  W: [0x2f, 0x6f, 0xb0],
  F: [0x1f, 0x5a, 0x2a],
};
const BASE: Rgb = [0xe8, 0xc1, 0x4a];
const PLAYER: Rgb = [0x4f, 0xae, 0x5a];
const PLAYER_TWO: Rgb = [0xa4, 0xd0, 0xff];
const ENEMY: Rgb = [0xd2, 0x4a, 0x3c];

/** RGBA pixels of the terrain and the placements, `THUMB_WIDTH` × `THUMB_HEIGHT`. */
export function thumbnailPixels(
  document: EditorDocument,
): Uint8ClampedArray<ArrayBuffer> {
  const pixels = new Uint8ClampedArray(
    new ArrayBuffer(THUMB_WIDTH * THUMB_HEIGHT * 4),
  );
  const paint = (cx: number, cy: number, size: number, [r, g, b]: Rgb) => {
    for (let y = cy * THUMB_SCALE; y < (cy + size) * THUMB_SCALE; y += 1) {
      for (let x = cx * THUMB_SCALE; x < (cx + size) * THUMB_SCALE; x += 1) {
        if (x >= THUMB_WIDTH || y >= THUMB_HEIGHT) continue;
        const at = (y * THUMB_WIDTH + x) * 4;
        pixels[at] = r;
        pixels[at + 1] = g;
        pixels[at + 2] = b;
        pixels[at + 3] = 255;
      }
    }
  };
  for (let y = 0; y < FIELD_HEIGHT; y += 1) {
    for (let x = 0; x < FIELD_WIDTH; x += 1) {
      paint(x, y, 1, COLORS[document.terrain[y]?.[x] ?? '.'] ?? GROUND);
    }
  }
  if (document.base) paint(document.base.x, document.base.y, 2, BASE);
  const [first, second] = document.playerSpawns;
  if (first) paint(first.x, first.y, 2, PLAYER);
  if (second) paint(second.x, second.y, 2, PLAYER_TWO);
  for (const spawn of document.enemySpawns) paint(spawn.x, spawn.y, 2, ENEMY);
  return pixels;
}

/** What the picture shows, in words: the thumbnail's text alternative. */
export function thumbnailAlt(document: EditorDocument): string {
  const count = (tile: string): number =>
    document.terrain.reduce(
      (total, row) => total + Array.from(row).filter((c) => c === tile).length,
      0,
    );
  return t('library.alt', {
    enemies: document.roster.length,
    brick: count('B'),
    steel: count('S'),
    water: count('W'),
    forest: count('F'),
  });
}

/** A small canvas of the level. It is a picture only: the alternative is on the button. */
export function buildThumbnail(
  doc: Document,
  document: EditorDocument,
): HTMLCanvasElement {
  const canvas = doc.createElement('canvas');
  canvas.className = 'library-thumb';
  canvas.width = THUMB_WIDTH;
  canvas.height = THUMB_HEIGHT;
  canvas.setAttribute('aria-hidden', 'true');
  let context: CanvasRenderingContext2D | null = null;
  try {
    context = canvas.getContext('2d');
  } catch {
    // A page without canvas support simply shows no picture.
  }
  context?.putImageData(
    new ImageData(thumbnailPixels(document), THUMB_WIDTH, THUMB_HEIGHT),
    0,
    0,
  );
  return canvas;
}
