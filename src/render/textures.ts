import type Phaser from 'phaser';
import { CELL_SIZE } from '../core/geometry';
import { PALETTE } from './palette';
import { TEXTURE_KEYS, type TextureKey } from './texture-keys';

type Graphics = Phaser.GameObjects.Graphics;

interface Painter {
  width: number;
  height: number;
  paint(g: Graphics): void;
}

const CELL = CELL_SIZE;
const BODY = CELL_SIZE * 2;

function paintGround(g: Graphics): void {
  g.fillStyle(PALETTE.ground).fillRect(0, 0, CELL, CELL);
  g.fillStyle(PALETTE.groundDark);
  g.fillRect(6, 7, 3, 3).fillRect(21, 18, 3, 3).fillRect(12, 25, 2, 2);
}

function paintBrick(g: Graphics): void {
  g.fillStyle(PALETTE.brickMortar).fillRect(0, 0, CELL, CELL);
  g.fillStyle(PALETTE.brick);
  for (const [row, offset] of [
    [0, 0],
    [1, 8],
    [2, 0],
    [3, 8],
  ] as const) {
    const y = row * 8;
    for (let x = offset - 16; x < CELL; x += 16) {
      const left = Math.max(0, x);
      const right = Math.min(CELL, x + 15);
      if (right > left) g.fillRect(left, y + 1, right - left, 6);
    }
  }
}

function paintSteel(g: Graphics): void {
  g.fillStyle(PALETTE.steelDark).fillRect(0, 0, CELL, CELL);
  g.fillStyle(PALETTE.steel).fillRect(2, 2, CELL - 4, CELL - 4);
  g.fillStyle(PALETTE.steelDark);
  for (const [x, y] of [
    [5, 5],
    [24, 5],
    [5, 24],
    [24, 24],
  ] as const)
    g.fillRect(x, y, 3, 3);
}

function paintWater(g: Graphics): void {
  g.fillStyle(PALETTE.water).fillRect(0, 0, CELL, CELL);
  g.fillStyle(PALETTE.waterLight);
  g.fillRect(4, 8, 10, 2).fillRect(18, 14, 10, 2).fillRect(6, 24, 10, 2);
}

function paintForest(g: Graphics): void {
  g.fillStyle(PALETTE.forest).fillRect(0, 0, CELL, CELL);
  g.fillStyle(PALETTE.forestLight);
  g.fillCircle(9, 9, 6).fillCircle(23, 12, 7).fillCircle(14, 24, 7);
}

/** Tank hull seen from above, facing up: tracks, hull, turret and barrel. */
function paintTank(
  g: Graphics,
  options: {
    color: number;
    hullInset: number;
    trackWidth: number;
    turretRadius: number;
    barrelWidth: number;
    barrelTop: number;
    squareTurret?: boolean;
    pointedNose?: boolean;
  },
): void {
  const mid = BODY / 2;
  const { color, hullInset, trackWidth, turretRadius } = options;
  g.fillStyle(PALETTE.track);
  g.fillRect(hullInset - 2, 4, trackWidth, BODY - 8);
  g.fillRect(BODY - hullInset + 2 - trackWidth, 4, trackWidth, BODY - 8);
  g.fillStyle(color);
  g.fillRect(
    hullInset + trackWidth - 2,
    10,
    BODY - 2 * (hullInset + trackWidth - 2),
    BODY - 16,
  );
  if (options.pointedNose) {
    g.fillTriangle(
      hullInset + trackWidth - 2,
      10,
      BODY - hullInset - trackWidth + 2,
      10,
      mid,
      3,
    );
  }
  g.fillStyle(PALETTE.outline);
  g.fillRect(
    mid - options.barrelWidth / 2 - 1,
    options.barrelTop - 1,
    options.barrelWidth + 2,
    mid - options.barrelTop + 1,
  );
  g.fillStyle(color);
  g.fillRect(
    mid - options.barrelWidth / 2,
    options.barrelTop,
    options.barrelWidth,
    mid - options.barrelTop,
  );
  g.fillStyle(PALETTE.outline);
  if (options.squareTurret)
    g.fillRect(
      mid - turretRadius - 1,
      mid - turretRadius - 1,
      2 * turretRadius + 2,
      2 * turretRadius + 2,
    );
  else g.fillCircle(mid, mid, turretRadius + 1);
  g.fillStyle(color);
  if (options.squareTurret)
    g.fillRect(
      mid - turretRadius,
      mid - turretRadius,
      2 * turretRadius,
      2 * turretRadius,
    );
  else g.fillCircle(mid, mid, turretRadius);
}

