import Phaser from 'phaser';
import { CELL_SIZE, cellToPixel } from '../core/geometry';
import { FIELD_HEIGHT, FIELD_WIDTH } from '../core/level/types';
import { Terrain } from '../core/sim/world';
import type { Projectile, Tank, World } from '../core/sim/world';
import {
  GROUND_KEY,
  SPAWN_MARKER_KEY,
  baseTextureKey,
  projectileTextureKey,
  terrainTextureKey,
} from './texture-keys';
import type { Effects } from './effects';
import { TankView } from './tank-view';
import {
  ViewSync,
  announcedSpawns,
  changedTerrainCells,
  interpolateProjectile,
  interpolateTank,
  isTankVisible,
  spawnMarkerAlpha,
} from './view-sync';
import type { AnnouncedSpawn } from './view-sync';

/** Draw order, bottom to top. Effects are above the forest. */
export const DEPTH = {
  ground: 0,
  water: 10,
  solid: 20,
  base: 30,
  marker: 35,
  tanks: 40,
  projectiles: 50,
  forest: 60,
  effects: 70,
} as const;

const FOREST_ALPHA = 0.9;

function terrainDepth(code: number): number {
  if (code === Terrain.water) return DEPTH.water;
  return code === Terrain.forest ? DEPTH.forest : DEPTH.solid;
}

/**
 * Draws a world. It only reads the world: the simulation never sees the
 * renderer. Switching to another world (a restart) destroys every view first,
 * so the number of Phaser objects stays flat.
 */
export class FieldRenderer {
  private readonly ground: Phaser.GameObjects.TileSprite;
  private world: World | null = null;
  private alpha = 1;
  private shownTerrain = new Uint8Array(FIELD_WIDTH * FIELD_HEIGHT);
  private readonly cells = new Map<number, Phaser.GameObjects.Image>();
  private base: Phaser.GameObjects.Image | null = null;
  private baseKey: string | null = null;
  private readonly tanks: ViewSync<Tank, TankView>;
  private readonly projectiles: ViewSync<Projectile, Phaser.GameObjects.Image>;
  private readonly markers: ViewSync<AnnouncedSpawn, Phaser.GameObjects.Image>;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly effects: Effects,
  ) {
    this.ground = scene.add
      .tileSprite(
        0,
        0,
        FIELD_WIDTH * CELL_SIZE,
        FIELD_HEIGHT * CELL_SIZE,
        GROUND_KEY,
      )
      .setOrigin(0)
      .setDepth(DEPTH.ground);
    this.tanks = new ViewSync({
      create: (tank) => new TankView(scene, tank, DEPTH.tanks),
      update: (view, tank, isNew) => {
        const world = this.requireWorld();
        view.apply(
          tank,
          interpolateTank(tank, this.alpha, isNew),
          isTankVisible(world.stepCount, tank.invulnerabilityLeft),
          {
            recoil: this.effects.recoilOffset(tank.id),
            flash: this.effects.isDamageFlashing(tank.id),
          },
        );
      },
      destroy: (view) => {
        view.destroy();
      },
    });
    this.projectiles = new ViewSync({
      create: (projectile) =>
        scene.add
          .image(0, 0, projectileTextureKey(projectile))
          .setOrigin(0)
          .setDepth(DEPTH.projectiles),
      update: (image, projectile, isNew) => {
        const { x, y } = interpolateProjectile(projectile, this.alpha, isNew);
        image.setPosition(x, y);
      },
      destroy: (image) => {
        image.destroy();
      },
    });
    this.markers = new ViewSync({
      create: () =>
        scene.add
          .image(0, 0, SPAWN_MARKER_KEY)
          .setOrigin(0)
          .setDepth(DEPTH.marker),
      update: (image, spawn) => {
        image.setPosition(spawn.x, spawn.y);
        image.setAlpha(spawnMarkerAlpha(spawn.stepsLeft));
      },
      destroy: (image) => {
        image.destroy();
      },
    });
  }

  private requireWorld(): World {
    if (!this.world) throw new Error('No world to draw');
    return this.world;
  }

  /** Draws `world`, between its last two steps by `alpha` (0 to 1). */
  render(world: World, alpha: number): void {
    if (world !== this.world) {
      this.reset();
      this.world = world;
    }
    this.alpha = alpha;
    this.syncTerrain(world);
    this.syncBase(world);
    this.tanks.sync(world.tanks.map((tank) => ({ key: tank.id, state: tank })));
    this.projectiles.sync(
      world.projectiles.map((projectile) => ({
        key: projectile.id,
        state: projectile,
      })),
    );
    this.markers.sync(
      announcedSpawns(world).map((spawn) => ({ key: spawn.key, state: spawn })),
    );
  }

  /** Removes everything drawn for the current world. */
  reset(): void {
    this.tanks.clear();
    this.projectiles.clear();
    this.markers.clear();
    for (const image of this.cells.values()) image.destroy();
    this.cells.clear();
    this.base?.destroy();
    this.base = null;
    this.baseKey = null;
    this.shownTerrain = new Uint8Array(FIELD_WIDTH * FIELD_HEIGHT);
    this.world = null;
  }

  /** Redraws only the cells whose terrain changed since the last frame. */
  private syncTerrain(world: World): void {
    for (const index of changedTerrainCells(this.shownTerrain, world.terrain)) {
      this.cells.get(index)?.destroy();
      this.cells.delete(index);
      const code = world.terrain[index];
      const key = terrainTextureKey(code);
      if (key !== undefined) {
        const image = this.scene.add
          .image(
            cellToPixel(index % FIELD_WIDTH),
            cellToPixel(Math.floor(index / FIELD_WIDTH)),
            key,
          )
          .setOrigin(0)
          .setDepth(terrainDepth(code));
        if (code === Terrain.forest) image.setAlpha(FOREST_ALPHA);
        this.cells.set(index, image);
      }
      this.shownTerrain[index] = code;
    }
  }

  private syncBase(world: World): void {
    const key = baseTextureKey(world.base.hp);
    if (!this.base) {
      this.base = this.scene.add
        .image(
          cellToPixel(world.base.cell.x),
          cellToPixel(world.base.cell.y),
          key,
        )
        .setOrigin(0)
        .setDepth(DEPTH.base);
      this.baseKey = key;
    } else if (key !== this.baseKey) {
      this.base.setTexture(key);
      this.baseKey = key;
    }
  }
}
