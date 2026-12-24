import type Phaser from 'phaser';
import { CELL_SIZE } from '../core/geometry';
import { PALETTE } from './palette';
import type { TextureKey } from './texture-keys';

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
    /** An arrowhead hull instead of a box. */
    wedge?: boolean;
  },
): void {
  const mid = BODY / 2;
  const { color, hullInset, trackWidth, turretRadius } = options;
  g.fillStyle(PALETTE.track);
  g.fillRect(hullInset - 2, 4, trackWidth, BODY - 8);
  g.fillRect(BODY - hullInset + 2 - trackWidth, 4, trackWidth, BODY - 8);
  g.fillStyle(color);
  if (options.wedge) g.fillTriangle(mid, 2, BODY - 8, BODY - 6, 8, BODY - 6);
  else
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
  g.fillStyle(PALETTE.marker);
  const arm = 14;
  const thick = 4;
  for (const [x, y, dx, dy] of [
    [2, 2, 1, 1],
    [BODY - 2, 2, -1, 1],
    [2, BODY - 2, 1, -1],
    [BODY - 2, BODY - 2, -1, -1],
  ] as const) {
    g.fillRect(dx > 0 ? x : x - arm, dy > 0 ? y : y - thick, arm, thick);
    g.fillRect(dx > 0 ? x : x - thick, dy > 0 ? y : y - arm, thick, arm);
  }
  g.fillCircle(BODY / 2, BODY / 2, 5);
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
  // Runner: arrowhead hull, thin tracks and a stub of a barrel.
  'tank.runner': {
    width: BODY,
    height: BODY,
    paint: (g) => {
      paintTank(g, {
        color: PALETTE.runner,
        hullInset: 10,
        trackWidth: 5,
        turretRadius: 5,
        barrelWidth: 4,
        barrelTop: 14,
        wedge: true,
      });
    },
  },
  // Rival: the players' own shape, almost black, with rear spikes and a red eye.
  'tank.rival': {
    width: BODY,
    height: BODY,
    paint: (g) => {
      paintTank(g, {
        color: PALETTE.rival,
        hullInset: 8,
        trackWidth: 10,
        turretRadius: 12,
        barrelWidth: 8,
        barrelTop: 2,
      });
      g.fillStyle(PALETTE.rivalEye);
      g.fillTriangle(12, BODY - 6, 20, BODY - 6, 12, BODY);
      g.fillTriangle(BODY - 12, BODY - 6, BODY - 20, BODY - 6, BODY - 12, BODY);
      g.fillCircle(BODY / 2, BODY / 2, 5);
    },
  },
  // Butcher: dark red, spiked sides and slanted yellow eyes.
  'tank.butcher': {
    width: BODY,
    height: BODY,
    paint: (g) => {
      paintTank(g, {
        color: PALETTE.butcher,
        hullInset: 8,
        trackWidth: 10,
        turretRadius: 12,
        barrelWidth: 8,
        barrelTop: 2,
      });
      g.fillStyle(PALETTE.butcherSpike);
      for (const top of [14, 30, 46]) {
        g.fillTriangle(6, top, 0, top + 6, 6, top + 10);
        g.fillTriangle(BODY - 6, top, BODY, top + 6, BODY - 6, top + 10);
      }
      g.fillStyle(PALETTE.butcherEye);
      g.fillTriangle(23, 28, 31, 32, 24, 34);
      g.fillTriangle(BODY - 23, 28, BODY - 31, 32, BODY - 24, 34);
    },
  },
  'projectile.player': paintProjectile(PALETTE.projectilePlayer),
  'projectile.enemy': paintProjectile(PALETTE.projectileEnemy),
  'marker.spawn': { width: BODY, height: BODY, paint: paintMarker },
};

/**
 * Generates every texture with Graphics. The final art (P2.S12) replaces this
 * provider and registers the same keys.
 */
export function registerTextures(scene: Phaser.Scene): void {
  const g = scene.make.graphics({}, false);
  for (const [key, painter] of Object.entries(PAINTERS)) {
    if (scene.textures.exists(key)) continue;
    g.clear();
    painter.paint(g);
    g.generateTexture(key, painter.width, painter.height);
  }
  g.destroy();
}