/** One stripe marks player 1, two stripes player 2: shape and colour both differ. */
function paintStripes(g: Graphics, count: number): void {
  g.fillStyle(PALETTE.stripe);
  for (let index = 0; index < count; index++)
    g.fillRect(18, 45 + index * 6, BODY - 36, 3);
}

function paintPlayer(color: number, stripes: number): Painter {
  return {
    width: BODY,
    height: BODY,
    paint: (g) => {
      paintTank(g, {
        color,
        hullInset: 6,
        trackWidth: 10,
        turretRadius: 11,
        barrelWidth: 7,
        barrelTop: 2,
      });
      paintStripes(g, stripes);
    },
  };
}

function paintProjectile(color: number): Painter {
  return {
    width: 8,
    height: 8,
    paint: (g) => {
      g.fillStyle(PALETTE.outline).fillCircle(4, 4, 4);
      g.fillStyle(color).fillCircle(4, 4, 3);
    },
  };
}

function paintBase(hp: number): Painter {
  return {
    width: BODY,
    height: BODY,
    paint: (g) => {
      if (hp <= 0) {
        g.fillStyle(PALETTE.baseDark).fillRect(4, 36, 56, 24);
        g.fillStyle(PALETTE.base);
        g.fillRect(8, 30, 14, 10).fillRect(34, 40, 18, 10);
        g.fillStyle(PALETTE.outline);
        g.fillRect(22, 44, 10, 8).fillRect(44, 32, 8, 6);
        return;
      }
      g.fillStyle(PALETTE.outline).fillRect(2, 2, 60, 60);
      g.fillStyle(PALETTE.baseDark).fillRect(4, 4, 56, 56);
      g.fillStyle(PALETTE.base).fillRect(8, 8, 48, 36);
      g.fillStyle(PALETTE.baseGold).fillTriangle(32, 12, 46, 38, 18, 38);
      g.fillStyle(PALETTE.outline).fillCircle(32, 30, 5);
      if (hp < 3) {
        g.lineStyle(2, PALETTE.outline);
        g.lineBetween(10, 8, 22, 26).lineBetween(22, 26, 16, 42);
      }
      if (hp < 2) {
        g.lineBetween(54, 10, 40, 24).lineBetween(40, 24, 48, 42);
      }
      for (let pip = 0; pip < 3; pip++) {
        g.fillStyle(pip < hp ? PALETTE.baseLit : PALETTE.baseUnlit);
        g.fillRect(12 + pip * 14, 48, 10, 8);
      }
    },
  };
}

function paintMarker(g: Graphics): void {
  const arm = 14;
  const thick = 4;
  // A dark outline first, so the white marker reads on light ground too.
  for (const [colour, grow] of [
    [PALETTE.markerOutline, 2],
    [PALETTE.marker, 0],
  ] as const) {
    g.fillStyle(colour);
    for (const [x, y, dx, dy] of [
      [2, 2, 1, 1],
      [BODY - 2, 2, -1, 1],
      [2, BODY - 2, 1, -1],
      [BODY - 2, BODY - 2, -1, -1],
    ] as const) {
      const w = arm + grow * 2;
      const t = thick + grow * 2;
      g.fillRect(
        dx > 0 ? x - grow : x - w + grow,
        dy > 0 ? y - grow : y - t + grow,
        w,
        t,
      );
      g.fillRect(
        dx > 0 ? x - grow : x - t + grow,
        dy > 0 ? y - grow : y - w + grow,
        t,
        w,
      );
    }
    g.fillCircle(BODY / 2, BODY / 2, 5 + grow);
  }
}

