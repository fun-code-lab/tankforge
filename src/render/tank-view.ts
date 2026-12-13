import Phaser from 'phaser';
import { CELL_SIZE } from '../core/geometry';
import type { Direction } from '../core/geometry';
import { TANK_STATS } from '../core/balance';
import type { Tank } from '../core/sim/world';
import { tankTextureKey } from './texture-keys';
import type { Point } from './view-sync';

const ANGLES: Readonly<Record<Direction, number>> = {
  up: 0,
  right: 90,
  down: 180,
  left: 270,
};
const HALF_BODY = CELL_SIZE;
const DAMAGED_TINT = 0xb0b0b0;

/** One tank on screen: a sprite drawn facing up and turned to the tank's facing. */
export class TankView {
  private readonly image: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene, tank: Tank, depth: number) {
    this.image = scene.add
      .image(0, 0, tankTextureKey(tank))
      .setOrigin(0.5)
      .setDepth(depth);
  }

  apply(tank: Tank, position: Point, visible: boolean): void {
    this.image
      .setPosition(position.x + HALF_BODY, position.y + HALF_BODY)
      .setAngle(ANGLES[tank.facing])
      .setVisible(visible);
    if (tank.hp < TANK_STATS[tank.kind].hp) this.image.setTint(DAMAGED_TINT);
    else this.image.clearTint();
  }

  destroy(): void {
    this.image.destroy();
  }
}
