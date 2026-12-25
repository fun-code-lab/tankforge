import type { Settings } from '../platform/settings';
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  EDITOR_PACE_STEPS,
  CAMPAIGN_LEVELS,
  LEVEL_INTRO_MS,
  UPGRADE_LOCK_MS,
} from '../core/balance';
import type { Level } from '../core/level/types';
import { validateLevel } from '../core/level/validate';
import { startRun } from '../core/run/run';
import type { RunState } from '../core/run/run';
import { upgradeOffers } from '../core/run/run';
import prototype from '../levels/prototype.json';
import { setLanguage } from '../i18n';
import type {
  DeviceId,
  DevicePress,
  MenuAction,
  MovePress,
} from '../input/types';
import { memoryRunStorage } from '../platform/run-store';
import type { RunStorage } from '../platform/run-store';
import { defaultSettings } from '../platform/settings';
import { App } from './app';
import type { EventSink } from './app';

const left: DeviceId = { kind: 'keyboard', layout: 'left' };
const right: DeviceId = { kind: 'keyboard', layout: 'right' };

function baseLevel(): Level {
  const checked = validateLevel(prototype);
  if (!checked.ok) throw new Error('prototype');
  return checked.level;
}

function setup(
  options: {
    runs?: RunStorage;
    campaign?: Level[];
    saved?: RunState;
    sfx?: EventSink;
    enemies?: Pick<Settings, 'campaignMaxAlive' | 'campaignPace'>;
  } = {},
) {
  setLanguage('en');
  const ui = document.createElement('div');
  document.body.replaceChildren(ui);
  const runs = options.runs ?? memoryRunStorage();
  if (options.saved) runs.save(options.saved);
  const menu: MenuAction[] = [];
  const presses: DevicePress[] = [];
  const moves: MovePress[] = [];
  const frames = new Set<(elapsedMs: number) => void>();
  const resetInput = vi.fn();
  const level = baseLevel();
  const app = new App({
    doc: document,
    ui,
    field: {
      show: () => undefined,
      handle: () => undefined,
      clear: () => undefined,
      objectCount: () => 0,
      readPixel: () => Promise.resolve([0, 0, 0, 0]),
      showEditor: () => undefined,
      canvas: document.createElement('canvas'),
    },
    devices: {
      poll: () => menu.splice(0),
      presses: () => presses.splice(0),
      movePresses: () => moves.splice(0),
      readPlayer: () => ({ move: null, fire: false }),
    },
    frames: {
      subscribe: (callback) => {
        frames.add(callback);
        return () => {
          frames.delete(callback);
        };
      },
    },
    focus: { onLost: () => () => undefined },
    resetInput,
    sfx: options.sfx,
    settings: {
      ...defaultSettings({ languages: ['en'], reducedMotion: false }),
      ...options.enemies,
    },
    firstLevel: level,
    campaign: options.campaign,
    runs,
    nextSeed: () => 7,
  });
  app.showTitle();
  const frame = (elapsedMs = 16): void => {
    for (const callback of [...frames]) callback(elapsedMs);
  };
  const press = (...actions: MenuAction[]): void => {
    menu.push(...actions);
    frame();
  };
  const fire = (device: DeviceId): void => {
    presses.push({ device, action: 'fire' });
    menu.push('confirm');
    frame();
  };
  const move = (device: DeviceId, direction: MovePress['direction']): void => {
    moves.push({ device, direction });
    menu.push(direction);
    frame();
  };
  const screen = (): string | undefined =>
    ui.querySelector<HTMLElement>('[data-screen]')?.dataset.screen;
  /** Skips the intro with a fire press, then wins the level. */
  const win = (): void => {
    const world = app.world;
    if (!world) throw new Error('No level');
    world.tanks = world.tanks.filter((tank) => tank.kind === 'player');
    world.rosterLeft = 0;
    world.spawner.announced = [];
    app.advance(1);
  };
  const lose = (): void => {
    const world = app.world;
    if (!world) throw new Error('No level');
    world.base.hp = 0;
    app.advance(1);
  };
  /** Waits out the lock of the upgrade cards. */
  const unlock = (): void => {
    frame(UPGRADE_LOCK_MS + 1);
  };
  return {
    app,
    ui,
    runs,
    press,
    fire,
    move,
    frame,
    screen,
    win,
    lose,
    unlock,
    resetInput,
  };
}