const PAINTERS: Readonly<Record<TextureKey, Painter>> = {
  'terrain.ground': { width: CELL, height: CELL, paint: paintGround },
  'terrain.brick': { width: CELL, height: CELL, paint: paintBrick },
  'terrain.steel': { width: CELL, height: CELL, paint: paintSteel },
  'terrain.water': { width: CELL, height: CELL, paint: paintWater },
  'terrain.forest': { width: CELL, height: CELL, paint: paintForest },
  'base.hp3': paintBase(3),
  'base.hp2': paintBase(2),
  'base.hp1': paintBase(1),
  'base.destroyed': paintBase(0),
  'tank.player1': paintPlayer(PALETTE.player1, 1),
  'tank.player2': paintPlayer(PALETTE.player2, 2),
  // Raider: light, narrow, short barrel.
  'tank.raider': {
    width: BODY,
    height: BODY,
    paint: (g) => {
      paintTank(g, {
        color: PALETTE.raider,
        hullInset: 12,
        trackWidth: 8,
        turretRadius: 8,
        barrelWidth: 5,
        barrelTop: 12,
      });
    },
  },
  // Hunter: wide and heavy with a square turret and a thick barrel.
  'tank.hunter': {
    width: BODY,
    height: BODY,
    paint: (g) => {
      paintTank(g, {
        color: PALETTE.hunter,
        hullInset: 2,
        trackWidth: 12,
        turretRadius: 12,
        barrelWidth: 10,
        barrelTop: 4,
        squareTurret: true,
      });
    },
  },
  // Sniper: narrow with a pointed nose and a very long thin barrel.
  'tank.sniper': {
    width: BODY,
    height: BODY,
    paint: (g) => {
      paintTank(g, {
        color: PALETTE.sniper,
        hullInset: 14,
        trackWidth: 6,
        turretRadius: 6,
        barrelWidth: 4,
        barrelTop: 0,
        pointedNose: true,
      });
    },
  },
  'projectile.player': paintProjectile(PALETTE.projectilePlayer),
  'projectile.enemy': paintProjectile(PALETTE.projectileEnemy),
  'marker.spawn': { width: BODY, height: BODY, paint: paintMarker },
};

/** Key of the loaded sprite atlas (public/assets/atlas.*, built by scripts/build-atlas.mjs). */
export const ATLAS_KEY = 'art';
export const ATLAS_IMAGE = 'assets/atlas.png';
export const ATLAS_DATA = 'assets/atlas.json';

/** Copies every atlas frame whose name is a texture key into a texture of its own. */
function registerAtlasFrames(scene: Phaser.Scene): void {
  if (!scene.textures.exists(ATLAS_KEY)) return;
  const atlas = scene.textures.get(ATLAS_KEY);
  const source = atlas.getSourceImage();
  if (!(
    source instanceof HTMLImageElement || source instanceof HTMLCanvasElement
  ))
    return;
  for (const key of TEXTURE_KEYS) {
    if (scene.textures.exists(key) || !atlas.has(key)) continue;
    const frame = atlas.get(key);
    const canvas = scene.textures.createCanvas(
      key,
      frame.cutWidth,
      frame.cutHeight,
    );
    if (!canvas) continue;
    canvas.context.drawImage(
      source,
      frame.cutX,
      frame.cutY,
      frame.cutWidth,
      frame.cutHeight,
      0,
      0,
      frame.cutWidth,
      frame.cutHeight,
    );
    canvas.refresh();
  }
}

/**
 * Registers every texture key: the atlas sprites when the atlas loaded, and
 * textures drawn with Graphics for everything else (water, base, projectiles,
 * markers) or for all of them when the atlas failed to load.
 */
export function registerTextures(scene: Phaser.Scene): void {
  registerAtlasFrames(scene);
  const g = scene.make.graphics({}, false);
  for (const [key, painter] of Object.entries(PAINTERS)) {
    if (scene.textures.exists(key)) continue;
    g.clear();
    painter.paint(g);
    g.generateTexture(key, painter.width, painter.height);
  }
  g.destroy();
}
