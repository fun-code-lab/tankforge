import { Rng } from '../rng';
import type { World } from './world';

export function hashWorld(world: World): string {
  // Sort record keys, but preserve array order (including the enemy roster).
  const snapshot = JSON.stringify(world, (key, value: unknown): unknown => {
    if (key === 'navigationFields') return undefined;
    if (value instanceof Rng) {
      const { a, b, c, counter } = value.state;
      return [a, b, c, counter];
    }
    if (value instanceof Uint8Array) return Array.from(value);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const record = value as Record<string, unknown>;
      return Object.fromEntries(
        Object.keys(record)
          .sort()
          .map((key) => [key, record[key]]),
      );
    }
    return value;
  });
  let hash = 0x811c9dc5;
  for (let index = 0; index < snapshot.length; index += 1) {
    hash = Math.imul(hash ^ snapshot.charCodeAt(index), 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
