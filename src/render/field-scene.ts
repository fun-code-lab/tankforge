import Phaser from 'phaser';
import type { World } from '../core/sim/world';
import { FieldRenderer } from './field-renderer';
import { registerTextures } from './textures';

export type Rgba = readonly [number, number, number, number];

/** What the rest of the app can do with the field. */
export interface FieldHandle {
  /** Draw this world every frame, between its last two steps by `alpha`. */
  show(world: World, alpha?: number): void;
  /** Stop drawing a world and remove everything drawn for it. */
  clear(): void;
  /** Number of Phaser game objects alive in the field scene. */
  objectCount(): number;
  /** Reads one canvas pixel (game coordinates) from the next rendered frame. */
  readPixel(x: number, y: number): Promise<Rgba>;
}

class FieldScene extends Phaser.Scene {
  fieldRenderer: FieldRenderer | null = null;
  shown: { world: World; alpha: number } | null = null;
  clearRequested = false;

  constructor() {
    super('field');
  }

  create(): void {
    registerTextures(this);
    this.fieldRenderer = new FieldRenderer(this);
  }

  override update(): void {
    if (!this.fieldRenderer) return;
    if (this.clearRequested) {
      this.fieldRenderer.reset();
      this.clearRequested = false;
    }
    if (this.shown)
      this.fieldRenderer.render(this.shown.world, this.shown.alpha);
  }
}

export function startField(
  parent: string,
  onReady?: (field: FieldHandle) => void,
): FieldHandle {
  const scene = new FieldScene();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: 1152,
    height: 640,
    backgroundColor: '#526a48',
    scene,
    scale: { mode: Phaser.Scale.NONE },
    input: false,
    audio: { noAudio: true },
    banner: false,
    autoFocus: false,
  });

  const field: FieldHandle = {
    show: (world, alpha = 1) => {
      scene.shown = { world, alpha };
    },
    clear: () => {
      scene.shown = null;
      scene.clearRequested = true;
    },
    objectCount: () => scene.children.length,
    readPixel: (x, y) =>
      new Promise((resolve) => {
        game.renderer.snapshotPixel(x, y, (snapshot) => {
          const color = snapshot as Phaser.Display.Color;
          resolve([color.red, color.green, color.blue, color.alpha]);
        });
      }),
  };

  if (onReady) {
    game.events.once(Phaser.Core.Events.POST_RENDER, () => {
      onReady(field);
    });
  }
  return field;
}
