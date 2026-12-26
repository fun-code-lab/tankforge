# TankForge — Specification

Version 1.0 · 2026-12-13

## 1. Overview

TankForge is a free, open-source arcade tank game that runs entirely in a desktop browser and is published on GitHub Pages. One or two local players defend a base over 18 levels, choosing a stackable upgrade after each one while any is left. Players can also build their own levels and share them as a link.

**What makes it different:** stackable upgrades that change how shots behave, above all in co-op, where each player builds a different tank (one ricochets around corners, the other is armoured and shields the base).

**Goals**

- A run lasts about 20 minutes and makes players want another one.
- It is playable within 10 seconds of opening the page: no account, no install.
- The whole game logic can be tested without a browser.

**Out of scope** (do not build, do not prepare for): online multiplayer, backend, accounts, rankings, analytics, two players or the level editor on a touch screen, portrait play, player tank classes, bosses, survival/versus/capture-the-flag modes, replays, achievements, statistics screens, procedural level generation, scripted level events, weather, control remapping, save codes, PWA/offline install, music, level sizes other than 36×20.

**Identity:** TankForge must not copy Battle City: no reproduction of its maps, sprites, sounds, names or layout (the base is never at the bottom centre of a square field). All art is CC0 or original.

## 2. Glossary

| Term | Meaning |
|---|---|
| Cell | 32×32 px square. The field is 36×20 cells (1152×640 px) |
| Tank | Occupies 2×2 cells (64×64 px) when aligned |
| Step | One simulation tick, 1/60 s |
| Volley | The projectile(s) created by one shot |
| Reserve | Respawns left, shared by all players |
| Roster | Ordered list of the enemies of a level |
| Run | One campaign attempt, from level 1 to victory |

## 3. Functional requirements

### Core game

**FR-1 — Movement.** Tanks move in 4 directions and face the way they move.
- With several directions pressed, the most recently pressed one wins.
- Changing axis applies *cornering assist*: the tank's offset on the new perpendicular axis slides to a cell line at up to 4 px/step, so players enter 2-cell gaps without pixel precision (§6.4).
- Tanks never overlap solid cells, the base, the field border or other tanks.

**FR-2 — Shooting and projectiles.** A tank fires in the direction it faces, limited by a cooldown and a maximum of live volleys. Opposing projectiles that meet cancel each other. Player projectiles ignore players and the base; enemy projectiles ignore enemies.

**FR-3 — Terrain.** Five terrain types:

| Type | Char | Tanks | Projectiles | Notes |
|---|---|---|---|---|
| Empty | `.` | pass | pass | |
| Brick | `B` | blocked | stopped | Destroyed by one hit |
| Steel | `S` | blocked | stopped | Indestructible |
| Water | `W` | blocked | pass | |
| Forest | `F` | pass | pass | Drawn above tanks; hides players from enemies (FR-8) |

A projectile impact on bricks clears a strip 2 cells wide and 1 cell deep (§6.5), so a tank can drive through the gap its own shots open.

**FR-4 — Base.** Each level has one base of 2×2 cells with 3 hit points. Only enemy projectiles damage it. Its remaining hit points are always visible.

**FR-5 — Winning and losing a level.**
- Won: the roster is empty and no enemy is alive.
- Lost: the base is destroyed, or no player is alive and the reserve is 0.
- If both happen in the same step, the level is lost.

**FR-6 — Lives.** A destroyed player respawns after 2 s at their spawn point and is invulnerable for 2 s, consuming 1 from the shared reserve. The reserve starts at 2 (one player) or 4 (two players) when a run starts or a level is retried, and carries over between levels otherwise.

**FR-7 — Enemy spawning.** Enemies enter in roster order, cycling through the enemy spawn points, at the level's interval, while fewer than `maxAlive` are alive (+1 with two players). A spawn is announced for 1 s before the tank appears. An occupied spawn point delays the spawn; it is never skipped.

**FR-8 — Enemies.** Six types with clearly different behaviour and silhouettes:

