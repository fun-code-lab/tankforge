import { describe, expect, it } from 'vitest';
import { CAMPAIGN } from '../../tests/support/campaign';
import { emptyDocument, fromLevel, paintCells } from '../editor/model/document';
import { setLanguage } from '../i18n';
import {
  THUMB_HEIGHT,
  THUMB_SCALE,
  THUMB_WIDTH,
  thumbnailAlt,
  thumbnailPixels,
} from './thumbnail';

function pixel(pixels: Uint8ClampedArray, x: number, y: number): number[] {
  const at = (y * THUMB_WIDTH + x) * 4;
  return [...pixels.slice(at, at + 4)];
}

describe('thumbnail', () => {
  it('draws every pixel, with terrain and placements in their colours', () => {
    const level = fromLevel(CAMPAIGN[0]);
    let document = paintCells(emptyDocument('x'), [{ x: 10, y: 10 }], 'S');
    document = paintCells(document, [{ x: 12, y: 10 }], 'W');
    const pixels = thumbnailPixels(document);
    expect(pixels).toHaveLength(THUMB_WIDTH * THUMB_HEIGHT * 4);
    for (let at = 3; at < pixels.length; at += 4) expect(pixels[at]).toBe(255);
    expect(pixel(pixels, 10 * THUMB_SCALE, 10 * THUMB_SCALE)).toEqual([
      0x9a, 0xa5, 0xad, 255,
    ]);
    expect(pixel(pixels, 12 * THUMB_SCALE, 10 * THUMB_SCALE)).toEqual([
      0x2f, 0x6f, 0xb0, 255,
    ]);
    // The base of a real level is gold.
    const withBase = thumbnailPixels(level);
    const { base } = level;
    if (!base) throw new Error('no base');
    expect(pixel(withBase, base.x * THUMB_SCALE, base.y * THUMB_SCALE)).toEqual(
      [0xe8, 0xc1, 0x4a, 255],
    );
  });

  it('describes the level in words', () => {
    setLanguage('en');
    let document = emptyDocument('x');
    document = paintCells(
      document,
      [
        { x: 5, y: 5 },
        { x: 6, y: 5 },
      ],
      'B',
    );
    expect(thumbnailAlt(document)).toBe(
      'Preview: 6 enemies; 2 brick, 0 steel, 0 water and 0 forest cells.',
    );
  });
});
