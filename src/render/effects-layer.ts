import Phaser from 'phaser';
import { FIELD_HEIGHT, FIELD_WIDTH } from '../core/level/types';
import { CELL_SIZE } from '../core/geometry';
import type { World } from '../core/sim/world';
import type { Effects, Particle } from './effects';
import { PALETTE } from './palette';
import { aimingLines } from './view-sync';
import type { AimingLine } from './view-sync';

const AIM_WIDTH = 3;
const AIM_ALPHA_START = 0.35;
const AIM_ALPHA_END = 0.9;
const FIELD_PX_W = FIELD_WIDTH * CELL_SIZE;
const FIELD_PX_H = FIELD_HEIGHT * CELL_SIZE;
const FLASH_COLOR = 0xffffff;
/** The flash covers this much beyond the field, so a shaking camera never shows its edge. */
const FLASH_MARGIN = 16;

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

/**
 * Draws the particles and the screen flash of an `Effects` and applies its
 * shake to the camera. One Graphics object is redrawn every frame: it is part
 * of the scene, not of any world, so it is not counted as a world object.
 */
export class EffectsLayer {
  /** Phaser objects this layer keeps for the whole life of the scene. */
  static readonly OBJECT_COUNT = 1;
  private readonly graphics: Phaser.GameObjects.Graphics;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly effects: Effects,
    depth: number,
  ) {
    this.graphics = scene.add.graphics().setDepth(depth);
  }

  /** Redraws particles, flash and shake, and the aiming lines of `world`. */
  draw(world: World | null): void {
    const { graphics, effects } = this;
    graphics.clear();
    if (world) {
      for (const line of aimingLines(world)) this.drawAimingLine(line);
    }
    effects.forEachParticle((particle) => {
      this.drawParticle(particle);
    });
    const flash = effects.screenFlashAlpha;
    if (flash > 0) {
      graphics.fillStyle(FLASH_COLOR, flash);
      graphics.fillRect(
        -FLASH_MARGIN,
        -FLASH_MARGIN,
        FIELD_PX_W + 2 * FLASH_MARGIN,
        FIELD_PX_H + 2 * FLASH_MARGIN,
      );
    }
    const shake = effects.shakeOffsetPx;
    this.scene.cameras.main.setScroll(shake.x, shake.y);
  }

  /**
   * A thin line that grows stronger until the shot: steady, never blinking,
   * so it is a warning even with reduced motion (NFR-7).
   */
  private drawAimingLine(line: AimingLine): void {
    const { graphics } = this;
    const alpha =
      AIM_ALPHA_START + (AIM_ALPHA_END - AIM_ALPHA_START) * line.progress;
    const color = line.charge ? PALETTE.butcherEye : PALETTE.sniper;
    graphics.lineStyle(AIM_WIDTH, color, alpha);
    graphics.lineBetween(line.from.x, line.from.y, line.to.x, line.to.y);
    graphics.lineStyle(1, PALETTE.stripe, alpha);
    graphics.lineBetween(line.from.x, line.from.y, line.to.x, line.to.y);
    graphics.fillStyle(color, alpha);
    graphics.fillCircle(line.to.x, line.to.y, AIM_WIDTH + 1);
  }

  private drawParticle(particle: Particle): void {
    const t = particle.ageMs / particle.lifeMs;
    const size = lerp(particle.size, particle.endSize, t);
    const alpha = particle.alpha * (1 - t);
    const { graphics } = this;
    if (particle.shape === 'ring') {
      graphics.lineStyle(2, particle.color, alpha);
      graphics.strokeCircle(particle.x, particle.y, size);
    } else if (particle.shape === 'circle') {
      graphics.fillStyle(particle.color, alpha);
      graphics.fillCircle(particle.x, particle.y, size / 2);
    } else {
      graphics.fillStyle(particle.color, alpha);
      graphics.fillRect(
        particle.x - size / 2,
        particle.y - size / 2,
        size,
        size,
      );
    }
  }
}