| Type | Behaviour | Player's counter-play |
|---|---|---|
| Raider | Goes for the base by the cheapest route, shooting through bricks | Intercept it, protect the walls |
| Hunter | Chases the nearest visible player; attacks the base when it sees none | Hide in forest, ambush it |
| Sniper | Keeps its distance, looks for a clear line, shows an aiming line for 0.75 s, then fires a fast shot | Break the line of fire or get close |
| Runner | Races for the base (faster than a player), ignoring players unless one blocks it. In the campaign from level 14 | Stand in its way; one hit kills it |
| Rival | A player's figures, driven like a person: dodges, leads its aim, avoids your sights when it cannot shoot, ambushes from forest, picks player or base. At most two alive at once. In the campaign from level 16 | Surprise it, attack while it waits |
| Butcher | Slow, 4 hit points. Crushes brick. Warns, then charges in a straight line and runs a player over; walks faster on its last hit point. One alive at once. In the campaign from level 15 | Step aside so it hits steel, water, the base or the border and is stunned |

A player fully inside forest is invisible to enemies farther than 4 cells, except for 1 s after firing.

### Run and progression

**FR-9 — Campaign.** 18 hand-made levels in a fixed order, with growing difficulty and all terrain types in use by level 4. No enemy appears fewer than 24 moves (ignoring walls) from the base. Level 1 can be won by a first-time player and teaches moving, shooting and defending the base.

**FR-10 — Upgrades.** After winning levels 1 to 17, each player picks 1 of 3 upgrades. The offer is random (seeded), contains no duplicates and leaves out upgrades already at their maximum, so a late offer may hold fewer than 3. There are 16 stacks in all: with none left, the next level starts at once.

| Id | Max stacks | Effect per stack |
|---|---|---|
| `ricochet` | 2 | +1 bounce: on steel or the border, the projectile turns 90° towards the side of the nearest enemy |
| `tripleShot` | 1 | Fires three parallel projectiles; all three on one tank do twice the damage of one |
| `piercing` | 2 | Passes through +1 brick strip or enemy |
| `explosive` | 2 | Impacts damage enemies and bricks within 48 px (80 px with 2 stacks) |
| `rapidFire` | 3 | Shorter cooldown and +1 live volley |
| `engine` | 2 | +0.5 px/step of speed |
| `armor` | 2 | +1 maximum hit point |
| `shield` | 2 | Absorbs one hit, then recharges in 15 s (10 s with 2 stacks) |

Upgrades combine: a triple, explosive, ricocheting shot must work.

**FR-11 — Score.** Raider 100, hunter 200, sniper 250, runner 200, rival 500, butcher 600; winning a level gives 500 plus 250 per remaining base hit point. The best score is kept on the device.

**FR-12 — Retry and end of run.** On losing a level the players can retry it, keeping their upgrades and restoring the reserve, but the score goes back to 0; or quit to the title. Winning level 18 shows the victory screen with score, time and the upgrades of each player.

**FR-13 — Autosave.** The run is saved on the device at the start of every level. "Continue" on the title screen resumes at the start of that level. The save is removed on victory or when a new run starts. There is no mid-level save.

### Players, controls and interface

**FR-14 — Local co-op.** Two players on the same screen, without friendly fire. Each has a distinct colour **and** a distinct marking, and picks their own upgrades.

**FR-15 — Input devices.**

| Device | Move | Fire / confirm | Back | Pause |
|---|---|---|---|---|
| Keyboard left | `W A S D` | `Space` | `Escape` | `Escape` |
| Keyboard right | Arrows | `Enter` | `Escape` | `Escape` |
| Gamepad | D-pad or left stick | Bottom face button or right trigger; while playing, also the right face button | Right face button (menus) | Start |
| Touch screen | Direction pad on the left | Round button on the right, held to keep firing | — | Button above the fire button |

- Keys are positional (`KeyboardEvent.code`).
- One-player games accept every device at once. Two-player games start with a join screen: each player presses fire on the device they want; two gamepads with no keyboard must work.
- Losing a player's gamepad pauses the game until it or another device rejoins.
- On a touch device (the main pointer is coarse) the game draws its own controls beside the field while a level runs, and menus and upgrade cards are tapped. It plays with one player: the title screen offers no second player and no editor, and a shared level offers Play and Cancel. A keyboard or gamepad attached to it keeps working.

**FR-16 — Screens.** Title, join (two players), level intro, game with HUD, pause, upgrade choice, level lost, victory, settings, credits. All of them can be operated with keyboard alone and with a gamepad alone. The game pauses when the tab loses focus.

**FR-17 — Settings.** Sound volume (0–100 %), language, screen shake on/off, full screen. They persist on the device.

**FR-18 — Languages.** Interface in English and Spanish. The first visit uses the browser language (Spanish if it starts with `es`, English otherwise).

