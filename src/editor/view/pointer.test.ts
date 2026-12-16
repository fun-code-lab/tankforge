import { describe, expect, it } from 'vitest';
import { pointerToCell } from './pointer';

describe('pointer', () => {
  it('converts pointer positions to cells at any scale', () => {
    // Shown at the native size, at the 1024 px minimum, and bigger than native.
    for (const scale of [1, 1024 / 1152, 1.5, 0.5]) {
      const rect = {
        left: 40,
        top: 90,
        width: 1152 * scale,
        height: 640 * scale,
      };
      const cellPx = 32 * scale;
      for (const [cx, cy] of [
        [0, 0],
        [1, 0],
        [17, 9],
        [35, 19],
      ]) {
        // The middle of the cell, and a pixel inside each of its edges.
        for (const [fx, fy] of [
          [0.5, 0.5],
          [0.02, 0.02],
          [0.98, 0.98],
        ]) {
          const cell = pointerToCell(
            rect.left + (cx + fx) * cellPx,
            rect.top + (cy + fy) * cellPx,
            rect,
          );
          expect(
            cell,
            `${String(scale)} ${String(cx)},${String(cy)} ${String(fx)}`,
          ).toEqual({ x: cx, y: cy });
        }
      }
    }
  });

  it('reports cells outside the field and refuses an empty canvas', () => {
    const rect = { left: 0, top: 0, width: 1152, height: 640 };
    expect(pointerToCell(-1, 5, rect)).toEqual({ x: -1, y: 0 });
    expect(pointerToCell(1152, 640, rect)).toEqual({ x: 36, y: 20 });
    expect(pointerToCell(5, 5, { ...rect, width: 0 })).toBeNull();
    expect(pointerToCell(Number.NaN, 5, rect)).toBeNull();
  });
});
