import Phaser from 'phaser';
import type { SimEvent } from '../core/sim/events';
import type { World } from '../core/sim/world';
import { Effects } from './effects';
import { EditorRenderer } from './editor-renderer';
import type { EditorFieldView } from './editor-renderer';
import { EffectsLayer } from './effects-layer';
import { DEPTH, FieldRenderer } from './field-renderer';
import {
  ATLAS_DATA,
  ATLAS_IMAGE,
  ATLAS_KEY,
  registerTextures,
} from './textures';

export type Rgba = readonly [number, number, number, number];

/** What the rest of the app can do with the field. */
export interface FieldHandle {
  /** Draw this world every frame, between its last two steps by `alpha`. */
  show(world: World, alpha?: number): void;
  /** Show the effects of one simulation step. Effects never change the world. */
  handle(events: readonly SimEvent[], world: World): void;
  /** Stop drawing a world and remove everything drawn for it. */
  clear(): void;
  /** Draw the level editor's document instead of a world; null stops drawing it. */
  showEditor(view: EditorFieldView | null): void;
  /** The canvas the field is drawn on, where the editor reads the pointer. */
  readonly canvas: HTMLCanvasElement;
  /** Number of Phaser game objects alive in the field scene, without the effects layer. */
  objectCount(): number;
  /** Reads one canvas pixel (game coordinates) from the next rendered frame. */
  readPixel(x: number, y: number): Promise<Rgba>;
}

class FieldScene extends Phaser.Scene {
  fieldRenderer: FieldRenderer | null = null;
  effectsLayer: EffectsLayer | null = null;
  shown: { world: World; alpha: number } | null = null;
  clearRequested = false;
  editorRenderer: EditorRenderer | null = null;
  editorView: EditorFieldView | null = null;

  constructor(readonly effects: Effects) {
    super('field');
  }

  preload(): void {
    // A failed load only means the generated textures stay in use.
    this.load.on('loaderror', () => undefined);
    this.load.atlas(ATLAS_KEY, ATLAS_IMAGE, ATLAS_DATA);
  }

  create(): void {
    registerTextures(this);
    this.fieldRenderer = new FieldRenderer(this, this.effects);
    this.effectsLayer = new EffectsLayer(this, this.effects, DEPTH.effects);
  }

  override update(_time: number, delta: number): void {
    if (!this.fieldRenderer) return;
    if (this.clearRequested) {
      this.fieldRenderer.reset();
      this.clearRequested = false;
    }
    if (this.editorView) {
      this.editorRenderer ??= new EditorRenderer(this);
      this.editorRenderer.render(this.editorView);
    } else if (this.editorRenderer) {
      this.editorRenderer.destroy();
      this.editorRenderer = null;
    }
    this.effects.update(delta, this.shown?.world ?? null);
    if (this.shown)
      this.fieldRenderer.render(this.shown.world, this.shown.alpha);
    this.effectsLayer?.draw(this.shown?.world ?? null);
  }
}

export interface FieldOptions {
  /** True when the user asked for less motion: no shake and no flashes (NFR-7). */
  reducedMotion?: () => boolean;
  /** The screen shake setting; it alone decides about shake when given. */
  shake?: () => boolean;
}

export function startField(
  parent: string,
  onReady?: (field: FieldHandle) => void,
  options: FieldOptions = {},
): FieldHandle {
  const effects = new Effects({
    reducedMotion: options.reducedMotion ?? (() => false),
    shake: options.shake,
  });
  const scene = new FieldScene(effects);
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
    handle: (events, world) => {
      effects.handle(events, world);
    },
    showEditor: (view) => {
      scene.editorView = view;
    },
    get canvas() {
      return game.canvas;
    },
    clear: () => {
      effects.reset();
      scene.shown = null;
      scene.clearRequested = true;
    },
    objectCount: () => scene.children.length - EffectsLayer.OBJECT_COUNT,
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