**FR-19 — Feedback.** Every shot, impact, destruction, spawn, base hit, shield hit, upgrade, win and loss has a sound and a visual effect. All sounds are synthesised at run time (ZzFX).

### Levels, editor and sharing

**FR-20 — Levels as data.** Every level is a JSON document in a versioned format (§7.1). Campaign levels, editor levels and shared levels use the same format and the same validator.

**FR-21 — Editor.** Paint the 5 terrains (brush of 1 or 2 cells), place the base, 2 player spawns and 1–6 enemy spawns, undo/redo (100 steps), clear, and start from an empty field or a copy of a campaign level. Mouse for the field; keyboard shortcuts for the tools.

**FR-22 — Level settings.** Name, number of enemies of each type (0–20 each, 1–40 in total), maximum alive (1–8) and spawn pace (slow, normal, fast).

**FR-23 — Validation.** The editor shows problems live, in plain words and located on the field. **Errors** prevent playing and sharing; **warnings** do not (§7.2).

**FR-24 — Playtest.** One click plays the level being edited, with one or two players; leaving returns to the editor with the document and the undo history intact.

**FR-25 — Library.** Up to 50 levels saved on the device: save, open, rename, duplicate, delete (with confirmation) and play.

**FR-26 — Share by link.** "Copy link" produces a URL holding the whole level in its fragment (`#map=…`). Opening it shows a preview with the name, the field and the enemies, and offers Play, Edit a copy or Cancel. Nothing starts or is saved without a click. Invalid links show a clear error and lead to the title screen.

## 4. Non-functional requirements

**NFR-1 — Determinism.** The same level, players, seed and inputs give exactly the same world on every step, in Node, Chromium and Firefox. `src/core` uses no `Math.random`, `Date`, `performance`, timers or trigonometry.

**NFR-2 — Layering.** `src/core` is pure TypeScript with no Phaser, DOM or storage. Enforced by ESLint and by compiling it without the `DOM` library.

**NFR-3 — Performance.** 60 fps at 1080p on an integrated GPU. 3,600 steps with 2 players and 9 enemies simulate in under 3 s in Node. Initial JavaScript ≤ 600 KB gzip.

**NFR-4 — Privacy.** No request to another origin, no cookies, no telemetry. The production page carries a CSP with `default-src 'self'` and no `unsafe-eval` or script `unsafe-inline`.

**NFR-5 — Untrusted input.** Shared links and stored data are untrusted: size limits before and during decompression, full schema validation, unknown fields rejected, names shown only as text. No input can crash or freeze the page.

**NFR-6 — Compatibility.** Current desktop Chromium and Firefox are tested; Safari is best effort. Minimum window 1024×640; below that a notice asks for a bigger one. Touch devices have no minimum: held sideways they are playable, held upright a notice asks to turn them and a running level pauses. Phones are tested only as emulated by Chromium.

**NFR-7 — Accessibility.** Menus use semantic HTML with visible focus and WCAG AA contrast, with no serious axe violations. Nothing is told by colour alone. `prefers-reduced-motion` disables shake and flashes by default. Nothing flashes more than 3 times per second.

**NFR-8 — Hosting.** Static files under a sub-path (`/<repository>/`). Storage keys start with `tankforge.` because GitHub Pages shares one origin among all projects of a user.

**NFR-9 — Licences.** MIT for the code. Runtime dependencies only MIT, ISC, BSD, Apache-2.0 or 0BSD. Art: CC0 or original, with its origin recorded in `public/assets/LICENSES.md`.

**NFR-10 — Maintainability.** TypeScript `strict`; zero lint warnings; line coverage of `src/core` and `src/editor/model` ≥ 90 %. Every balance number lives in `src/core/balance.ts`.

## 5. Stack and commands

| Component | Version |
|---|---|
| Node.js | ≥ 22.12 (developed on 26) |
| TypeScript | 6.0.x (**not** 7: `typescript-eslint` 8.75 requires `< 6.1`) |
| Phaser | 4.3.x (**Phaser 4**: check its API in `node_modules/phaser/types` and `node_modules/phaser/skills`, not from memory of Phaser 3) |
| Vite | 8.4.x |
| Vitest + coverage-v8 | 5.1.x |
| jsdom | 31.x (DOM unit tests only) |
| Playwright + axe | 1.66.0 exact / 4.14.x |
| ESLint + typescript-eslint | 10.x / 8.75.x |
| Prettier | 3.10.x |
| ZzFX | 1.4.x |

