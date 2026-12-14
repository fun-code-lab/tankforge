import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CAMPAIGN } from '../../src/levels';
import { hashWorld } from '../../src/core/sim/hash';
import { step } from '../../src/core/sim/step';
import { createWorld } from '../../src/core/sim/world';
import type { PlayerInput, World } from '../../src/core/sim/world';
import { initialReserve } from '../../src/core/run/run';
import type { UpgradeId } from '../../src/core/upgrades/catalog';
import { decodeInputs, encodeInputs } from './codec';

/** A hash is checked every this many steps, and at the end. */
export const HASH_EVERY = 600;

export const GOLDEN_FILE = fileURLToPath(
  new URL('./runs.json', import.meta.url),
);

/** What a run needs to be replayed without any bot: setup, inputs, hashes. */
export interface GoldenRun {
  name: string;
  /** Index into the campaign list, 0–7. */
  level: number;
  players: 1 | 2;
  seed: number;
  upgrades: UpgradeId[][];
  /** "input × steps", see `codec.ts`. */
  inputs: string;
  /** The hash after step 600, 1200, … */
  hashes: string[];
  steps: number;
  status: World['status'];
  finalHash: string;
}

export interface GoldenFile {
  runs: GoldenRun[];
}

export function loadGolden(): GoldenFile {
  return JSON.parse(readFileSync(GOLDEN_FILE, 'utf8')) as GoldenFile;
}

export function goldenWorld(run: GoldenRun): World {
  return createWorld({
    level: CAMPAIGN[run.level],
    players: run.upgrades.map((owned) => ({ upgrades: [...owned] })),
    seed: run.seed,
    reserve: initialReserve(run.players),
  });
}

export interface Replay {
  hashes: string[];
  steps: number;
  status: World['status'];
  finalHash: string;
}

/** Plays stored inputs; stops when the level ends or the inputs run out. */
export function replay(run: GoldenRun): Replay {
  const world = goldenWorld(run);
  const hashes: string[] = [];
  for (const { steps, inputs } of decodeInputs(run.inputs, run.players)) {
    for (let index = 0; index < steps && world.status === 'playing'; index++) {
      step(world, inputs);
      if (world.stepCount % HASH_EVERY === 0) hashes.push(hashWorld(world));
    }
  }
  return {
    hashes,
    steps: world.stepCount,
    status: world.status,
    finalHash: hashWorld(world),
  };
}

/** What `golden:update` records: a bot plays, its inputs are stored. */
export interface GoldenSpec {
  name: string;
  level: number;
  players: 1 | 2;
  seed: number;
  upgrades: UpgradeId[][];
}

export function record(
  spec: GoldenSpec,
  act: (world: World) => PlayerInput[],
  maxSteps: number,
): GoldenRun {
  const base: GoldenRun = {
    ...spec,
    inputs: '',
    hashes: [],
    steps: 0,
    status: 'playing',
    finalHash: '',
  };
  const world = goldenWorld(base);
  const played: PlayerInput[][] = [];
  while (world.status === 'playing' && world.stepCount < maxSteps) {
    const inputs = act(world);
    played.push(inputs);
    step(world, inputs);
  }
  const run = { ...base, inputs: encodeInputs(played) };
  return { ...run, ...replay(run) };
}
