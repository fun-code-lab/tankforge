import { expect, test } from 'vitest';
import { BASE_HP, TANK_STATS } from '../core/balance';
import { Terrain } from '../core/sim/world';
import {
  TEXTURE_KEYS,
  baseTextureKey,
  projectileTextureKey,
  tankTextureKey,
  terrainTextureKey,
} from './texture-keys';

test('defines a texture key for every entity and terrain', () => {
  const known = new Set<string>(TEXTURE_KEYS);
  expect(known.size).toBe(TEXTURE_KEYS.length);

  const solidTerrain = [
    Terrain.brick,
    Terrain.steel,
    Terrain.water,
    Terrain.forest,
  ];
  const terrainKeys = solidTerrain.map((code) => terrainTextureKey(code));
  expect(terrainKeys).toEqual([
    'terrain.brick',
    'terrain.steel',
    'terrain.water',
    'terrain.forest',
  ]);
  expect(terrainTextureKey(Terrain.empty)).toBeUndefined();

  const tankKeys = [
    tankTextureKey({ kind: 'player', playerIndex: 0 }),
    tankTextureKey({ kind: 'player', playerIndex: 1 }),
    ...(Object.keys(TANK_STATS) as (keyof typeof TANK_STATS)[])
      .filter((kind) => kind !== 'player')
      .map((kind) => tankTextureKey({ kind })),
  ];
  expect(tankKeys).toEqual([
    'tank.player1',
    'tank.player2',
    'tank.raider',
    'tank.hunter',
    'tank.sniper',
  ]);

  const baseKeys = Array.from({ length: BASE_HP + 1 }, (_, hp) =>
    baseTextureKey(hp),
  );
  expect(new Set(baseKeys).size).toBe(BASE_HP + 1);

  const all = [
    ...terrainKeys,
    ...tankKeys,
    ...baseKeys,
    projectileTextureKey({ team: 'player' }),
    projectileTextureKey({ team: 'enemy' }),
    'terrain.ground',
    'marker.spawn',
  ];
  for (const key of all) expect(known.has(key ?? ''), String(key)).toBe(true);
  expect(new Set(all)).toEqual(known);
});