Runtime dependencies: `phaser` and `zzfx`, nothing else.

The same commands work on Windows, Linux and macOS:

| Purpose | Command |
|---|---|
| Install | `npm ci` |
| Dev server | `npm run dev` |
| Full unit suite | `npm test` (`vitest run`) |
| Coverage with thresholds | `npm run test:coverage` |
| Slow simulations | `npm run test:slow` (`*.slow.test.ts`) |
| Type check | `npm run typecheck` |
| Lint and format check | `npm run lint` |
| Production build | `npm run build` (to `dist/`) |
| E2E | `npm run e2e` (builds in `e2e` mode to `dist-e2e/`, then runs Playwright) |
| Budget and licences | `npm run check:release` |
| Campaign simulation | `npm run sim:campaign` (from P2.S10) |

## 6. Architecture

### 6.1 Principle

The simulation is a pure function of state and input. Everything else observes it.

```
input devices ─► PlayerInput[] ─► core.step(world) ─► SimEvent[] ─► renderer (Phaser)
                                        │                       ├─► audio (ZzFX)
                                        └── world (read only) ──┴─► HUD (DOM)
```

Phaser only draws the field: no Phaser physics, input, audio or text. Menus and HUD are HTML over the canvas, so they are accessible, translatable and testable.

### 6.2 Source layout

```
src/
  core/                 pure TypeScript (NFR-2)
    balance.ts          every balance number
    geometry.ts  rng.ts  fixed-step.ts
    level/              types.ts  validate.ts  reachability.ts
    sim/                world.ts  step.ts  movement.ts  projectiles.ts  combat.ts
                        spawner.ts  events.ts  hash.ts
    ai/                 view.ts  navigation.ts  raider.ts  hunter.ts  sniper.ts  index.ts
    upgrades/           catalog.ts  stats.ts  offer.ts
    run/                run.ts  score.ts
    share/              codec.ts
  input/                keyboard.ts  gamepad.ts  touch.ts  devices.ts
  render/               field-scene.ts  textures.ts  tank-view.ts  effects.ts
  audio/                sfx.ts
  ui/                   screen-manager.ts  focus.ts  hud.ts  screens/*.ts  styles.css
  editor/               model/ (pure)   view/ (DOM + Phaser)
  platform/             storage.ts  settings.ts
  i18n/                 index.ts  en.ts  es.ts
  levels/               campaign/01.json … 18.json   index.ts
  app/                  config.ts (product name, repository URL)  session.ts  e2e-hook.ts
  main.ts
tests/support/          builders, test levels, bot
e2e/                    Playwright specs
```

Unit tests sit next to the code as `*.test.ts`; E2E tests are `e2e/*.spec.ts`.

Dependency rules, enforced by ESLint `no-restricted-imports`:
- `core` imports only `core`.
- `editor/model` imports only `core` and itself.
- `render` is the only folder, with `editor/view`, that imports `phaser`.
- `input`, `audio`, `platform` and `i18n` import neither `render` nor `ui`.

### 6.3 Core API

Signatures are binding; fields may be added.

```ts
type Direction = 'up' | 'down' | 'left' | 'right';
interface PlayerInput { move: Direction | null; fire: boolean }          // fire = held
interface PlayerSetup { upgrades: readonly UpgradeId[] }                  // repeated id = stacks

interface WorldConfig { level: Level; players: readonly PlayerSetup[]; seed: number; reserve: number }
function createWorld(config: WorldConfig): World;
function step(world: World, inputs: readonly PlayerInput[]): readonly SimEvent[];  // mutates world
function hashWorld(world: World): string;                                  // determinism tests

interface World {
  stepCount: number;
  status: 'playing' | 'won' | 'lost';
  terrain: Uint8Array;            // 36*20, row-major
  base: { cell: Cell; hp: number };
  tanks: Tank[];  projectiles: Projectile[];
  reserve: number;  rosterLeft: number;
  // plus spawner and RNG state
}

interface TankCommand { move: Direction | null; fire: boolean }
type EnemyBrain = (self: Tank, view: AiView, rng: Rng) => TankCommand;    // writes only to self.memory
```

`SimEvent` is a discriminated union on `type`: `tankFired`, `projectileHit`, `projectileRicocheted`, `explosion`, `cellDestroyed`, `tankDamaged`, `shieldAbsorbed`, `tankDestroyed`, `spawnAnnounced`, `tankSpawned`, `sniperAiming`, `baseDamaged`, `levelWon`, `levelLost`. Every event carries a position in pixels and the ids needed to draw it.