afterEach(() => {
  setLanguage('en');
});

describe('campaign flow', () => {
  it('starts from the title with an intro that holds the game', () => {
    const { app, ui, press, frame, runs } = setup();
    press('confirm');
    expect(app.snapshot()).toMatchObject({
      screen: 'game',
      session: 'running',
      intro: true,
      run: { level: 0, attempt: 0, phase: 'playing', score: 0 },
    });
    expect(ui.querySelector('.intro')?.textContent).toContain(
      `Level 1 of ${String(CAMPAIGN_LEVELS)}: Switchback`,
    );
    // Nothing moves while the intro shows, however many frames pass.
    for (let index = 0; index < 20; index++) frame(100);
    expect(app.snapshot().stepCount).toBe(0);
    expect(app.snapshot().intro).toBe(true);
    // The run was saved at the start of the level (FR-13).
    expect(runs.load()).toMatchObject({ level: 0, seed: 7, phase: 'playing' });

    // After the intro, time passes and the caption is gone.
    for (let index = 0; index < LEVEL_INTRO_MS / 100; index++) frame(100);
    frame(50);
    expect(app.snapshot().intro).toBe(false);
    expect(ui.querySelector<HTMLElement>('.intro')?.hidden).toBe(true);
    frame(50);
    expect(app.snapshot().stepCount).toBeGreaterThan(0);
  });

  it('applies the campaign enemy settings to the level', () => {
    const { app, press } = setup({
      enemies: { campaignMaxAlive: 6, campaignPace: 'fast' },
    });
    press('confirm');
    expect(app.world?.spawner).toMatchObject({
      maxAlive: 6,
      spawnIntervalSteps: EDITOR_PACE_STEPS.fast,
    });
  });

  it('skips the intro with fire, and that press does not also shoot', () => {
    const { app, press, fire, resetInput } = setup();
    press('confirm');
    resetInput.mockClear();
    fire(left);
    expect(app.snapshot().intro).toBe(false);
    expect(resetInput).toHaveBeenCalled();
  });

  it('shows the enemy types that are new in a level', () => {
    const first = baseLevel();
    first.roster = ['raider', 'raider'];
    const second = { ...first, name: 'Second', roster: ['raider', 'hunter'] };
    const third = { ...first, name: 'Third', roster: ['hunter'] } as Level;
    const { ui, press, win, fire, unlock } = setup({
      campaign: [first, second as Level, third],
    });
    press('confirm');
    expect(ui.querySelector('.intro')?.textContent).toContain(
      'New enemy: Raider.',
    );
    win();
    unlock();
    fire(left);
    expect(ui.querySelector('.intro')?.textContent).toContain('Second');
    expect(ui.querySelector('.intro')?.textContent).toContain(
      'New enemy: Hunter.',
    );
    expect(ui.querySelector('.intro')?.textContent).not.toContain('Raider.');
  });

  it('offers upgrades after a win and makes the choice active in the next level', () => {
    const { app, press, fire, move, win, unlock, screen, runs } = setup();
    press('confirm');
    win();
    expect(screen()).toBe('upgrade');
    expect(app.snapshot().run).toMatchObject({ phase: 'choosing' });
    // Level bonus: 500 plus 250 for each of the 3 base hit points.
    expect(app.snapshot().run?.score).toBe(1250);

    const offers = upgradeOffers(startRun(7, 1), 0);
    expect(offers).toHaveLength(3);
    // A press right after the win does not choose.
    fire(left);
    expect(screen()).toBe('upgrade');
    unlock();
    move(left, 'right');
    expect(app.snapshot().upgrade?.cursors).toEqual([1]);
    fire(left);

    const state = app.snapshot();
    expect(state.screen).toBe('game');
    expect(state.run).toMatchObject({ level: 1, phase: 'playing' });
    const picked = offers[1];
    expect(state.run?.upgrades).toEqual([[picked]]);
    expect(state.players[0].upgrades).toEqual([picked]);
    expect(state.stepCount).toBe(0);
    // The next level starts with a fresh save.
    expect(runs.load()).toMatchObject({ level: 1, upgrades: [[picked]] });
  });

  it('has a sound for the start of a level and for choosing an upgrade', () => {
    const cues: string[] = [];
    const sfx: EventSink = {
      handle: () => undefined,
      cue: (id) => {
        cues.push(id);
      },
    };
    const { press, fire, win, unlock } = setup({ sfx });
    press('confirm');
    expect(cues).toEqual(['levelStart']);
    win();
    unlock();
    expect(cues).toEqual(['levelStart']);
    fire(left);
    expect(cues).toEqual(['levelStart', 'upgradePick', 'levelStart']);
  });

  it('keeps the reserve between levels', () => {
    const { app, press, fire, win, unlock } = setup();
    press('confirm');
    const world = app.world;
    if (!world) throw new Error('No level');
    world.reserve = 1;
    win();
    unlock();
    fire(left);
    expect(app.snapshot().reserve).toBe(1);
  });

  it('retry keeps the upgrades, restores the reserve and resets the score', () => {
    const { app, press, fire, win, lose, unlock, screen, runs, ui } = setup();
    press('confirm');
    win();
    unlock();
    fire(left);
    const picked = app.snapshot().players[0].upgrades;
    expect(app.snapshot().run?.score).toBeGreaterThan(0);

    const world = app.world;
    if (!world) throw new Error('No level');
    world.reserve = 0;
    lose();
    expect(screen()).toBe('lost');
    expect(ui.textContent).toContain('sets your score back to 0');
    expect(app.snapshot().run?.phase).toBe('failed');

    press('confirm');
    const state = app.snapshot();
    expect(state.screen).toBe('game');
    expect(state.run).toMatchObject({ level: 1, attempt: 1, score: 0 });
    expect(state.players[0].upgrades).toEqual(picked);
    expect(state.reserve).toBe(2);
    expect(state.intro).toBe(true);
    // Retrying saves too.
    expect(runs.load()).toMatchObject({ level: 1, attempt: 1, score: 0 });
  });

  it('keeps the saved run when quitting after a loss', () => {
    const { press, lose, screen, runs } = setup();
    press('confirm');
    lose();
    press('down', 'confirm');
    expect(screen()).toBe('title');
    expect(runs.load()).toMatchObject({ level: 0 });
  });

  it('wins the run: victory removes the save and updates the best score', () => {
    const saved = { ...startRun(3, 1), level: CAMPAIGN_LEVELS - 1, score: 900 };
    const { app, ui, press, win, screen, runs } = setup({ saved });
    runs.saveBest(100);
    // Continue is the first entry of the title.
    expect(ui.querySelector('button')?.textContent).toBe(
      `Continue: level ${String(CAMPAIGN_LEVELS)} of ${String(CAMPAIGN_LEVELS)}`,
    );
    press('confirm');
    expect(app.snapshot().run).toMatchObject({ level: CAMPAIGN_LEVELS - 1 });
    win();
    expect(screen()).toBe('victory');
    expect(runs.load()).toBeNull();
    expect(runs.best()).toBe(900 + 1250);
    expect(ui.textContent).toContain('Score: 2150');
    expect(ui.textContent).toContain('New best score!');
    expect(ui.textContent).toContain('Player 1: no upgrades');
    expect(ui.textContent).toContain('Time: 0:00');

    // Back on the title there is nothing to continue and the best is shown.
    press('down', 'confirm');
    expect(screen()).toBe('title');
    expect(ui.querySelector('button')?.textContent).toBe('Start');
    expect(ui.textContent).toContain('Best score: 2150');
  });

  it('asks before replacing a saved run', () => {
    const saved = { ...startRun(3, 1), level: 2 };
    const { app, ui, press, screen, runs } = setup({ saved });
    // Start is the second entry, after Continue.
    press('down', 'confirm');
    expect(screen()).toBe('confirm-new-run');
    expect(ui.textContent).toContain('saved at level 3 of');
    expect(runs.load()).toMatchObject({ level: 2 });
    // The safe answer has the focus first; it keeps the run.
    expect(document.activeElement?.textContent).toBe('Keep the saved run');
    press('confirm');
    expect(screen()).toBe('title');
    expect(runs.load()).toMatchObject({ level: 2 });

    // Back on the title the focus is on Start; ask again and say yes.
    press('confirm');
    expect(screen()).toBe('confirm-new-run');
    press('down', 'confirm');
    expect(app.snapshot().screen).toBe('game');
    expect(app.snapshot().run).toMatchObject({ level: 0, attempt: 0 });
    expect(runs.load()).toMatchObject({ level: 0, seed: 7 });
  });

  it('continues at the start of the saved level with its upgrades', () => {
    const saved: RunState = {
      ...startRun(5, 1),
      level: 3,
      attempt: 2,
      score: 4000,
      steps: 700,
      reserve: 1,
      upgrades: [['armor', 'armor', 'tripleShot']],
    };
    const { app, press } = setup({ saved });
    press('confirm');
    const state = app.snapshot();
    expect(state.run).toMatchObject({ level: 3, attempt: 2, score: 4000 });
    expect(state.reserve).toBe(1);
    expect(state.players[0]).toMatchObject({ maxHp: 3, triple: true });
    expect(state.stepCount).toBe(0);
  });

  it('says so when the run cannot be saved', () => {
    const memory = memoryRunStorage();
    const runs: RunStorage = { ...memory, save: () => 'full' };
    const { ui, press } = setup({ runs });
    press('confirm');
    expect(ui.querySelector('.intro')?.textContent).toContain(
      'could not be saved',
    );
  });

  it('quits to the title from the pause screen without losing the save', () => {
    const { app, press, runs, screen } = setup();
    press('confirm');
    app.advance(1);
    press('pause');
    expect(screen()).toBe('pause');
    press('down', 'down', 'confirm');
    expect(screen()).toBe('title');
    expect(app.snapshot().run).toBeNull();
    expect(runs.load()).not.toBeNull();
  });
});

describe('campaign flow with two players', () => {
  function twoPlayers() {
    const context = setup();
    const { press, fire } = context;
    press('right', 'confirm');
    fire(left);
    fire(right);
    return context;
  }

  it('lets each player choose with their own device, and waits for both', () => {
    const { app, win, fire, move, unlock, screen } = twoPlayers();
    expect(app.snapshot().run).toMatchObject({ playerCount: 2 });
    win();
    expect(screen()).toBe('upgrade');
    unlock();

    move(right, 'right');
    expect(app.snapshot().upgrade?.cursors).toEqual([0, 1]);
    fire(right);
    // The second player chose; the game waits for the first.
    expect(screen()).toBe('upgrade');
    expect(app.snapshot().upgrade?.chosen[0]).toBeNull();
    expect(app.snapshot().upgrade?.chosen[1]).not.toBeNull();

    fire(left);
    const state = app.snapshot();
    expect(state.screen).toBe('game');
    expect(state.run).toMatchObject({ level: 1 });
    expect(state.run?.upgrades.map((owned) => owned.length)).toEqual([1, 1]);
    expect(state.players.map((player) => player.upgrades.length)).toEqual([
      1, 1,
    ]);
  });
});
