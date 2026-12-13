# TankForge — Plan

## Model matrix

| Tier | Use for |
|---|---|
| T1 | Simulation rules, AI with many interacting parts, parsing of untrusted data |
| T2 | Standard features: screens, devices, rendering, editor tools |
| T3 | Configuration, CI and documentation following an existing pattern |

Single source of truth for models (checked against the user's accounts, DECISIONS #16):

```yaml
model_matrix:
  T1:
    claude-code: claude-opus-5-5
    codex: gpt-6.2-astra
    gemini: gemini-4-hydrogen
  T2:
    claude-code: claude-sonnet-5-5
    codex: gpt-6.2-sol
    gemini: gemini-3.8-flash
  T3:
    claude-code: claude-haiku-5-5
    codex: gpt-6-luna
    gemini: gemini-3.5-flash-lite
```

| Effort | Claude Code (`--effort`) | Codex (`model_reasoning_effort`) | Gemini CLI |
|---|---|---|---|
| low | low | low | set in Gemini settings (no per-run flag) |
| medium | medium | medium | ″ |
| high | high | high | ″ |
| max | max | xhigh | ″ |

## Conventions for every subtask

- Test names are written `file › test name`. Unit tests sit next to the code (`src/**/*.test.ts`); whole-level simulations are `*.int.test.ts`; the ones that take more than 5 s are `*.slow.test.ts` (run at the gates); E2E tests are `e2e/*.spec.ts`.
- Reuse the builders in `tests/support/` (`aLevel()`, `aWorld()`, `run(world, inputs, steps)`), created in P1.S2 and P1.S3. Extend them instead of writing big literals.
- Every balance number goes in `src/core/balance.ts`. Tests of rules read the numbers from there, so tuning does not break them.
- Every visible text exists in `en.ts` and `es.ts`.
- `parallelizable_with` is informative: the orchestrator runs one subtask at a time.

## Phases overview

| Phase | Result | What the user does at the end |
|---|---|---|
| P0 — Scaffolding | Project that builds, with every test level and CI running | — |
| P1 — Prototype | One playable level with one enemy type, sound and effects | **Plays it.** If it is not fun, adjust before P2 (DECISIONS #13) |
| P2 — MVP | Campaign of 8 levels, upgrades, 3 enemies, co-op, autosave | Plays it and publishes it |
| P3 — Editor | Level editor, library and sharing by link | Publishes the final version |

---

## P0 — Scaffolding

**Goal:** a project that builds, with unit tests, lint, E2E, CI and release checks running.

**Exit criteria:** on a clean clone, `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run e2e` and `npm run check:release` all pass.

**Phase-level tests:** `e2e/smoke.spec.ts` in Chromium and Firefox.

```mermaid
graph TD
  P0.S1
  P0.S1 --> P0.S2
  P0.S2 --> P0.S3
```

#### P0.S1 — Workspace, layering and unit-test harness

```yaml
id: P0.S1
requirements: [NFR-2, NFR-9, NFR-10]
depends_on: []
parallelizable_with: []
tier: T2
effort: medium
```

**Goal:** create the Vite + TypeScript project with strict rules, so later subtasks cannot break the architecture unnoticed.

**Scope:** in: `package.json` (`"type": "module"`, `engines`, exact or tilde versions from SPEC §5), `tsconfig` files, Vite, Vitest with coverage thresholds, ESLint flat config, Prettier, `.editorconfig`, `.gitattributes` (`* text=auto eol=lf`), `LICENSE` (MIT), short `README.md`, `src/app/config.ts`, the folders of SPEC §6.2 that this subtask needs. Out: Phaser, Playwright, CI.
**Files likely touched:** root configuration files, `src/app/config.ts`, `src/core/`, `tests/layering.test.ts`.

**Implementation notes:**
- Keep the existing `docs/`, `tools/`, `assets-src/`, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `orchestrator.json` and `.gitignore` (add to `.gitignore` if needed). Do not use a generator that empties the folder.
- Two type-check projects: `tsconfig.core.json` covers `src/core` with `lib: ["ES2024"]` and no DOM types; `tsconfig.json` covers the rest. `npm run typecheck` runs both. The share codec needs a few web types (`CompressionStream`, `TextEncoder`, `atob`): declare just those in `src/core/web-globals.d.ts`.
- TypeScript 6.0.x, not 7 (DECISIONS #3).
- ESLint: `typescript-eslint` strict type-checked, `no-restricted-imports` per folder (SPEC §6.2) and, in `src/core`, `no-restricted-globals`/`no-restricted-properties` for `Math.random`, `Date`, `performance`, `setTimeout`, `setInterval` and the trigonometric functions. `npm run lint` uses `--max-warnings 0` and also runs `prettier --check`.
- Exclude `docs/`, `tools/`, `assets-src/`, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md` and `orchestrator.json` from ESLint and Prettier: you may not reformat them.
- Vitest includes `{src,tests,scripts}/**/*.test.ts`. `*.slow.test.ts` files are left out of `npm test` and run with `npm run test:slow`, which passes when there are none yet.
- Vitest: `node` environment by default; DOM tests opt in with `// @vitest-environment jsdom`. Coverage ≥ 90 % of lines for `src/core` and `src/editor/model`, configured so that missing folders do not fail.

**Tests:**
- Unit: `config.test.ts › exposes the product name` — `TankForge`.
- Unit: `tests/layering.test.ts › rejects forbidden imports and globals in core` — runs the ESLint API on in-memory snippets (`import 'phaser'`, `Math.random()`, `Date.now()`) as if they were in `src/core`, and expects errors.
- Unit: `tests/layering.test.ts › accepts clean core code`.

**Acceptance criteria:**
- [ ] `npm ci && npm run lint && npm run typecheck && npm test && npm run test:coverage && npm run test:slow && npm run build` pass.
- [ ] Using `document` inside `src/core` makes `npm run typecheck` fail (checked, then removed).

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P0.S2 — Phaser canvas, E2E harness and CSP

```yaml
id: P0.S2
requirements: [NFR-4, NFR-6, NFR-8]
depends_on: [P0.S1]
parallelizable_with: []
tier: T2
effort: high
```

**Goal:** show an empty field with Phaser 4 and prove, in two real browsers, that the production page renders with its styles under the CSP and from a sub-path.

**Scope:** in: `phaser` 4.3, `index.html`, `src/main.ts`, an empty `src/render/field-scene.ts` (1152×640, flat background), base `styles.css`, CSP, Playwright with Chromium and Firefox, `src/app/e2e-hook.ts` (exposes only `{ ready: true }` for now). Out: any game logic.
**Files likely touched:** `index.html`, `vite.config.ts`, `playwright.config.ts`, `e2e/smoke.spec.ts`, `e2e/support/page.ts`.

**Implementation notes:**
- Read Phaser 4's types and the guides in `node_modules/phaser/skills`. Turn off what is not used: physics, Phaser's input and Phaser's audio.
- Layout: `#app` keeps a 1152×720 proportion (80 px HUD bar + 640 px field) scaled to the window; HTML screens go in `#ui`, over the canvas.
- Vite `base: './'`. The CSP is a `<meta>` added **only in builds** by a small Vite plugin: `default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'`. If Phaser needs something more, add the minimum and log it in `DECISIONS.md`; never `unsafe-eval` or script `unsafe-inline`.
- `npm run e2e` = `vite build --mode e2e --outDir dist-e2e` + `playwright test`. A small Node static server (no dependency) serves `dist-e2e` under `/tankforge/`, to reproduce GitHub Pages. `retries: 0`.
- `e2e/support/page.ts` extends Playwright's `test` with a fixture that fails any test on CSP violations, page errors, console errors or requests to another origin.
- Playwright is pinned to exactly 1.66.0: its browsers are already installed on the user's machine. Headless WebGL in Chromium may need `--use-angle=swiftshader`; in Firefox, the `webgl.force-enabled` preference.

**Tests:**
- E2E: `smoke.spec.ts › renders a styled page with a canvas` — computed body background comes from the stylesheet; the canvas has the right proportion.
- E2E: `smoke.spec.ts › runs under the CSP without violations or external requests`.
- E2E: `smoke.spec.ts › works from a sub-path`.
- Unit: `csp.test.ts › builds a policy without unsafe script sources`.

**Acceptance criteria:**
- [ ] `npm run e2e` passes in Chromium and Firefox.
- [ ] An inline `<script>` added to the built page makes the CSP test fail (checked, then reverted).
- [ ] A screenshot of the page was looked at, or its pixels checked: the field is visible, not black.

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P0.S3 — CI, publishing workflow and release checks

```yaml
id: P0.S3
requirements: [NFR-3, NFR-8, NFR-9]
depends_on: [P0.S2]
parallelizable_with: []
tier: T3
effort: low
```

**Goal:** check every push automatically and leave publishing ready for the user to start.

**Scope:** in: `.github/workflows/ci.yml`, `.github/workflows/pages.yml`, `scripts/check-release.mjs`, `public/assets/LICENSES.md`. Out: actually publishing, or any GitHub setting.
**Files likely touched:** those, and `package.json`.

**Implementation notes:**
- `ci.yml`: on push and pull request; Node 22 and `npm ci`, lint, type check, `test:coverage`, `test:slow`, build, `npx playwright install --with-deps chromium firefox`, E2E, `check:release`.
- `pages.yml`: only `workflow_dispatch`; same checks, then the official Pages actions. `permissions` limited to what each job needs.
- `check-release.mjs`, plain Node with no dependencies, exporting its functions so they can be tested. It fails if: the initial JavaScript in `dist/` is over 600 KB gzip; `dist/` contains `__tankforge`; a production dependency has a licence outside NFR-9; a file in `public/assets/` is missing from `LICENSES.md`.

**Tests:**
- Unit: `scripts/check-release.test.ts › fails when the bundle is over budget`.
- Unit: `scripts/check-release.test.ts › fails when the E2E hook is in the bundle`.
- Unit: `scripts/check-release.test.ts › fails on a licence that is not allowed`.
- Unit: `scripts/check-release.test.ts › fails on an asset without a recorded licence`.

**Acceptance criteria:**
- [ ] `npm run build && npm run check:release` pass.
- [ ] No workflow publishes on push.

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

---

## P1 — Prototype

**Goal:** one level that is fun to play: one player, raiders, bricks, steel, water and forest, with sound and effects.

**Exit criteria:** the level can be won and lost in a real browser with keyboard or gamepad; the same seed and inputs always give the same result.

**Phase-level tests:** `e2e/prototype.spec.ts`, plus those of P0.

**Then the user plays it** before starting P2 (DECISIONS #13).

```mermaid
graph TD
  P1.S1
  P1.S1 --> P1.S2
  P1.S2 --> P1.S3
  P1.S3 --> P1.S4
  P1.S4 --> P1.S5
  P1.S5 --> P1.S6
  P1.S1 --> P1.S7
  P1.S5 --> P1.S8
  P1.S6 --> P1.S9
  P1.S7 --> P1.S9
  P1.S8 --> P1.S9
  P1.S9 --> P1.S10
```

#### P1.S1 — Geometry, random generator and fixed-step loop

```yaml
id: P1.S1
requirements: [NFR-1]
depends_on: [P0.S1]
parallelizable_with: []
tier: T2
effort: medium
```

**Goal:** the deterministic foundations used by everything else.

**Scope:** in: `geometry.ts` (directions, cells ↔ pixels, half-open rectangles, overlap), `rng.ts`, `fixed-step.ts`. Out: tanks, levels.
**Files likely touched:** `src/core/geometry.ts`, `src/core/rng.ts`, `src/core/fixed-step.ts` and their tests.

**Implementation notes:**
- `Rng`: 32-bit integer algorithm (for example `sfc32`) whose state is plain data inside the world. API: `nextUint32`, `int(maxExclusive)`, `chance(numerator, denominator)`, `pick`, `fork(label)`.
- `FixedStepLoop.advance(elapsedMs)` returns `{ steps, alpha }`. It receives the elapsed time, never reads a clock. At most 5 steps; the rest is dropped.

**Tests:**
- Unit: `geometry.test.ts › treats touching rectangles as not overlapping`.
- Unit: `geometry.test.ts › converts between cells and pixels`.
- Unit: `rng.test.ts › repeats the same sequence for the same seed` — against recorded literal values.
- Unit: `rng.test.ts › continues identically after copying its state`.
- Unit: `rng.test.ts › forks independent sequences by label`.
- Unit: `fixed-step.test.ts › runs 60 steps for one second in uneven frames`.
- Unit: `fixed-step.test.ts › drops time beyond five steps`.

**Acceptance criteria:**
- [ ] No use of `Math.random`, `Date` or `performance` (lint).
- [ ] `int()` is free of modulo bias, or the code documents why it does not matter.

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P1.S2 — Level format and validation

```yaml
id: P1.S2
requirements: [FR-20, NFR-5]
depends_on: [P1.S1]
parallelizable_with: []
tier: T2
effort: medium
```

**Goal:** define the level format (SPEC §7.1) and a validator that accepts anything and never throws.

**Scope:** in: `level/types.ts`, `level/validate.ts` with every rule of SPEC §7.2 **except** `unreachableBase`, `isolatedPlayer` and `exposedBase` (P2.S10), `src/levels/prototype.json`, `tests/support/level-builder.ts`. Out: editor, links.
**Files likely touched:** those.

**Implementation notes:**
- `validateLevel(input: unknown): { ok: true; level: Level; warnings: Problem[] } | { ok: false; problems: Problem[] }`. Write it by hand, with no schema library. Report every problem found, not just the first.
- Reject unknown fields, non-integer numbers, and names with control or bidirectional-override characters. Only read own properties.
- `prototype.json`: original map with the four terrain types, 2 enemy spawns and 10 raiders. Base away from the bottom centre.

**Tests:**
- Unit: `validate.test.ts › accepts the prototype level`.
- Unit: `validate.test.ts › reports each problem code` — one table-driven case per code.
- Unit: `validate.test.ts › rejects unknown fields and wrong types`.
- Unit: `validate.test.ts › rejects names with control or bidi characters`.
- Unit: `validate.test.ts › never throws` — null, arrays, nested garbage, huge numbers, `__proto__` keys, and 500 seeded random mutations of a valid level.

**Acceptance criteria:**
- [ ] Every code in scope has a test.
- [ ] The result is a new object that shares nothing with the input.

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P1.S3 — World and tank movement

```yaml
id: P1.S3
requirements: [FR-1, FR-3]
depends_on: [P1.S2]
parallelizable_with: []
tier: T1
effort: high
```

**Goal:** create the world and move tanks with precise collisions and cornering assist. It decides how the game feels.

**Scope:** in: `sim/world.ts` (`createWorld`, types of SPEC §6.3), `sim/step.ts` (the order of SPEC §6.4, with the later parts still empty), `sim/movement.ts`, `sim/events.ts`, `sim/hash.ts`, `balance.ts`, `tests/support/world-builder.ts`. Out: shots, spawning, AI.
**Files likely touched:** those.

**Implementation notes:**
- Follow SPEC §6.4 exactly. Solid for tanks: brick, steel, water, border, base and other living tanks.
- `world.tanks` already allows several players and enemies; the tests place them by hand.
- Keep the previous position of each tank, for the renderer to interpolate.

**Tests:**
- Unit: `movement.test.ts › stops flush against each solid terrain` — brick, steel, water and border, in 4 directions.
- Unit: `movement.test.ts › crosses forest and empty cells`.
- Unit: `movement.test.ts › enters a two-cell corridor from up to 16 px off`.
- Unit: `movement.test.ts › slides to the free side when the nearest line is blocked`.
- Unit: `movement.test.ts › does not push or overlap other tanks or the base`.
- Unit: `movement.test.ts › turns in place when the way is blocked`.
- Unit: `movement.test.ts › keeps exact positions at every configured speed`.
- Integration: `movement.int.test.ts › never overlaps solids in 20000 random steps` — 5 seeds, 4 tanks.
- Unit: `hash.test.ts › changes when any part of the world changes`.

**Acceptance criteria:**
- [ ] The random-steps test passes with every seed.
- [ ] `hashWorld` covers the RNG state and every field that influences later steps.

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P1.S4 — Projectiles, destruction and damage

```yaml
id: P1.S4
requirements: [FR-2, FR-3, FR-4]
depends_on: [P1.S3]
parallelizable_with: []
tier: T1
effort: high
```

**Goal:** shooting, brick destruction, and damage to tanks and the base.

**Scope:** in: `sim/projectiles.ts`, `sim/combat.ts`, the `tankFired`, `projectileHit`, `cellDestroyed`, `tankDamaged`, `tankDestroyed` and `baseDamaged` events. Out: upgrades (P2), but structure the impact so the ordered effects of SPEC §6.5 can be added without rewriting it.
**Files likely touched:** those, `sim/step.ts`, `balance.ts`.

**Implementation notes:**
- Follow SPEC §6.5. Projectiles in lockstep, in sub-steps of at most 4 px.
- Two opposing projectiles that touch disappear, including when they would cross within one step.
- A destroyed tank stops being solid in the same step.

**Tests:**
- Unit: `projectiles.test.ts › respects cooldown and live volley limit`.
- Unit: `projectiles.test.ts › destroys a strip of two brick cells`.
- Unit: `projectiles.test.ts › destroys the brick beside steel in the same strip`.
- Unit: `projectiles.test.ts › ignores bricks overlapping the strip by less than 8 px`.
- Unit: `projectiles.test.ts › flies over water and forest`.
- Unit: `projectiles.test.ts › cancels opposing projectiles at any relative offset` — sweeps every initial distance from 1 to 40 px.
- Unit: `projectiles.test.ts › hits a tank touching the muzzle`.
- Unit: `combat.test.ts › ignores friendly fire between players and between enemies`.
- Unit: `combat.test.ts › damages the base only with enemy projectiles`.
- Unit: `combat.test.ts › does not damage an invulnerable tank`.

**Acceptance criteria:**
- [ ] The fastest projectile (12 px/step) does not cross a one-cell wall at any offset (test).
- [ ] A tank can drive through the gap opened by its own shots (test).

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P1.S5 — Enemy spawning, lives and outcome

```yaml
id: P1.S5
requirements: [FR-5, FR-6, FR-7, NFR-1]
depends_on: [P1.S4]
parallelizable_with: [P1.S7]
tier: T2
effort: medium
```

**Goal:** a level that starts, brings enemies in, respawns the player, and ends in win or loss.

**Scope:** in: `sim/spawner.ts`, respawn and invulnerability, `world.status`, the `spawnAnnounced`, `tankSpawned`, `levelWon` and `levelLost` events. Out: enemy brains (enemies stand still for now).
**Files likely touched:** those, `sim/step.ts`, `sim/world.ts`.

**Implementation notes:**
- A spawn point is occupied if any tank overlaps it. The spawn waits; roster order never changes.
- After winning or losing, `step` changes nothing and returns no events.

**Tests:**
- Unit: `spawner.test.ts › spawns in roster order cycling spawn points`.
- Unit: `spawner.test.ts › never exceeds maxAlive, plus one with two players`.
- Unit: `spawner.test.ts › waits while the spawn point is occupied`.
- Unit: `spawner.test.ts › announces each spawn one second before`.
- Unit: `outcome.test.ts › respawns from the shared reserve with invulnerability`.
- Unit: `outcome.test.ts › loses when nobody is alive and the reserve is empty`.
- Unit: `outcome.test.ts › loses when the base falls in the same step as the last enemy`.
- Unit: `outcome.test.ts › stays frozen after the end`.
- Integration: `determinism.int.test.ts › same seed and inputs give the same hash every step` — 3,600 steps, scripted inputs.

**Acceptance criteria:**
- [ ] With two players, one can stay out while the other keeps playing.
- [ ] No spawn ever overlaps a tank.

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P1.S6 — Navigation and raider AI

```yaml
id: P1.S6
requirements: [FR-8]
depends_on: [P1.S5]
parallelizable_with: [P1.S7, P1.S8]
tier: T1
effort: high
```

**Goal:** the navigation shared by all enemies, and the raider, which goes for the base.

**Scope:** in: `ai/navigation.ts`, `ai/view.ts` (without the forest rule, which is P2.S3), `ai/raider.ts`, `ai/index.ts` (type → brain table), the stuck rule. Out: hunter and sniper.
**Files likely touched:** those, `sim/step.ts`.

**Implementation notes:**
- Follow SPEC §6.6. The distance field works on 2×2 positions, with a binary heap or buckets and stable tie-breaking.
- Share fields by goal in a cache inside the world, invalidated by terrain changes. The cache must not affect the result: hashing the world with a fresh or a warm cache gives the same steps.
- Raiders break ties with their own RNG, so two of them do not walk in line.

**Tests:**
- Unit: `navigation.test.ts › prefers a short detour over breaking bricks`.
- Unit: `navigation.test.ts › breaks bricks when the detour is long`.
- Unit: `navigation.test.ts › reports unreachable positions`.
- Unit: `navigation.test.ts › updates after a brick is destroyed`.
- Unit: `raider.test.ts › shoots the brick that blocks its route`.
- Unit: `raider.test.ts › shoots the base when facing it`.
- Unit: `raider.test.ts › does not shoot steel`.
- Unit: `raider.test.ts › gets out of a head-on block with another enemy`.
- Integration: `raider.int.test.ts › destroys an undefended base in under 90 seconds` — prototype level, 10 seeds.

**Acceptance criteria:**
- [ ] With 10 seeds, no raider stays in the same cell for more than 5 s while it has a route.
- [ ] 3,600 steps with 8 raiders run in under 3 s.

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P1.S7 — Keyboard and gamepad input

```yaml
id: P1.S7
requirements: [FR-15]
depends_on: [P1.S1]
parallelizable_with: [P1.S5, P1.S6, P1.S8]
tier: T2
effort: medium
```

**Goal:** turn keyboards and gamepads into `PlayerInput`.

**Scope:** in: `input/keyboard.ts` (left and right layouts), `input/gamepad.ts`, `input/devices.ts` (combines several devices for one player; also gives menu actions `up/down/left/right/confirm/back/pause` as single presses). Out: the join screen and device loss (P2.S8).
**Files likely touched:** those.

**Implementation notes:**
- The last direction pressed wins; when released, the previous one still held comes back. A tap shorter than one step must still count: keep it until it has been read once.
- `preventDefault` only for game keys and only while playing, so the browser and form fields keep working. Release everything on `blur`.
- Gamepad: poll `navigator.getGamepads()` once per frame. Stick dead zone 0.4, and to change axis the new one must exceed the current one by 0.15. If `mapping` is not `standard`, use axes 0/1 and button 0.
- Receive the event target and the gamepad getter as parameters, so they can be faked.

**Tests:**
- Unit: `keyboard.test.ts › gives priority to the last pressed direction`.
- Unit: `keyboard.test.ts › returns to the previous direction on release`.
- Unit: `keyboard.test.ts › keeps a tap shorter than one step`.
- Unit: `keyboard.test.ts › releases everything on blur`.
- Unit: `gamepad.test.ts › applies dead zone and axis hysteresis`.
- Unit: `gamepad.test.ts › reads d-pad, stick and fire buttons`.
- Unit: `gamepad.test.ts › falls back on a non-standard mapping`.
- Unit: `devices.test.ts › emits one menu action per press`.

**Acceptance criteria:**
- [ ] Both keyboard layouts can be read at the same time for different players.
- [ ] Typing in an `<input>` is never intercepted.

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P1.S8 — Field renderer

```yaml
id: P1.S8
requirements: [FR-3, FR-4]
depends_on: [P0.S2, P1.S5]
parallelizable_with: [P1.S6, P1.S7]
tier: T2
effort: high
```

**Goal:** draw any world with Phaser, with smooth movement and code-generated textures.

**Scope:** in: `render/textures.ts` (a texture per key, generated with `Graphics`), `render/field-scene.ts`, `render/tank-view.ts`, projectiles, base with its damage, spawn announcement, invulnerability blinking. Out: particles and shake (P1.S10), final art (P2.S12).
**Files likely touched:** those.

**Implementation notes:**
- `FieldRenderer.render(world, alpha)`: reads the world, never changes it. Interpolate with the previous position; no interpolation on the first frame after a spawn.
- Textures are requested through stable keys (`tank.player1`, `tank.raider`, `terrain.brick`…) listed in one typed constant. P2.S12 only replaces the provider.
- Each tank type has its own silhouette, and players a marking (one or two stripes), not only colour.
- Layers: ground, water, bricks and steel, base, tanks, projectiles, forest (90 % opaque), effects. Redraw only the cells that changed.
- The E2E test needs the hook: add `start({ level, seed })` and `objectCount()` to it here; P1.S9 completes it.
- Keep the "which view for which entity" bookkeeping in a pure helper, so it can be tested without Phaser.

**Tests:**
- Unit: `view-sync.test.ts › creates, updates and removes views as entities change`.
- Unit: `view-sync.test.ts › interpolates between steps but not across a respawn`.
- Unit: `textures.test.ts › defines a texture key for every entity and terrain`.
- E2E: `field.spec.ts › draws terrain, base and tanks` — reads canvas pixels at known positions, using the hook to load a fixed level.

**Acceptance criteria:**
- [ ] The E2E test passes in both browsers.
- [ ] After 20 restarts of a level, the number of Phaser objects does not grow (E2E through the hook).

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P1.S9 — Game session, HUD and basic screens

```yaml
id: P1.S9
requirements: [FR-4, FR-16, FR-18]
depends_on: [P1.S6, P1.S7, P1.S8]
parallelizable_with: []
tier: T2
effort: high
```

**Goal:** join everything into a prototype that starts, can be paused, is won or lost, and starts again.

**Scope:** in: `app/session.ts`, `ui/screen-manager.ts`, minimal title, pause and result screens, `ui/hud.ts` (base, reserve, enemies left, score at 0), `i18n/` with `en` and `es`, the full `e2e-hook.ts`. Out: settings, menu navigation by gamepad (P2.S7), campaign.
**Files likely touched:** those, `main.ts`, `styles.css`, `e2e/prototype.spec.ts`.

**Implementation notes:**
- `GameSession` gets its dependencies in the constructor (renderer, devices, frame source) so it can be tested with fakes. States: `running`, `paused`, `ended`.
- Pauses on `visibilitychange` and `blur`. On resume, the paused time is not simulated.
- `t(key, params)` with keys typed from `en.ts`; `es.ts` must have the same keys (type check). Write texts with `textContent`, never `innerHTML`.
- The HUD updates only what changes. Hit points and reserve are shown as icons plus a number, with an accessible label.
- Hook: `start({ level, seed, players })`, `advance(steps, inputs)`, `state()`, `objectCount()`.

**Tests:**
- Unit: `session.test.ts › pauses on blur and does not simulate the paused time`.
- Unit: `session.test.ts › delivers every event once to every listener`.
- Unit: `session.test.ts › ends once and stops stepping`.
- Unit: `hud.test.ts › shows base, reserve and enemies left`.
- Unit: `i18n.test.ts › has the same keys and parameters in both languages`.
- Unit: `i18n.test.ts › picks the language from the browser`.
- E2E: `prototype.spec.ts › starts from the title and moves with the keyboard` — real key presses.
- E2E: `prototype.spec.ts › shows the win and loss screens and restarts`.
- E2E: `prototype.spec.ts › pauses and resumes`.

**Acceptance criteria:**
- [ ] The prototype can be played from title to result using only the keyboard.
- [ ] No visible text is outside the language files.

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P1.S10 — Game feel: sound, effects and tuning

```yaml
id: P1.S10
requirements: [FR-19, NFR-7]
depends_on: [P1.S9]
parallelizable_with: []
tier: T2
effort: high
```

**Goal:** make driving, shooting and destroying satisfying. It is the subtask that decides whether the prototype convinces.

**Scope:** in: `audio/sfx.ts` with ZzFX and one sound per event, `render/effects.ts` (muzzle flash, brick debris, explosion, sparks on steel, spawn, tread marks), shake on tank destruction and base hit, recoil, short flash on damage, first pass over `balance.ts`. Out: settings screen (P2.S7), events of P2.
**Files likely touched:** those, `balance.ts`.

**Implementation notes:**
- Sound and effects only listen to `SimEvent`; they never touch the world. A typed table guarantees that every event type has an entry (or an explicit "none").
- The audio context starts with the first key or click. At most 8 sounds at a time; the same sound at most once every 40 ms. Player shots, enemy shots and base hits must be told apart by ear.
- Object pools for particles, at most 200. Shake ≤ 6 px and ≤ 200 ms. With `prefers-reduced-motion`, no shake or flashes.
- Tuning targets: crossing the field takes 7–8 s; a careful player wins the level in 2–3 minutes. Record the changes in `DECISIONS.md`.
- Do not freeze the simulation for effect (hit-stop): it would complicate determinism.

**Tests:**
- Unit: `sfx.test.ts › has an entry for every event type`.
- Unit: `sfx.test.ts › limits repeated and simultaneous sounds` — fake clock and fake player.
- Unit: `effects.test.ts › disables shake and flashes with reduced motion`.
- Unit: `effects.test.ts › never exceeds the particle limit`.
- E2E: `prototype.spec.ts › plays a whole level without errors` — a script fires and moves for 60 simulated seconds.

**Acceptance criteria:**
- [ ] Every event in SPEC §6.3 that already happens has a sound and an effect.
- [ ] Simulation results are the same with sound and effects on or off (hash).
- [ ] `README.md` explains how to run and play the prototype (`npm run dev`).

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

---

## P2 — MVP

**Goal:** the complete game: 8 levels, 3 enemies, upgrades, co-op, menus and autosave.

**Exit criteria:** a whole campaign can be completed with one or two players, using only the keyboard or only gamepads, in either language; closing the tab loses at most the current level.

**Phase-level tests:** `e2e/menus.spec.ts`, `e2e/campaign.spec.ts`, `e2e/coop.spec.ts`, `e2e/a11y.spec.ts`, plus all earlier ones.

```mermaid
graph TD
  P2.S1
  P2.S1 --> P2.S2
  P2.S3
  P2.S3 --> P2.S4
  P2.S1 --> P2.S5
  P2.S5 --> P2.S6
  P2.S6 --> P2.S7
  P2.S7 --> P2.S8
  P2.S2 --> P2.S9
  P2.S5 --> P2.S9
  P2.S8 --> P2.S9
  P2.S2 --> P2.S10
  P2.S4 --> P2.S10
  P2.S9 --> P2.S11
  P2.S10 --> P2.S11
  P2.S4 --> P2.S12
  P2.S8 --> P2.S12
  P2.S11 --> P2.S13
```

#### P2.S1 — Upgrade catalogue and tank statistics

```yaml
id: P2.S1
requirements: [FR-10]
depends_on: [P1.S10]
parallelizable_with: [P2.S3, P2.S4]
tier: T2
effort: medium
```

**Goal:** define the 8 upgrades and apply the ones that change the tank: `rapidFire`, `engine`, `armor` and `shield`.

**Scope:** in: `upgrades/catalog.ts` (ids and maximums), `upgrades/stats.ts` (`deriveStats(upgrades)`), `upgrades/offer.ts`, shield in combat with its `shieldAbsorbed` event. Out: projectile upgrades (P2.S2), choice screen (P2.S9).
**Files likely touched:** those, `sim/world.ts`, `sim/combat.ts`, `balance.ts`.

**Implementation notes:**
- `deriveStats` is the only place that turns upgrades into numbers; the simulation uses the result. It already returns `ricochets`, `pierces`, `blastRadius` and `twin` for P2.S2.
- `offerUpgrades(owned, rng)`: 3 different ids below their maximum; fewer if there are not 3 left.
- A respawned tank comes back with full hit points and shield. Invulnerability is checked before the shield, and the shield before hit points.

**Tests:**
- Unit: `stats.test.ts › derives each upgrade at every stack`.
- Unit: `stats.test.ts › ignores stacks over the maximum`.
- Unit: `offer.test.ts › offers three different upgrades below their maximum` — 200 seeds.
- Unit: `offer.test.ts › offers fewer when few are left`.
- Unit: `combat.test.ts › shield absorbs one hit and recharges`.
- Unit: `combat.test.ts › respawn restores hit points and shield`.

**Acceptance criteria:**
- [ ] Every configured speed is a multiple of 1/16 px (test).
- [ ] Every simulation test of P1 passes without being changed.

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P2.S2 — Projectile upgrades

```yaml
id: P2.S2
requirements: [FR-10, FR-2]
depends_on: [P2.S1]
parallelizable_with: [P2.S3, P2.S4, P2.S5, P2.S6, P2.S7]
tier: T1
effort: high
```

**Goal:** `ricochet`, `twinShot`, `piercing` and `explosive`, alone and combined.

**Scope:** in: the ordered effects of SPEC §6.5, the `projectileRicocheted` and `explosion` events, and their drawing with simple shapes. Out: new sounds (P2.S13).
**Files likely touched:** `sim/projectiles.ts`, `sim/combat.ts`, `render/effects.ts`.

**Implementation notes:**
- Each projectile carries its own remaining bounces and pierces.
- A projectile hits the same tank at most once, even when piercing it.
- A blast that destroys a tank or brick does not start another blast.
- Guarantee that every projectile ends: bounces and pierces only go down.

**Tests:**
- Unit: `projectile-upgrades.test.ts › ricochets towards the side of the nearest enemy`.
- Unit: `projectile-upgrades.test.ts › takes the other side when the first is blocked`.
- Unit: `projectile-upgrades.test.ts › pierces one brick strip or enemy per stack`.
- Unit: `projectile-upgrades.test.ts › counts a twin shot as one volley`.
- Unit: `projectile-upgrades.test.ts › a twin shot digs two brick strips deep`.
- Unit: `projectile-upgrades.test.ts › blast damages bricks and enemies, never players, base or steel`.
- Unit: `projectile-upgrades.test.ts › hits a pierced tank only once`.
- Unit: `projectile-upgrades.test.ts › applies blast, pierce and ricochet in order when combined`.
- Integration: `projectile-upgrades.int.test.ts › every projectile ends with all upgrades at maximum` — 10 seeds, 5,000 steps, no projectile older than 600 steps.

**Acceptance criteria:**
- [ ] The 16 on/off combinations of the four upgrades run 1,000 steps without violating the world's invariants (table-driven test).

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P2.S3 — Hunter AI and forest cover

```yaml
id: P2.S3
requirements: [FR-8, FR-3]
depends_on: [P1.S10]
parallelizable_with: [P2.S1, P2.S2, P2.S5, P2.S6, P2.S7]
tier: T2
effort: high
```

**Goal:** an enemy that chases the player, and a forest that really hides.

**Scope:** in: visibility rule in `ai/view.ts`, `ai/hunter.ts`, its texture. Out: sniper.
**Files likely touched:** those, `ai/index.ts`, `render/textures.ts`, `balance.ts`.

**Implementation notes:**
- Hidden: the whole hitbox on forest, farther than 128 px from that enemy (distance between centres, largest axis), and more than 60 steps since the last shot.
- The hunter goes to the nearest visible player by navigation distance. When it loses sight of them, it goes to where it last saw them; on arrival, or after 180 steps, it heads for the base like a raider until it sees one again.
- It fires only if a visible player is lined up with it and nothing solid but bricks is in between.

**Tests:**
- Unit: `view.test.ts › hides a player fully inside forest`.
- Unit: `view.test.ts › reveals a hidden player who fires, for one second`.
- Unit: `view.test.ts › reveals a hidden player at four cells or less`.
- Unit: `hunter.test.ts › chases the nearest visible player`.
- Unit: `hunter.test.ts › searches the last known position and then goes for the base`.
- Unit: `hunter.test.ts › holds fire when steel is in between`.
- Integration: `hunter.int.test.ts › reaches a still player on every seed` — 10 seeds, under 30 s.

**Acceptance criteria:**
- [ ] No brain reads `world` directly: only `AiView` (types prevent it).

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P2.S4 — Sniper AI

```yaml
id: P2.S4
requirements: [FR-8]
depends_on: [P2.S3]
parallelizable_with: [P2.S1, P2.S2, P2.S5, P2.S6, P2.S7, P2.S8]
tier: T1
effort: high
```

**Goal:** an enemy that looks for distant lines of fire and announces its shot.

**Scope:** in: `ai/sniper.ts`, aiming state, `sniperAiming` event, aiming line and texture. Out: changes to other enemies.
**Files likely touched:** those, `ai/index.ts`, `ai/navigation.ts`, `render/effects.ts`, `balance.ts`.

**Implementation notes:**
- States: `reposition` → `aim` (45 steps, still, direction fixed) → `fire` → `reposition`.
- Candidate positions: aligned with a visible player or the base, at 6–14 cells, with no brick, steel or base in the way before the target. It chooses the cheapest by navigation; players before the base.
- If the player leaves the line while aiming, it fires anyway where it was aiming: that makes it dodgeable.
- With a visible player under 5 cells, it moves away to the reachable position farthest from them within 6 moves; if cornered, it fires without aiming at normal speed.
- Evaluate positions at most every 30 steps, for performance.

**Tests:**
- Unit: `sniper.test.ts › looks for a line of fire at the preferred distance`.
- Unit: `sniper.test.ts › aims for 45 steps before firing`.
- Unit: `sniper.test.ts › keeps its aim when the player moves away`.
- Unit: `sniper.test.ts › retreats from a close player`.
- Unit: `sniper.test.ts › targets the base when no player is visible`.
- Unit: `sniper.test.ts › fires when cornered`.
- Integration: `sniper.int.test.ts › always announces its long shots` — 10 seeds on the prototype level: every fast projectile had its `sniperAiming` 45 steps before.

**Acceptance criteria:**
- [ ] 3,600 steps with 8 snipers run in under 3 s.
- [ ] A player who moves 2 cells away when the line appears is never hit (test).

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P2.S5 — Run, score and retries

```yaml
id: P2.S5
requirements: [FR-6, FR-11, FR-12]
depends_on: [P2.S1]
parallelizable_with: [P2.S2, P2.S3, P2.S4]
tier: T2
effort: medium
```

**Goal:** the state of a campaign attempt, with no screens.

**Scope:** in: `run/run.ts`, `run/score.ts`. Out: storage (P2.S6), screens (P2.S9).
**Files likely touched:** those.

**Implementation notes:**
- `RunState` is plain serialisable data. Pure functions: `startRun`, `worldConfigFor(run, level)`, `completeLevel`, `chooseUpgrade(run, player, id)`, `failLevel`, `retryLevel`.
- Phases: `playing` → `choosing` → `playing` … → `victory`; and `failed` → `playing` or `abandoned`. A call that does not fit the phase returns an error, it does not change the state.
- The seed of each level derives from the run seed, the level and the attempt number. The offers derive from the run seed, the level and the player, so reloading does not change them.
- Points come from `tankDestroyed` events caused by players.

**Tests:**
- Unit: `run.test.ts › goes from level 1 to victory with seven upgrade choices`.
- Unit: `run.test.ts › waits for both players to choose`.
- Unit: `run.test.ts › retry keeps upgrades, restores the reserve and resets the score`.
- Unit: `run.test.ts › carries the reserve over to the next level`.
- Unit: `run.test.ts › rejects an upgrade that was not offered`.
- Unit: `run.test.ts › gives the same offers after serialising and restoring`.
- Unit: `score.test.ts › adds enemies, level and base points`.

**Acceptance criteria:**
- [ ] `RunState` survives `JSON.parse(JSON.stringify(...))` unchanged.

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P2.S6 — Storage, autosave and settings

```yaml
id: P2.S6
requirements: [FR-13, FR-17, NFR-5, NFR-8]
depends_on: [P2.S5]
parallelizable_with: [P2.S2, P2.S3, P2.S4]
tier: T2
effort: medium
```

**Goal:** save the run, the best score and the settings on the device, without trusting what is read back.

**Scope:** in: `platform/storage.ts`, `platform/settings.ts`, `platform/run-store.ts`. Out: screens, level library (P3.S6).
**Files likely touched:** those.

**Implementation notes:**
- `storage.ts` wraps `localStorage`: prefix `tankforge.`, `version`, a validating decoder per key, and `saved | unavailable | full` as the result of writing. Accessing `localStorage` itself may throw.
- The run decoder checks everything: level 1–8, known upgrades within their maximum, number of players, integer values in range.
- Default settings: volume 70 %, browser language, shake according to `prefers-reduced-motion`.

**Tests:**
- Unit: `storage.test.ts › prefixes every key`.
- Unit: `storage.test.ts › treats corrupt, old or unknown data as absent`.
- Unit: `storage.test.ts › survives a storage that throws on any access`.
- Unit: `storage.test.ts › reports a full storage`.
- Unit: `run-store.test.ts › restores an identical run`.
- Unit: `run-store.test.ts › rejects runs with impossible values`.
- Unit: `settings.test.ts › applies defaults and clamps values`.

**Acceptance criteria:**
- [ ] No other file in `src/` uses `localStorage` (lint rule).

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P2.S7 — Menus, settings and navigation without a mouse

```yaml
id: P2.S7
requirements: [FR-16, FR-17, FR-18, NFR-6, NFR-7]
depends_on: [P2.S6]
parallelizable_with: [P2.S2, P2.S3, P2.S4, P2.S10]
tier: T2
effort: high
```

**Goal:** the final title, settings, credits and pause screens, usable with keyboard, gamepad or mouse.

**Scope:** in: `ui/focus.ts`, those screens, visual style, full screen, small-window or touch-only notice. Out: join (P2.S8) and campaign screens (P2.S9). The "Editor" entry appears in P3.
**Files likely touched:** `ui/`, `styles.css`, `i18n/`, `e2e/menus.spec.ts`, `e2e/a11y.spec.ts`.

**Implementation notes:**
- `focus.ts` moves real DOM focus with the menu actions of P1.S7. `Tab`, `Enter` and screen readers keep working. Each screen declares its initial focus and what "back" does.
- A key press handled by a menu must not also fire in the game that starts right after it.
- Full screen on `#app`, not on the canvas; the menu item is hidden if unavailable. Browsers do not accept a gamepad press as a user gesture for it: if the request fails, explain it without breaking.
- Changing the language updates the screen at once and sets `<html lang>`.
- Visual style: dark metal and orange forge tones, large text readable from a sofa. System fonts; no external fonts.

**Tests:**
- Unit: `focus.test.ts › moves focus and wraps around`.
- Unit: `focus.test.ts › skips hidden and disabled items`.
- Unit: `focus.test.ts › does not leak the confirming press into the game`.
- E2E: `menus.spec.ts › reaches every screen with the keyboard only`.
- E2E: `menus.spec.ts › reaches every screen with a gamepad only` — fake `navigator.getGamepads`.
- E2E: `menus.spec.ts › keeps settings and language after reloading`.
- E2E: `menus.spec.ts › shows the notice in a small window`.
- E2E: `a11y.spec.ts › menus have no serious axe violations` — both languages.

**Acceptance criteria:**
- [ ] Focus is always visible and never lost when changing screens.
- [ ] Nothing overflows at 1024×640 in Spanish.

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P2.S8 — Two players: joining and devices

```yaml
id: P2.S8
requirements: [FR-14, FR-15]
depends_on: [P2.S7]
parallelizable_with: [P2.S4, P2.S10]
tier: T2
effort: high
```

**Goal:** let two people sit down and play with any combination of devices.

**Scope:** in: join screen, device assignment, loss and recovery of gamepads, a second player in session, HUD and rendering. Out: per-player upgrade choice (P2.S9).
**Files likely touched:** `input/devices.ts`, `ui/screens/join.ts`, `app/session.ts`, `ui/hud.ts`, `e2e/coop.spec.ts`.

**Implementation notes:**
- Four device kinds: keyboard left, keyboard right, and each gamepad by `index`. A device belongs to one player. "Back" on an assigned device releases it.
- In co-op, each keyboard half belongs to one player. In one-player games every device controls that player.
- Losing a gamepad pauses and shows "Player N: press fire to continue"; it accepts the same gamepad or any free device.
- Firefox and Chromium show a gamepad only after its first button press: the screen says so.
- The session ignores both players' input until the fire button used to join has been released.

**Tests:**
- Unit: `devices.test.ts › assigns each device to one player`.
- Unit: `devices.test.ts › lets two gamepads join without a keyboard`.
- Unit: `devices.test.ts › reassigns a player after losing a gamepad`.
- Integration: `coop.int.test.ts › one player keeps playing while the other is out`.
- Integration: `coop.int.test.ts › both players share the reserve`.
- E2E: `coop.spec.ts › two players join on one keyboard and move independently`.
- E2E: `coop.spec.ts › two fake gamepads join and a disconnection pauses the game`.

**Acceptance criteria:**
- [ ] The two tanks can be told apart in a grayscale screenshot.

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P2.S9 — Campaign flow

```yaml
id: P2.S9
requirements: [FR-10, FR-12, FR-13, FR-14, FR-16]
depends_on: [P2.S2, P2.S5, P2.S8]
parallelizable_with: [P2.S10, P2.S12]
tier: T2
effort: high
```

**Goal:** connect the run to the screens: intro, level, upgrade choice, next level, defeat and victory.

**Scope:** in: level intro, upgrade choice, level lost and victory screens, "Continue" on the title, autosave, score in the HUD. Out: final levels: until P2.S11 use the prototype level 8 times through `src/levels/index.ts`.
**Files likely touched:** `ui/screens/`, `app/`, `i18n/`, `levels/index.ts`, `e2e/campaign.spec.ts`.

**Implementation notes:**
- Upgrade choice: 3 cards per player with name, one-line effect and current stack ("2 of 3"). In co-op both choose at the same time, each with their own device, in separate halves; the game goes on when both have confirmed. DOM focus cannot represent two people: use `aria-activedescendant` or an equivalent selected state per player, announced with text.
- Save at the start of each level and on retry (FR-13). Starting a new run with a saved one asks for confirmation.
- The level intro shows its number and name, and what is new the first time an enemy type appears.

**Tests:**
- Unit: `upgrade-screen.test.ts › each player chooses with their own device`.
- Unit: `upgrade-screen.test.ts › waits for both confirmations`.
- E2E: `campaign.spec.ts › plays from level 1 to victory` — the hook wins each level; the screens are used for real.
- E2E: `campaign.spec.ts › continues at the start of the saved level after reloading`.
- E2E: `campaign.spec.ts › retry keeps upgrades and resets the score`.
- E2E: `campaign.spec.ts › asks before replacing a saved run`.
- E2E: `coop.spec.ts › each player picks their own upgrade`.

**Acceptance criteria:**
- [ ] A chosen upgrade is active in the next level (E2E, through the hook's state).
- [ ] Victory removes the saved run and updates the best score.

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P2.S10 — Reachability checks and campaign simulator

```yaml
id: P2.S10
requirements: [FR-9, FR-20, FR-23]
depends_on: [P2.S2, P2.S4]
parallelizable_with: [P2.S7, P2.S8, P2.S9, P2.S12]
tier: T2
effort: high
```

**Goal:** the tools to design levels with data: detect impossible maps, and measure how hard each one is with a bot.

**Scope:** in: `level/reachability.ts` (`unreachableBase`, `isolatedPlayer`, `exposedBase`), added to `validateLevel`; `tests/support/bot.ts`; `scripts/sim-campaign.ts` and `npm run sim:campaign`. Out: the levels.
**Files likely touched:** those, `level/validate.ts`.

**Implementation notes:**
- Reuse `ai/navigation.ts`; do not write a second search.
- The bot plays through `PlayerInput`, like a person: dodges aligned shots, returns to the base when an enemy is near it, and otherwise goes after the nearest enemy. It reacts 12 steps late, so it is not superhuman.
- The script prints, per level: bot win rate over 20 seeds, median duration, base hit points left and cause of defeat; and accepts `--players`, `--level` and `--seeds`. The bot takes upgrades from a fixed list, one per level already played.
- Run it with `tsx` (development dependency).

**Tests:**
- Unit: `reachability.test.ts › detects a base enclosed by steel or water`.
- Unit: `reachability.test.ts › counts bricks as passable`.
- Unit: `reachability.test.ts › warns about isolated players and an exposed base`.
- Integration: `bot.int.test.ts › wins an easy level` — 3 raiders, 10 seeds, at least 8 wins.
- Integration: `bot.int.test.ts › is deterministic`.

**Acceptance criteria:**
- [ ] `npm run sim:campaign` finishes in under 2 minutes with 20 seeds and 8 levels.
- [ ] `prototype.json` still validates without errors.

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P2.S11 — The eight levels and their balance

```yaml
id: P2.S11
requirements: [FR-9]
depends_on: [P2.S9, P2.S10]
parallelizable_with: [P2.S12]
tier: T1
effort: high
```

**Goal:** eight different levels, each with an idea of its own and a rising difficulty measured with the simulator.

**Scope:** in: `src/levels/campaign/01.json` to `08.json`, names in both languages, adjustments to `balance.ts`. Out: new mechanics.
**Files likely touched:** those, `levels/index.ts`, `i18n/`.

**Implementation notes:**

| # | Idea | Enemies | Number |
|---|---|---|---|
| 1 | Open field, base well walled. Learn to move and shoot | Raiders | 8 |
| 2 | Two lanes separated by steel | Raiders | 12 |
| 3 | Forest: hiding from hunters | Raiders, hunters | 12 |
| 4 | River with two crossings; shots fly over water | Raiders, hunters | 14 |
| 5 | Long corridors: first snipers | Raiders, snipers | 14 |
| 6 | Brick maze that opens up with shots | All | 16 |
| 7 | Base in the centre, attacks from four sides | All | 18 |
| 8 | Fortress: steel, little brick and constant pressure | All | 22 |

- The maps are original. Never reproduce or approximate Battle City maps (SPEC §1). The base changes position between levels.
- Do not make them symmetrical by copying halves: look for lanes, cover and at least two routes to the base in every level.
- Measured targets, one player, 20 seeds: level 1, bot win rate ≥ 80 %; no level below 15 %; level 8 the hardest or second hardest; median duration 1.5–4 minutes. With two bots, every level ≥ 25 %.
- If a target cannot be reached by changing the map, change `balance.ts`, and record it in `DECISIONS.md`.

**Tests:**
- Integration: `campaign.int.test.ts › every level validates without errors or warnings`.
- Integration: `campaign.int.test.ts › every level has two independent routes to the base` — blocking any single tank position more than 4 cells away from the base and the spawns still leaves a route, counting bricks as passable.
- Slow: `campaign.slow.test.ts › every level meets its win-rate range` — 20 fixed seeds, one and two players.
- Integration: `campaign.int.test.ts › every terrain type appears by level 4`.
- Integration: `campaign.int.test.ts › no two levels are more than 60 percent alike` — cell by cell, also mirrored, ignoring cells that are empty in both.

**Acceptance criteria:**
- [ ] The output of `npm run sim:campaign` for one and two players is copied into the `DECISIONS.md` entry.
- [ ] `npm run test:slow` finishes in under 5 minutes.

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P2.S12 — Final art

```yaml
id: P2.S12
requirements: [NFR-9]
depends_on: [P2.S4, P2.S8]
parallelizable_with: [P2.S9, P2.S10, P2.S11, P2.S13]
tier: T2
effort: medium
```

**Goal:** replace the code-drawn textures with Kenney's CC0 sprites.

**Scope:** in: a sprite atlas in `public/assets/`, a new texture provider, `LICENSES.md`, credits. Out: any change to the simulation.
**Files likely touched:** `render/textures.ts`, `public/assets/`, `scripts/build-atlas.mjs`.

**Implementation notes:**
- The user leaves `assets-src/kenney_topdownTanksRedux.zip` (DECISIONS #12). **If it is missing, mark this subtask `BLOCKED` with that reason and finish**: do not download it, do not write `STOP.md`.
- Extract it to a temporary folder outside `src/` and copy only the images used. Build the atlas with a script that can be run again; any image library is a development dependency only.
- Keep the code-drawn textures as a fallback if the atlas fails to load, and for anything the pack does not have (water, sniper line, base).
- Three enemy types with different hulls and barrels, not just colours. Sprites aligned with the 64×64 hitbox.

**Tests:**
- Unit: `assets.test.ts › the atlas has every key it declares`.
- Unit: `assets.test.ts › every asset has a recorded licence`.
- Unit: `textures.test.ts › falls back to generated textures when the atlas fails`.
- E2E: `field.spec.ts › draws the atlas sprites` — plus the earlier checks of that file, adapted to the new colours without losing any.

**Acceptance criteria:**
- [ ] The atlas is ≤ 300 KB.
- [ ] Screenshots of a level were looked at: tanks point the right way in the four directions and are told apart.

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P2.S13 — MVP polish and regression baseline

```yaml
id: P2.S13
requirements: [FR-19, NFR-1, NFR-3, NFR-7]
depends_on: [P2.S11]
parallelizable_with: [P2.S12]
tier: T2
effort: high
```

**Goal:** close the MVP: remaining sounds and effects, performance, accessibility, documentation and golden runs.

**Scope:** in: sounds and effects of the P2 events and screens, golden runs, performance test, accessibility review, complete `README.md` (what it is, controls, development, publishing on GitHub Pages step by step). Out: publishing.
**Files likely touched:** `audio/sfx.ts`, `render/effects.ts`, `tests/golden/`, `README.md`, `e2e/a11y.spec.ts`.

**Implementation notes:**
- Golden runs: the bot plays 4 levels with fixed seeds and upgrades. Store the inputs (compressed as "input × steps") and the expected hash every 600 steps and at the end. They replay stored inputs, so changing the bot does not affect them. `npm run golden:update` regenerates them, only with a `DECISIONS.md` entry.
- One golden run is also replayed in Chromium and Firefox through the hook, and must give the same hash as Node (NFR-1).
- Check the flash limit of NFR-7 with all upgrades at maximum.

**Tests:**
- Regression: `golden.int.test.ts › replays every golden run to the same hashes`.
- Integration: `performance.int.test.ts › simulates 3600 steps with nine enemies in under three seconds`.
- E2E: `golden.spec.ts › gives the same hash in the browser as in Node`.
- E2E: `a11y.spec.ts › campaign screens have no serious axe violations`.
- Unit: `sfx.test.ts › has an entry for every event type` — now with every event of SPEC §6.3.

**Acceptance criteria:**
- [ ] `npm run check:release` passes.
- [ ] Following only the `README.md`, the project can be installed, tested and built.

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

---

## P3 — Editor and sharing

**Goal:** players create levels, test them at once and share them with a link.

**Exit criteria:** a level can be created, tested, saved, shared, opened from its link in another browser and played; no link can break the page.

**Phase-level tests:** `e2e/editor.spec.ts`, `e2e/editor-playtest.spec.ts`, `e2e/library.spec.ts`, `e2e/share.spec.ts`, plus all earlier ones.

```mermaid
graph TD
  P3.S1
  P3.S2
  P3.S1 --> P3.S3
  P3.S3 --> P3.S4
  P3.S4 --> P3.S5
  P3.S4 --> P3.S6
  P3.S2 --> P3.S7
  P3.S5 --> P3.S7
  P3.S6 --> P3.S7
  P3.S7 --> P3.S8
```

#### P3.S1 — Editor document

```yaml
id: P3.S1
requirements: [FR-21, FR-22]
depends_on: [P2.S13]
parallelizable_with: [P3.S2]
tier: T2
effort: high
```

**Goal:** the editor's logic, with no interface: document, tools and undo.

**Scope:** in: `editor/model/document.ts`, `editor/model/history.ts`, `editor/model/tools.ts`. Out: screens.
**Files likely touched:** those.

**Implementation notes:**
- A draft can be invalid or incomplete (no base yet): `EditorDocument` is its own type, with `toLevel()` for validation and `fromLevel()`.
- One mouse stroke is one undo step. Interpolate cells between two pointer positions, so fast strokes have no gaps.
- Painting solid terrain under the base or a spawn is not allowed; placing the base or a spawn clears the terrain below it (within the same undo step).
- The roster is edited as a count per type. The order is generated by spreading the types evenly, always the same way. Opening a level keeps its own order until a count changes.

**Tests:**
- Unit: `document.test.ts › paints strokes without gaps as one undo step`.
- Unit: `document.test.ts › protects the base and spawns from solid terrain`.
- Unit: `document.test.ts › clears terrain under a placed base or spawn`.
- Unit: `document.test.ts › keeps between one and six enemy spawns`.
- Unit: `document.test.ts › spreads enemy types evenly and deterministically`.
- Unit: `document.test.ts › converts to a level and back without changes` — the 8 campaign levels.
- Unit: `history.test.ts › undoes and redoes 100 steps and drops older ones`.
- Unit: `history.test.ts › returns to the initial state after undoing 300 random operations in batches` — seeded.

**Acceptance criteria:**
- [ ] `src/editor/model` imports neither the DOM nor Phaser (lint).

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P3.S2 — Link codec

```yaml
id: P3.S2
requirements: [FR-26, NFR-5]
depends_on: [P2.S13]
parallelizable_with: [P3.S1, P3.S3, P3.S4, P3.S5, P3.S6]
tier: T1
effort: high
```

**Goal:** turn a level into text for a link, and back, safely for any input.

**Scope:** in: `core/share/codec.ts` (`encodeLevel`, `decodeLevel`). Out: screens, clipboard.
**Files likely touched:** that file and its tests, `core/web-globals.d.ts`.

**Implementation notes:**
- Follow SPEC §7.3. `decodeLevel(text): Promise<{ ok: true; level; warnings } | { ok: false; error }>`; it never throws or rejects.
- Count the bytes **while** decompressing and cancel the stream past the limit: do not decompress first and measure later.
- Handle write and read errors of the stream together, so no unhandled rejection is left.
- Accept only canonical base64url: no padding, spaces or other characters.

**Tests:**
- Unit: `codec.test.ts › round-trips every campaign level`.
- Unit: `codec.test.ts › round-trips names with accents, emoji and quotes`.
- Unit: `codec.test.ts › keeps campaign links under 1500 characters`.
- Unit: `codec.test.ts › stops a decompression bomb at the limit` — a payload **under** 8,192 characters (so it passes the first filter) that expands to about 5 MB of zeros; checks that reading stopped at the limit plus one chunk.
- Unit: `codec.test.ts › reports each error type`.
- Unit: `codec.test.ts › never throws or rejects` — 1,000 seeded mutations (bytes changed, cut or repeated) of valid links.
- Unit: `codec.test.ts › still opens a version 1 link` — a literal link stored in the test, as a permanent compatibility check.

**Acceptance criteria:**
- [ ] No unhandled promise rejection in the whole suite.
- [ ] No compression dependency was added.

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P3.S3 — Editor screen

```yaml
id: P3.S3
requirements: [FR-21]
depends_on: [P3.S1]
parallelizable_with: [P3.S2]
tier: T2
effort: high
```

**Goal:** paint levels with the mouse on the same field as the game.

**Scope:** in: `editor/view/editor-screen.ts`, tool palette, grid, cursor preview, new or copied from campaign, "Editor" on the title screen. Out: enemies panel (P3.S4), playtest (P3.S5).
**Files likely touched:** `editor/view/`, `render/field-scene.ts`, `ui/screens/title.ts`, `i18n/`, `e2e/editor.spec.ts`.

**Implementation notes:**
- Reuse the renderer. Read the pointer with DOM pointer events on the canvas with pointer capture, converting to cells according to the current scale.
- The palette goes over the 80 px HUD bar or in a side panel: the field stays whole and visible at 1024×640.
- Left button paints, right button erases. Shortcuts: `1`–`5` terrain, `B` base, `P` player spawn, `E` enemy spawn, `[`/`]` brush, `Ctrl+Z`, `Ctrl+Y` and `Ctrl+Shift+Z`. They do not act while typing a name.
- Leaving with unsaved changes asks first, also with `beforeunload`.

**Tests:**
- Unit: `pointer.test.ts › converts pointer positions to cells at any scale`.
- E2E: `editor.spec.ts › paints, erases, undoes and redoes with the mouse`.
- E2E: `editor.spec.ts › places the base and spawns`.
- E2E: `editor.spec.ts › opens a copy of a campaign level without changing the original`.
- E2E: `editor.spec.ts › asks before losing changes`.

**Acceptance criteria:**
- [ ] A fast stroke across the whole field leaves no gaps (E2E).
- [ ] The tool palette has no serious axe violations.

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P3.S4 — Enemies panel and live validation

```yaml
id: P3.S4
requirements: [FR-22, FR-23]
depends_on: [P3.S3]
parallelizable_with: [P3.S2]
tier: T2
effort: medium
```

**Goal:** configure the enemies and always know what is missing for the level to be playable.

**Scope:** in: panel with name, counts, maximum alive and pace; list of problems; marks on the field. Out: new validation rules.
**Files likely touched:** `editor/view/`, `i18n/`, `e2e/editor.spec.ts`.

**Implementation notes:**
- Validate 200 ms after the last change, not on every cell painted.
- Each problem code has its text in both languages, says how to fix it, and selecting it highlights its cell. Announce changes with a polite `aria-live` region.
- `document.canPlay()` is the single place that decides whether playing and sharing are enabled; the disabled buttons say why.

**Tests:**
- Unit: `problems.test.ts › has a text in both languages for every code`.
- Unit: `problems.test.ts › validates once after a burst of changes` — fake timers.
- E2E: `editor.spec.ts › explains and locates an unreachable base`.
- E2E: `editor.spec.ts › enables play only when there are no errors`.
- E2E: `editor.spec.ts › edits enemy counts with the keyboard`.

**Acceptance criteria:**
- [ ] An empty new level shows what is missing, in order, without looking like a failure.

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P3.S5 — Playtest from the editor

```yaml
id: P3.S5
requirements: [FR-24]
depends_on: [P3.S4]
parallelizable_with: [P3.S2, P3.S6]
tier: T2
effort: medium
```

**Goal:** play the level being edited with one click, and return to exactly where you were.

**Scope:** in: "Play" with one or two players, result screen with "Edit" and "Play again", shortcut `T`. Out: upgrades and score in custom levels (they are played without them).
**Files likely touched:** `app/`, `editor/view/`, `ui/screens/`, `e2e/editor-playtest.spec.ts`.

**Implementation notes:**
- Use the same `GameSession`; create a generic "single level" mode, which P3.S6 and P3.S7 reuse.
- It must not touch the saved run or the best score.
- Two players go through the join screen the first time; the assignment is remembered while the editor is open.

**Tests:**
- Unit: `single-level.test.ts › does not change the saved run or best score`.
- E2E: `editor-playtest.spec.ts › plays the draft and returns with undo history intact`.
- E2E: `editor-playtest.spec.ts › plays again with another seed`.
- E2E: `editor-playtest.spec.ts › playtests with two players`.

**Acceptance criteria:**
- [ ] Going back and forth 10 times does not increase the number of Phaser objects or listeners (E2E through the hook).

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P3.S6 — Level library

```yaml
id: P3.S6
requirements: [FR-25, NFR-5]
depends_on: [P3.S4]
parallelizable_with: [P3.S2, P3.S5]
tier: T2
effort: medium
```

**Goal:** save and manage your own levels on the device.

**Scope:** in: `platform/level-store.ts`, "My levels" screen with thumbnails, save from the editor. Out: files, sharing (P3.S7).
**Files likely touched:** those, `i18n/`, `e2e/library.spec.ts`.

**Implementation notes:**
- Use `storage.ts`. Only levels without errors can be saved as playable; drafts with errors are saved too, marked as drafts.
- When reading, validate each level separately: a corrupt one is left out and the rest stay. Say how many could not be read, and do not delete them until the user saves something.
- Two open tabs: read again before writing, so one does not erase what the other saved.
- Thumbnails: a small canvas drawn from the terrain, with a text alternative.

**Tests:**
- Unit: `library.test.ts › saves, renames, duplicates and deletes`.
- Unit: `library.test.ts › stops at 50 levels with a clear message`.
- Unit: `library.test.ts › skips corrupt levels and keeps the rest`.
- Unit: `library.test.ts › does not lose a level saved from another tab`.
- E2E: `library.spec.ts › saves from the editor and opens it after reloading`.
- E2E: `library.spec.ts › asks before deleting`.
- E2E: `library.spec.ts › reports a full storage without losing the edit`.

**Acceptance criteria:**
- [ ] The screen can be used with keyboard only and with a gamepad only.

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P3.S7 — Sharing by link

```yaml
id: P3.S7
requirements: [FR-26, NFR-5]
depends_on: [P3.S2, P3.S5, P3.S6]
parallelizable_with: []
tier: T2
effort: high
```

**Goal:** copy a link with the level, and open the links of others safely.

**Scope:** in: "Copy link" in the editor and the library, preview screen, error messages. Out: URL shorteners, social networks, QR.
**Files likely touched:** `app/`, `ui/screens/shared-level.ts`, `i18n/`, `e2e/share.spec.ts`.

**Implementation notes:**
- Read `location.hash` on load and on `hashchange`; afterwards remove it with `history.replaceState`, so reloading does not bring the preview back.
- If a link arrives during a game or with unsaved changes in the editor, pause and ask.
- Copy with `navigator.clipboard`; if it fails, show the link in a selected field to copy by hand.
- The link uses the page's own address (`location`), not a fixed one, so it also works locally.
- The preview counts as untrusted: the name only with `textContent`, and nothing starts or is saved without a click.

**Tests:**
- Unit: `shared-link.test.ts › builds links from the current address`.
- Unit: `shared-link.test.ts › has a text in both languages for every error`.
- E2E: `share.spec.ts › copies a link and plays it in a clean browser context`.
- E2E: `share.spec.ts › edits a copy of a shared level`.
- E2E: `share.spec.ts › shows a name with HTML as plain text` — and nothing in it runs.
- E2E: `share.spec.ts › explains broken, too large and newer-version links`.
- E2E: `share.spec.ts › asks before leaving a game in progress`.

**Acceptance criteria:**
- [ ] A link created in Chromium opens in Firefox, and the other way round (E2E).

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).

#### P3.S8 — Final review and documentation

```yaml
id: P3.S8
requirements: [NFR-7, FR-21, FR-26]
depends_on: [P3.S7]
parallelizable_with: []
tier: T2
effort: medium
```

**Goal:** leave the project ready to publish.

**Scope:** in: accessibility review of the new screens, editor help (one screen with tools and shortcuts), `README.md` with the editor, `docs/level-format.md`, `CONTRIBUTING.md` (commands, architecture on one page, how to add a level), review of texts in both languages. Out: new features, publishing.
**Files likely touched:** documentation, `i18n/`, `e2e/a11y.spec.ts`.

**Implementation notes:** go through every requirement in SPEC §3 and §4 against the traceability table. If one has no real test behind it, add it here.

**Tests:**
- E2E: `a11y.spec.ts › editor, library and shared level screens have no serious axe violations`.
- E2E: `editor.spec.ts › shows the help with every shortcut`.
- Unit: `docs.test.ts › the example in level-format.md is a valid level`.
- Unit: `docs.test.ts › every test file named in the traceability table exists`.

**Acceptance criteria:**
- [ ] The final gate passes on a clean install (`npm ci`).
- [ ] No `TODO` or `FIXME` without an explanation is left in `src/`.

**Definition of done:**
- [ ] All tests listed above exist and pass.
- [ ] The full unit test suite of the whole project passes (no regressions).
- [ ] Build, lint and type check pass.
- [ ] Acceptance criteria met.
- [ ] PROGRESS.md updated; changes left in the working tree (the orchestrator commits, the agent never does).