### 6.4 Step order and movement

`step` always does, in this order:
1. Advance timers (cooldown, shield, invulnerability, respawn, spawner).
2. Spawn announced tanks.
3. Ask each enemy brain for its command, by ascending tank id.
4. Move tanks: players first by index, then enemies by id.
5. Fire.
6. Move projectiles and resolve impacts (§6.5).
7. Evaluate win and loss.

Movement rules:
- Positions are pixels of the top-left corner. All speeds are multiples of 1/16 px, so arithmetic is exact.
- Hitboxes are half-open (`[x, x+64)`): a tank fits exactly in a 2-cell corridor.
- A tank moves `min(speed, free distance)`.
- **Cornering assist:** when moving along one axis, if the offset on the other axis is not a multiple of 32, it slides up to 4 px/step towards the nearest cell line whose corridor ahead is free. If neither is free, it goes to the nearest. While the way ahead is blocked by the misalignment, only the slide happens.

### 6.5 Projectiles and impacts

- 8×8 px, born centred on the front edge of the tank. They advance in sub-steps of at most 4 px, so nothing is crossed without being noticed.
- All projectiles advance in lockstep, sub-step by sub-step and by ascending id.
- **Brick impact strip:** 64 px wide, perpendicular to the direction, 1 cell deep, centred on the line of the volley (the centre of the tank that fired; after a ricochet, the projectile itself). Every brick overlapping it by 8 px or more is destroyed. If the strip also holds steel, the bricks go and the projectile counts as having hit steel.
- **Order of effects at each impact:** 1) direct damage; 2) `explosive` blast, centred on the impact; 3) if the target was brick or an enemy and `piercing` is left, spend 1 and continue; 4) if it was steel or the border and `ricochet` is left, spend 1 and turn; 5) otherwise the projectile disappears.
- **Ricochet direction:** 90° towards the side where the nearest living enemy is. On a tie, or with no enemies, clockwise. If that side is blocked right away, the opposite one; if both are, the projectile disappears.
- `tripleShot`: one projectile down the centre line and one either side at ±12 px, so the middle one can stop an enemy shot head on. They count as one volley until all disappear. The first of them to damage a tank takes 1 hit point and each further one 0.5 (blasts included), so a volley takes at most 2. All share the same impact strip and only two of them destroy brick: the third is stopped by the next strip, without blast or pierce.
- The blast affects bricks whose centre is inside the radius, and enemies whose hitbox touches it. It never affects players, the base or steel.

### 6.6 Enemy AI

- Brains decide only at cell-aligned positions, or when blocked.
- **Navigation:** Dijkstra distance field towards a goal, over the 35×19 positions of a 2×2 tank. Each move costs 1, plus 6 per brick cell to break. Steel, water and the border block. Recomputed when terrain changes or the goal moves to another cell, at most once every 15 steps per goal.
- **Stuck rule:** an enemy that has not moved for 30 steps while wanting to takes a random free direction for 30–60 steps.
- Enemies fire when the first thing ahead is a brick on their route, the base or a visible player. They never fire at steel.
- Enemies only use `AiView`, which applies the forest rule; they never read player positions directly.

### 6.7 Initial balance

It lives in `balance.ts` and may be tuned in P1.S10 and P2.S11.

| | Player | Raider | Hunter | Sniper |
|---|---|---|---|---|
| Speed (px/step) | 2.5 | 1.5 | 2.0 | 1.25 |
| Hit points | 1 | 1 | 2 | 1 |
| Projectile speed (px/step) | 8 | 6 | 6 | 12 |
| Cooldown (steps) | 24 | 75 | 60 | 120 |
| Live volleys | 2 | 1 | 1 | 1 |

`rapidFire` cooldowns by stack: 24 → 19 → 15 → 12. Sniper: preferred distance 6–14 cells; retreats under 5.

### 6.8 Run time

- `FixedStepLoop` accumulates frame time and runs whole steps, at most 5 per frame; the rest is dropped (the game slows down instead of jumping). The renderer interpolates between the last two positions.
- `GameSession` (`src/app/session.ts`) owns a world, reads the devices, calls `step`, and hands events to renderer, audio and HUD. Campaign, playtest and shared levels all use it.
- `e2e-hook.ts` exposes `window.__tankforge` (state, seed, advance N steps) **only** in builds with `--mode e2e`. `npm run check:release` fails if the string `__tankforge` is in `dist/`.

