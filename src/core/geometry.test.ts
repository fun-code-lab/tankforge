import { expect, test } from 'vitest';
import {
  cellToPixel,
  DIRECTION_VECTORS,
  overlaps,
  pixelToCell,
} from './geometry';

test('treats touching rectangles as not overlapping', () => {
  const rect = { x: 0, y: 0, width: 32, height: 32 };
  expect(overlaps(rect, { ...rect, x: 32 })).toBe(false);
  expect(overlaps(rect, { ...rect, y: -32 })).toBe(false);
  expect(overlaps(rect, { ...rect, x: 32, y: 32 })).toBe(false);
  expect(overlaps(rect, { ...rect, x: 33 })).toBe(false);
  expect(overlaps(rect, { ...rect, x: 31.5, y: 31.5 })).toBe(true);
  expect(overlaps(rect, rect)).toBe(true);
  expect(overlaps(rect, { ...rect, x: 8, y: 8, width: 0 })).toBe(false);
  expect(overlaps(rect, { ...rect, x: 8, y: 8, height: 0 })).toBe(false);
});

test('converts between cells and pixels', () => {
  expect(cellToPixel(0)).toBe(0);
  expect(cellToPixel(3)).toBe(96);
  expect(cellToPixel(-1)).toBe(-32);
  expect(pixelToCell(cellToPixel(3))).toBe(3);
  expect(pixelToCell(95.5)).toBe(2);
  expect(pixelToCell(-0.5)).toBe(-1);
});

test('maps each direction to a cardinal movement vector', () => {
  expect(DIRECTION_VECTORS).toEqual({
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 },
  });
});
