import { Terrain } from '../core/sim/world';
import type { Projectile, Tank } from '../core/sim/world';

/**
 * Every texture the field draws, by stable key. The generated textures and the
 * final art (P2.S12) both provide exactly these keys.
 */
export const TEXTURE_KEYS = [
  'terrain.ground',
  'terrain.brick',
  'terrain.steel',
  'terrain.water',
  'terrain.forest',
  'base.hp3',
  'base.hp2',
  'base.hp1',
  'base.destroyed',
  'tank.player1',
  'tank.player2',
  'tank.raider',
  'tank.hunter',
  'tank.sniper',
  'tank.runner',
  'tank.rival',
  'tank.butcher',
  'projectile.player',
  'projectile.enemy',
  'marker.spawn',
] as const;

export type TextureKey = (typeof TEXTURE_KEYS)[number];

const terrainKeys: Readonly<Record<number, TextureKey | undefined>> = {
  [Terrain.brick]: 'terrain.brick',
  [Terrain.steel]: 'terrain.steel',
  [Terrain.water]: 'terrain.water',
  [Terrain.forest]: 'terrain.forest',
};

/** The texture of a terrain code, or undefined for empty ground. */
export function terrainTextureKey(code: number): TextureKey | undefined {
  return terrainKeys[code];
}

export function tankTextureKey(
  tank: Pick<Tank, 'kind'> & { playerIndex?: number },
): TextureKey {
  if (tank.kind === 'player')
    return tank.playerIndex === 1 ? 'tank.player2' : 'tank.player1';
  return `tank.${tank.kind}`;
}

export function projectileTextureKey(
  projectile: Pick<Projectile, 'team'>,
): TextureKey {
  return projectile.team === 'player'
    ? 'projectile.player'
    : 'projectile.enemy';
}

export function baseTextureKey(hp: number): TextureKey {
  if (hp >= 3) return 'base.hp3';
  if (hp === 2) return 'base.hp2';
  return hp === 1 ? 'base.hp1' : 'base.destroyed';
}

export const SPAWN_MARKER_KEY: TextureKey = 'marker.spawn';
export const GROUND_KEY: TextureKey = 'terrain.ground';
