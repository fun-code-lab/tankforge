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
const FLASH_TINT = 0xffffff;
const STUNNED_TINT = 0x6a6a6a;

/** One tank on screen: a sprite drawn facing up and turned to the tank's facing. */
export class TankView {
  private readonly image: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene, tank: Tank, depth: number) {
    this.image = scene.add
      .image(0, 0, tankTextureKey(tank))
      .setOrigin(0.5)
      .setDepth(depth);
  }

  /** `feel` is the recoil offset and the brief white flash of a hit tank. */
  apply(
    tank: Tank,
    position: Point,
    visible: boolean,
    feel: { recoil: Point; flash: boolean } = {
      recoil: { x: 0, y: 0 },
      flash: false,
    },
  ): void {
    this.image
      .setPosition(
        position.x + HALF_BODY + feel.recoil.x,
        position.y + HALF_BODY + feel.recoil.y,
      )
      .setAngle(ANGLES[tank.facing])
      .setVisible(visible);
    if (feel.flash) {
      this.image.setTint(FLASH_TINT).setTintMode(Phaser.TintModes.FILL);
    } else if (
      tank.kind !== 'player' &&
      tank.memory?.stunnedUntil !== undefined
    ) {
      this.image.setTint(STUNNED_TINT).setTintMode(Phaser.TintModes.MULTIPLY);
    } else if (tank.hp < TANK_STATS[tank.kind].hp) {
      this.image.setTint(DAMAGED_TINT).setTintMode(Phaser.TintModes.MULTIPLY);
    } else {
      this.image.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
    }
  }

  destroy(): void {
    this.image.destroy();
  }
}