## 7. Data

### 7.1 Level format, version 1

```json
{
  "format": "tankforge-level",
  "version": 1,
  "name": "Crossroads",
  "terrain": ["....BB....", "20 strings of 36 characters"],
  "base": { "x": 30, "y": 9 },
  "playerSpawns": [{ "x": 27, "y": 6 }, { "x": 27, "y": 12 }],
  "enemySpawns": [{ "x": 0, "y": 0 }],
  "roster": ["raider", "raider", "hunter"],
  "maxAlive": 4,
  "spawnIntervalSteps": 150
}
```

- Coordinates are the top-left cell of a 2×2 area.
- Names: 1–40 characters, trimmed, without control or bidirectional-override characters.
- `spawnIntervalSteps`: 30–600. Editor paces: slow 240, normal 150, fast 75.
- A future version adds a migration `vN → vN+1`; version 1 documents must always open.

### 7.2 Validation

`validateLevel(input: unknown)` returns either the level with its warnings, or a list of problems with a code, a severity and an optional cell.

| Code | Severity | Condition |
|---|---|---|
| `schema` | error | Wrong type, missing or unknown field, out-of-range value |
| `overlap` | error | Base or spawns overlap each other |
| `blockedSpawn` | error | Base or spawn on anything but empty or forest (the base: empty only) |
| `outOfField` | error | A 2×2 area leaves the field |
| `emptyRoster` | error | No enemies |
| `unreachableBase` | error | An enemy spawn has no route to the base, counting bricks as passable |
| `isolatedPlayer` | warning | A player spawn has no route to any enemy spawn |
| `exposedBase` | warning | An enemy spawn has a clear line of fire to the base |

### 7.3 Shared link

`#map=1.<payload>`, where `payload` is base64url (no padding) of raw DEFLATE of the minified JSON, using the browser's `CompressionStream`.

Decoding: reject more than 8,192 characters → base64url → decompress, aborting past 65,536 bytes → `JSON.parse` → `validateLevel`. Every failure returns a typed error (`tooLarge`, `corrupt`, `unsupportedVersion`, `invalidLevel`); the decoder never throws.

### 7.4 Local storage

| Key | Content |
|---|---|
| `tankforge.settings` | Settings (FR-17) |
| `tankforge.run` | Saved run: version, seed, level, reserve, score, elapsed steps, upgrades per player |
| `tankforge.best` | Best score |
| `tankforge.levels` | Library (FR-25) |

Every value carries a `version`. Missing, corrupt or unknown values are treated as absent. If storage is unavailable or full the game keeps working and says that it could not save.

## 8. Test strategy

| Level | What | Tool and location | When | Command |
|---|---|---|---|---|
| Unit | One module; DOM modules with jsdom | Vitest, `src/**/*.test.ts` | After every subtask, the full suite | `npm test` |
| Integration | Whole levels simulated in Node: AI, combat, spawner and run together | Vitest, `src/**/*.int.test.ts` | Same, they are fast | `npm test` |
| Slow simulation | Win rates of the campaign with a bot (from P2.S11) | Vitest, `*.slow.test.ts` | Phase gates | `npm run test:slow` |
| E2E | The built game in Chromium and Firefox | Playwright, `e2e/*.spec.ts` | Phase gates | `npm run e2e` |
| Regression | Everything above, plus golden runs (from P2.S13) | Vitest, `tests/golden/` | Every gate and the final one | gate commands in `orchestrator.json` |

