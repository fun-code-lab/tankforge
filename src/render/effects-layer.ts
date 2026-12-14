import Phaser from 'phaser';
import { FIELD_HEIGHT, FIELD_WIDTH } from '../core/level/types';
import { CELL_SIZE } from '../core/geometry';
import type { Effects, Particle } from './effects';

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

  draw(): void {
    const { graphics, effects } = this;
    graphics.clear();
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
