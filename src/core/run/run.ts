import {
  CAMPAIGN_LEVELS,
  RESERVE_ONE_PLAYER,
  RESERVE_TWO_PLAYERS,
} from '../balance';
import type { Level } from '../level/types';
import { Rng } from '../rng';
import type { WorldConfig } from '../sim/world';
import { UPGRADE_IDS } from '../upgrades/catalog';
import type { UpgradeId } from '../upgrades/catalog';
import { offerUpgrades } from '../upgrades/offer';
import { levelPoints } from './score';

export type RunPhase =
  'playing' | 'choosing' | 'victory' | 'failed' | 'abandoned';

/** Plain serialisable data: it survives JSON.parse(JSON.stringify(run)) unchanged. */
export interface RunState {
  seed: number;
  playerCount: number;
  /** Zero-based index of the current (or just finished) level. */
  level: number;
  /** Retries of the current level; part of the level's seed. */
  attempt: number;
  phase: RunPhase;
  upgrades: UpgradeId[][];
  /** Respawn reserve the next level starts with. */
  reserve: number;
  score: number;
  /** Simulated steps over the whole run, retries included. */
  steps: number;
  /** While choosing: each player's pick ('none' when nothing was left to offer), or null while still waiting. */
  picks: (UpgradeId | 'none' | null)[];
}

export type RunResult =
  { ok: true; run: RunState } | { ok: false; error: string };

export interface LevelResult {
  /** Points from `killPoints` over the whole level. */
  killPoints: number;
  baseHp: number;
  /** Reserve left when the level ended. */
  reserve: number;
  steps: number;
}

export function initialReserve(playerCount: number): number {
  return playerCount === 1 ? RESERVE_ONE_PLAYER : RESERVE_TWO_PLAYERS;
}

function mixSeed(...parts: number[]): number {
  let hash = 0x9e3779b9;
  for (const part of parts) {
    hash = Math.imul(hash ^ (part >>> 0), 0x85ebca6b);
    hash = (hash ^ (hash >>> 15)) >>> 0;
  }
  return hash;
}

function fail(error: string): RunResult {
  return { ok: false, error };
}

export function startRun(seed: number, playerCount: 1 | 2): RunState {
  return {
    seed: seed >>> 0,
    playerCount,
    level: 0,
    attempt: 0,
    phase: 'playing',
    upgrades: Array.from({ length: playerCount }, () => []),
    reserve: initialReserve(playerCount),
    score: 0,
    steps: 0,
    picks: [],
  };
}

export function worldConfigFor(run: RunState, level: Level): WorldConfig {
  return {
    level,
    players: run.upgrades.map((upgrades) => ({ upgrades: [...upgrades] })),
    seed: mixSeed(run.seed, run.level, run.attempt),
    reserve: run.reserve,
  };
}

/** The three upgrades a player is offered after the current level. Same run, level and player: same offer. */
export function upgradeOffers(run: RunState, player: number): UpgradeId[] {
  const rng = new Rng(mixSeed(run.seed, run.level, player, 0x0ff3));
  return offerUpgrades(run.upgrades[player] ?? [], rng);
}

export function completeLevel(run: RunState, result: LevelResult): RunResult {
  if (run.phase !== 'playing') return fail('Level is not being played');
  const next: RunState = {
    ...run,
    score: run.score + result.killPoints + levelPoints(result.baseHp),
    steps: run.steps + result.steps,
    reserve: result.reserve,
  };
  if (run.level + 1 >= CAMPAIGN_LEVELS) {
    return { ok: true, run: { ...next, phase: 'victory', picks: [] } };
  }
  const choosing: RunState = { ...next, phase: 'choosing', picks: [] };
  // A player with nothing left to offer has nothing to wait for.
  choosing.picks = run.upgrades.map((_, player) =>
    upgradeOffers(choosing, player).length ? null : 'none',
  );
  return { ok: true, run: settle(choosing) };
}

/** Starts the next level once every player has chosen. */
function settle(run: RunState): RunState {
  if (run.picks.some((pick) => pick === null)) return run;
  return {
    ...run,
    phase: 'playing',
    level: run.level + 1,
    attempt: 0,
    upgrades: run.upgrades.map((owned, index) => {
      const pick = run.picks[index];
      return pick && pick !== 'none' ? [...owned, pick] : [...owned];
    }),
    picks: [],
  };
}

export function chooseUpgrade(
  run: RunState,
  player: number,
  id: UpgradeId,
): RunResult {
  if (run.phase !== 'choosing') return fail('No upgrade is being chosen');
  if (!Number.isInteger(player) || player < 0 || player >= run.playerCount)
    return fail('Unknown player');
  if (run.picks[player] !== null) return fail('Player already chose');
  if (!UPGRADE_IDS.includes(id) || !upgradeOffers(run, player).includes(id))
    return fail('Upgrade was not offered');
  const picks = run.picks.map((pick, index) => (index === player ? id : pick));
  return { ok: true, run: settle({ ...run, picks }) };
}

export function failLevel(run: RunState, steps = 0): RunResult {
  if (run.phase !== 'playing') return fail('Level is not being played');
  return {
    ok: true,
    run: { ...run, phase: 'failed', steps: run.steps + steps },
  };
}

/** Keeps the upgrades, restores the reserve and sets the score back to 0. */
export function retryLevel(run: RunState): RunResult {
  if (run.phase !== 'failed') return fail('Level was not lost');
  return {
    ok: true,
    run: {
      ...run,
      phase: 'playing',
      attempt: run.attempt + 1,
      reserve: initialReserve(run.playerCount),
      score: 0,
    },
  };
}

export function abandonRun(run: RunState): RunResult {
  if (run.phase !== 'failed') return fail('Level was not lost');
  return { ok: true, run: { ...run, phase: 'abandoned' } };
}