Rules:
- **Non-regression:** the full unit suite runs after every subtask, and each gate runs the tests of **all** phases so far.
- **Bugs:** every bug fixed gets a test, written first, that fails without the fix.
- **Golden files:** changing an approved one requires a `DECISIONS.md` entry explaining why the new result is right.
- **Determinism:** fixed seeds and a fake clock; no test depends on real time, order or network. E2E tests advance the game through `window.__tankforge`, never with sleeps.
- **Flaky tests:** never skipped or silently retried (Playwright `retries: 0`). Fix it, or mark the subtask `BLOCKED`.
- **Test integrity:** tests are never deleted, skipped or weakened to get a green build.
- **What tests cannot tell:** whether it is fun. The user plays at the end of P1 and P2 (DECISIONS #13).

### Traceability

| Requirement | Subtasks | Main tests |
|---|---|---|
| FR-1 | P1.S3 | `movement.test.ts` |
| FR-2 | P1.S4, P2.S2 | `projectiles.test.ts`, `projectile-upgrades.test.ts` |
| FR-3 | P1.S3, P1.S4, P1.S8, P2.S3 | `movement.test.ts`, `projectiles.test.ts`, `view.test.ts` |
| FR-4 | P1.S4, P1.S8, P1.S9 | `combat.test.ts`, `hud.test.ts`, `field.spec.ts` |
| FR-5 | P1.S5 | `outcome.test.ts` |
| FR-6 | P1.S5, P2.S5 | `outcome.test.ts`, `run.test.ts` |
| FR-7 | P1.S5 | `spawner.test.ts` |
| FR-8 | P1.S6, P2.S3, P2.S4 | `raider.test.ts`, `hunter.test.ts`, `sniper.test.ts`, `view.test.ts` |
| FR-9 | P2.S10, P2.S11 | `campaign.int.test.ts`, `campaign.slow.test.ts` |
| FR-10 | P2.S1, P2.S2, P2.S9 | `offer.test.ts`, `stats.test.ts`, `projectile-upgrades.test.ts`, `campaign.spec.ts` |
| FR-11 | P2.S5 | `score.test.ts` |
| FR-12 | P2.S5, P2.S9 | `run.test.ts`, `campaign.spec.ts` |
| FR-13 | P2.S6, P2.S9 | `run-store.test.ts`, `campaign.spec.ts` |
| FR-14 | P2.S8, P2.S9 | `coop.int.test.ts`, `coop.spec.ts` |
| FR-15 | P1.S7, P2.S8 | `keyboard.test.ts`, `gamepad.test.ts`, `devices.test.ts`, `coop.spec.ts` |
| FR-16 | P1.S9, P2.S7, P2.S9 | `focus.test.ts`, `menus.spec.ts` |
| FR-17 | P2.S6, P2.S7 | `settings.test.ts`, `menus.spec.ts` |
| FR-18 | P1.S9, P2.S7 | `i18n.test.ts`, `menus.spec.ts` |
| FR-19 | P1.S10, P2.S13 | `sfx.test.ts`, `effects.test.ts` |
| FR-20 | P1.S2, P2.S10 | `validate.test.ts`, `campaign.int.test.ts` |
| FR-21 | P3.S1, P3.S3, P3.S8 | `document.test.ts`, `editor.spec.ts` |
| FR-22 | P3.S1, P3.S4 | `document.test.ts`, `editor.spec.ts` |
| FR-23 | P2.S10, P3.S4 | `reachability.test.ts`, `editor.spec.ts` |
| FR-24 | P3.S5 | `editor-playtest.spec.ts` |
| FR-25 | P3.S6 | `library.test.ts`, `library.spec.ts` |
| FR-26 | P3.S2, P3.S7, P3.S8 | `codec.test.ts`, `share.spec.ts` |
| NFR-1 | P1.S1, P1.S5, P2.S13 | `determinism.int.test.ts`, `golden.int.test.ts` |
| NFR-2 | P0.S1 | `layering.test.ts`, lint, type check |
| NFR-3 | P0.S3, P2.S13 | `performance.int.test.ts`, `check:release` |
| NFR-4 | P0.S2 | `smoke.spec.ts` |
| NFR-5 | P1.S2, P2.S6, P3.S2, P3.S6, P3.S7 | `validate.test.ts`, `storage.test.ts`, `codec.test.ts`, `library.test.ts`, `share.spec.ts` |
| NFR-6 | P0.S2, P2.S7 | Both Playwright projects, `menus.spec.ts` |
| NFR-7 | P1.S10, P2.S7, P2.S13, P3.S8 | `a11y.spec.ts`, `effects.test.ts` |
| NFR-8 | P0.S2, P0.S3, P2.S6 | `smoke.spec.ts` (served under a sub-path), `storage.test.ts` |
| NFR-9 | P0.S1, P0.S3, P2.S12 | `check:release` |
| NFR-10 | P0.S1 | `test:coverage`, lint |

## 9. Overridden defaults

| Default | Here | Reason |
|---|---|---|
| Angular front end | TypeScript + Phaser, menus in plain HTML | It is a game; a UI framework adds weight and no value (DECISIONS #3) |
| Java / Maven | Not applicable | No backend |
| All text in i18n files | Kept, with `en` and `es` | — |
