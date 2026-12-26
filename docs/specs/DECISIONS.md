# TankForge — Decisions

Append-only. Each entry records the date, the decision, why, the alternatives considered, who decided and the affected subtasks. Agents append new entries during execution (`Who: agent (<tool>/<model>)`). To change a decision, add a new entry that supersedes it.

---

### #1 — Name: TankForge
- **Date:** 2026-12-13 · **Who:** user
- **Context:** The first name, "Tank Blitz", is used on Steam by a 2D top-down tank shooter ("Tank Blitz: Underdog Division") and is close to "World of Tanks Blitz".
- **Decision:** TankForge. A web search found no game with that name. Trademark registers were **not** checked.
- **Alternatives:** SteelStorm (taken by the "Steel Storm" top-down shooters), TreadMates.
- **Affects:** all. The product name is written once, in `src/app/config.ts`, and read from there.

### #2 — Reduced scope in three deliveries
- **Date:** 2026-12-13 · **Who:** user
- **Decision:** Prototype, MVP, editor. One player tank; variety comes from upgrades. Everything listed in SPEC §1 "Out of scope" stays out.
- **Alternatives:** The original six-phase proposal (7 tank classes, 9 enemies, bosses, events, replays, achievements).
- **Affects:** all.

### #3 — TypeScript, Phaser 4 and Vite; no UI framework
- **Date:** 2026-12-13 · **Who:** user (stack), agent (versions)
- **Decision:** Phaser 4.3, Vite 8.4, Vitest 5.1, Playwright 1.66, **TypeScript 6.0**. Written from scratch: the `jstank2016` repository is not used as a base.
- **Why:** Phaser's own guidance is to start new projects on Phaser 4. TypeScript 7 is out, but `typescript-eslint` 8.75 supports only versions below 6.1.
- **Alternatives:** Phaser 3 (more examples, no longer recommended for new projects), converting `jstank2016` (its art, language and structure would all be replaced).
- **Affects:** P0.S1.

### #4 — Own deterministic simulation; Phaser only draws
- **Date:** 2026-12-13 · **Who:** user
- **Decision:** `src/core` simulates at 60 fixed steps per second with a seeded generator, with no Phaser or DOM.
- **Why:** Agents can play and verify whole levels in milliseconds, without a browser. Movement on a grid with exact cornering is also simpler than bending a physics engine to it.
- **Alternatives:** Phaser Arcade Physics (quicker start, needs a browser to test, results vary with the frame rate).
- **Affects:** all of P1 and P2.

### #5 — Menus and HUD in HTML; input and audio outside Phaser
- **Date:** 2026-12-13 · **Who:** agent (assumption, consistent with #4)
- **Decision:** Screens and HUD are plain HTML/CSS over the canvas. Keyboard uses DOM events, gamepads use the Gamepad API directly, sound uses ZzFX.
- **Why:** Accessible, translatable, and testable by role with Playwright. Canvas text is none of those.
- **Alternatives:** Menus drawn in Phaser (opaque to tests and screen readers), React or Angular.
- **Affects:** P1.S7, P1.S9, P1.S10, P2.S7–S9, P3.

### #6 — Four-direction movement
- **Date:** 2026-12-13 · **Who:** user
- **Decision:** 4 directions, firing where the tank faces, with cornering assist.
- **Alternatives:** 8 directions, independent turret.
- **Affects:** P1.S3, P1.S6, P1.S7.

### #7 — Field of 36×20 cells, fixed
- **Date:** 2026-12-13 · **Who:** agent (assumption)
- **Decision:** 36×20 cells of 32 px; tanks take 2×2. The whole field is always visible, with an HUD bar of 80 px above it (1152×720 in total).
- **Why:** Landscape shape for monitors and TVs, no scrolling or split screen in co-op, and clearly unlike Battle City's square field.
- **Affects:** P1.S2, P1.S8, P3.

### #8 — Defeat, reserve and retry
- **Date:** 2026-12-13 · **Who:** user (rules), agent (numbers)
- **Decision:** Base destroyed or no tanks left loses the level. Retrying keeps the upgrades and sets the score to 0. Base with 3 hit points; shared reserve of 2 respawns (one player) or 4 (two players). No friendly fire, and players cannot damage the base.
- **Affects:** P1.S4, P1.S5, P2.S5.

### #9 — Autosave per level, no save codes
- **Date:** 2026-12-13 · **Who:** user
- **Decision:** The run is saved in `localStorage` at the start of each level. No mid-level save and no continuation codes.
- **Affects:** P2.S6.

### #10 — Levels shared as links, treated as untrusted
- **Date:** 2026-12-13 · **Who:** user
- **Decision:** The whole level travels in the URL fragment (it never reaches a server). Compression uses the browser's `CompressionStream`, with no library. Size limits and the same validator as everything else.
- **Alternatives:** Codes to copy and paste (more steps for the player), JSON files.
- **Affects:** P3.S2, P3.S7.

### #11 — Ricochet turns 90° towards the nearest enemy
- **Date:** 2026-12-13 · **Who:** agent (assumption)
- **Context:** With 4 directions, a real bounce would send the shot straight back along its own line, which is useless.
- **Decision:** It turns 90° towards the side of the nearest enemy (SPEC §6.5).
- **Affects:** P2.S2.

### #12 — Art: generated shapes first, Kenney's CC0 pack later
- **Date:** 2026-12-13 · **Who:** user
- **Decision:** The game starts with textures drawn by code. P2.S12 replaces them with Kenney's "Top-down Tanks Redux" (CC0). **The user** downloads `kenney_topdownTanksRedux.zip` from https://kenney-assets.itch.io/top-down-tanks-redux into `assets-src/` (git-ignored). Agents do not download it.
- **If the file is missing:** P2.S12 is marked `BLOCKED` with that reason. It is not a stop condition, and no other subtask depends on it.
- **Affects:** P1.S8, P2.S12.

### #13 — The user plays before each new phase
- **Date:** 2026-12-13 · **Who:** user
- **Decision:** Run the orchestrator phase by phase. At the end of P1 the user plays the prototype and decides whether to adjust it before P2; the same at the end of P2. The notes become new subtasks or balance changes.
- **Why:** No test can tell whether a game is fun, and everything else is built on that.
- **Affects:** P1, P2.

### #14 — Languages: English and Spanish
- **Date:** 2026-12-13 · **Who:** user
- **Decision:** Interface in `en` and `es`; code and documentation in English.
- **Affects:** every subtask with visible text.

### #15 — Tools: Codex, then Gemini, then Claude Code
- **Date:** 2026-12-13 · **Who:** user
- **Decision:** `provider_order: ["codex", "gemini", "claude"]`. T1 subtasks are reviewed by the next available tool.
- **Affects:** execution.

### #16 — Model matrix checked against the user's accounts
- **Date:** 2026-12-13 · **Who:** agent
- **Decision:**
  - Codex: `gpt-6.2-astra` / `gpt-6.2-sol` / `gpt-6-luna`. `gpt-6.3-astra` is rejected with this ChatGPT account. The others are listed by the installed CLI and were accepted on 2026-12-12 (DevBench DECISIONS #22); today's probe hit the usage limit.
  - Gemini: `gemini-4-hydrogen` / `gemini-3.8-flash` / `gemini-3.5-flash-lite`. All three answered on 2026-12-13. `gemini-4-carbon` and `gemini-3.1-pro-preview` have a limit of 0 on the free tier.
  - Claude Code: `claude-opus-5-5` / `claude-sonnet-5-5` / `claude-haiku-5-5`.
- **Consequence:** Gemini's T1 is a Flash-class model. Subtasks are small and precisely specified for that reason, and T1 work is reviewed by a second tool.
- **Affects:** all.

### #17 — Gemini runs with `--skip-trust`
- **Date:** 2026-12-13 · **Who:** agent
- **Context:** Tested: without it, Gemini CLI 0.71.1 refuses to run unattended in a folder that has not been trusted (exit code 55).
- **Decision:** The flag is in the `gemini` command of `orchestrator.json`.
- **Affects:** execution.

### #18 — Git and publishing
- **Date:** 2026-12-13 · **Who:** user
- **Decision:** The orchestrator makes one commit per verified subtask, without `Co-Authored-By`. Nobody pushes or publishes except the user. The GitHub Pages workflow runs only when started by hand.
- **Affects:** P0.S3, execution.

### #19 — MIT licence
- **Date:** 2026-12-13 · **Who:** user
- **Affects:** P0.S1, P0.S3.

### #20 — Node versions for the pinned workspace tools
- **Date:** 2026-12-13 · **Who:** agent (Codex/GPT-6)
- **Decision:** Declare the supported Node ranges as `^22.22.2 || ^24.15.0 || >=26.0.0` and use Node 26 for development.
- **Why:** The pinned jsdom 31 release requires these ranges. They also satisfy the pinned Vite, Vitest and ESLint releases. A floor of 22.12 alone would advertise toolchain support that jsdom does not provide.
- **Alternatives:** Downgrade jsdom or leave the package engine range broader than the tested toolchain supports.
- **Affects:** P0.S1.

### #21 — Workspace build entry and core test imports
- **Date:** 2026-12-13 · **Who:** agent (Codex/GPT-6)
- **Decision:** Use a minimal HTML and TypeScript entry to exercise the required Vite build. Leave the canvas and browser harness to P0.S2. Co-located core and editor model tests can import Vitest and test support while their production modules keep the layer boundaries.
- **Why:** Vite builds from an HTML entry, and the specified test layout uses co-located test files.
- **Alternatives:** A separate build-only entry or moving all tests outside the source tree.
- **Affects:** P0.S1.

### #22 — Production E2E-hook check at the browser gate
- **Date:** 2026-12-13 · **Who:** agent (Codex/GPT-6)
- **Decision:** Register `npm run check:release` in P0.S2 and scan the production build for the E2E-only hook. A missing build is an error. P0.S3 adds the bundle budget and licence checks to the same command.
- **Why:** The orchestrator uses the full phase gate for deferred browser verification, so it already invokes this command while verifying P0.S2. Keeping the test hook out of production can be enforced at this point.
- **Alternatives:** Change the protected orchestrator gate, or bring the budget, licence, and publishing work forward into P0.S2.
- **Affects:** P0.S2, P0.S3.

### #23 — RNG forks and fixed-step overflow
- **Date:** 2026-12-13 · **Who:** agent (Codex/GPT-6)
- **Decision:** A fork derives its sfc32 state from the parent's current state and the label, without consuming a parent draw. Restoring a saved state reproduces its forks. Cap accumulated frame time at five steps before counting steps, dropping all excess time, including a partial step beyond the cap.
- **Why:** Forking can be repeated after restoring the world and child draws do not disturb other systems. Dropping all excess time keeps the interpolation fraction consistent with the accepted frame time after a stall.
- **Alternatives:** Derive forks from the original seed alone or consume a parent draw. Keep the fractional portion of a stalled frame after dropping its excess whole steps.
- **Affects:** P1.S1 and callers of its RNG and fixed-step loop.

### #24 ? Level names and roster validation

- **Date:** 2026-12-13 ? **Who:** agent (Codex/GPT-6)
- **Decision:** Version 1 accepts names with 1?40 Unicode code points and requires the input to already be trimmed. The shared validator applies the FR-22 cap of 20 enemies per kind and 40 overall. An empty array receives the dedicated emptyRoster code.
- **Why:** The format requires trimmed names, and the same bounds apply to campaign, editor and shared documents.
- **Alternatives:** Silently trim names, count UTF-16 code units, or enforce the per-kind limit only in the editor.
- **Affects:** P1.S2, P2.S10, P3.

### #25 — Choosing a cornering line

- **Date:** 2026-12-13 · **Who:** agent (Codex/GPT-6)
- **Decision:** A candidate line must be reachable sideways and allow one cell of forward travel with the full tank footprint. Prefer the lower coordinate at an exact half-cell tie when both choices are equally free. Players initially face up.
- **Why:** A one-cell lookahead tests the next corridor entrance independent of tank speed. The tie rule makes turns reproducible, and a starting direction is needed before the first movement input.
- **Alternatives:** Probe only one speed increment, or resolve equal offsets using the previous direction.
- **Affects:** P1.S3.

### #26 — Simultaneous projectile contacts

- **Date:** 2026-12-13 · **Who:** agent (Codex/GPT-6)
- **Decision:** Resolve contacts at their first shared instant within each sub-step. Break simultaneous contacts by ascending projectile id. When a projectile touches an opposing shot and a body at the same instant, cancel the pair first.
- **Why:** Two touching tanks can both fire before either shot moves. Both projectiles already touch at their muzzles, so FR-2's cancellation rule applies there too.
- **Alternative:** Resolve body damage first, letting a simultaneous pair of touching projectiles damage both tanks.
- **Affects:** P1.S4.

### #27 — Spawn timing and shared reserve contention

- **Date:** 2026-12-13 · **Who:** agent (Codex/GPT-6)
- **Decision:** Time the first enemy arrival for the level interval, with enough time for a full warning. At short intervals, warnings can overlap and each warning reserves a slot under the alive cap. An occupied point extends the warning until it clears, and subsequent arrivals remain spaced by at least the level interval. Eligible player respawns use the reserve in death order, with player index breaking ties. A blocked player spawn waits without consuming a life. Each respawn has a fresh tank ID and retains its player index and upgrades.
- **Why:** The level format allows intervals shorter than the warning. Keeping the roster in order and checking occupancy immediately before placement prevents overlaps. Debiting the reserve on arrival lets a player with a free spawn use the last life while another spawn is blocked. Fresh tank IDs keep the new tank's projectile limit independent of shots still travelling from its previous life.
- **Alternatives:** Serialize enemy warnings, skip occupied spawn points, or debit the reserve when the player dies.
- **Affects:** P1.S5.

### #28 — Navigation refresh and enemy decision points

- **Date:** 2026-12-13 · **Who:** agent (Claude Code/claude-opus-5-5, continuing Codex/GPT-6)
- **Decision:** Distance fields are cached per goal cell inside the world, but are excluded from `hashWorld`. Destroyed bricks are queued and still count as bricks in every field until the next step that is a multiple of 15. At that step the queue is cleared and every field is rebuilt from the current terrain on demand. So a fresh or a warm cache gives the same field. The base footprint blocks navigation positions unless the base is the goal. Brain-driven enemies clip each move at the next cell line, so a speed that does not divide 32 still reaches aligned positions. On the step an enemy spawns, it does not decide. The stuck rule counts steps with a requested move and no change of position. After 30 of them, it draws a free direction and a duration of 30–60 steps from the enemy RNG.
- **Why:** SPEC §6.6 limits recomputation to once every 15 steps per goal, and the plan requires that caching does not change the result. Raiders move at 1.5 px/step and would otherwise never stop exactly on a cell line, where §6.6 says brains decide.
- **Alternatives:** Rebuild a field immediately after any brick is destroyed, with a separate timer per goal. Let brains decide at the nearest line instead of clipping movement.
- **Affects:** P1.S6, P2.S3, P2.S4.

### #29 — Unit test timeout

- **Date:** 2026-12-13 · **Who:** agent (Claude Code/claude-opus-5-5)
- **Decision:** `vitest.config.ts` sets `testTimeout` to 60 s. Test assertions and the performance criteria checked inside tests, such as 3,600 steps in under 3 s, stay unchanged.
- **Why:** An orchestrator verification of P1.S6 ran about nine times slower than an idle run: worker startup took 1.73 s instead of 0.27 s, and the suite took 46 s instead of 5 s. Five CPU-bound tests then passed Vitest's default 5 s limit, and four of them were already in HEAD with the same idle timings (1–2 s). The limit measured host load, not correctness.
- **Alternatives:** Per-test timeouts, which would mean editing existing tests. Shorter simulations, which would weaken them. Fewer workers, which would not help when the host is loaded by other work.
- **Affects:** All subtasks (unit suite configuration).

### #30 — One Playwright worker

- **Date:** 2026-12-13 · **Who:** agent (Claude Code/claude-sonnet-5-5)
- **Decision:** `playwright.config.ts` sets `workers: 1`. No test assertion changed.
- **Why:** Chromium and Firefox render the Phaser canvas with software WebGL (SwiftShader), which is CPU-bound. Two pages rendering at once starve each other, so steps that depend on animation frames (pause, resume, keyboard movement) time out intermittently. One worker made the 16 E2E tests pass in Chromium and Firefox.
- **Alternatives:** Longer timeouts, which would hide the starvation. Running only one browser, which would drop required coverage.
- **Affects:** All subtasks with E2E tests.

### #31 — Game-feel limits and first tuning pass

- **Date:** 2026-12-14 · **Who:** agent (Claude Code/claude-sonnet-5-5, continuing an earlier run)
- **Decision:** Sound limits (8 at once, 40 ms per sound), the particle pool (200, 80 kept free of tread marks), shake (6 px, 200 ms) and the flash rate (3 per second) live in `balance.ts`. No simulation number changes in this subtask: the player crosses the 1152 px field in 1152 / (2.5 px × 60 steps) ≈ 7.7 s, inside the 7–8 s target, and the prototype level (10 raiders, at most 3 alive, one arrival every 2.5 s, raiders firing every 1.25 s at 1.5 px/step) needs at least 25 s of arrivals plus the time to find and shoot each one, which is in the 2–3 minute range by arithmetic. It was not measured with a human player, so P1's play session decides whether to retune.
- **Why:** The targets were already met by the P1.S4–S6 numbers, and changing them would also change the golden simulations without a gameplay reason. The `explosion` event is never emitted by the core yet, so it has an effect and a sound that nothing triggers until P2.
- **Also:** `FieldHandle.objectCount()` does not count the single Graphics object of the effects layer, so the existing leak test (7 objects across 20 restarts) still measures only objects that belong to a world. Reduced motion (`prefers-reduced-motion: reduce`) turns off shake, screen and damage flashes and recoil; particles stay.
- **Alternatives:** Retune speeds blindly; count the effects layer and change the leak test's expected number, which would weaken it.
- **Affects:** P1.S10, P2.S7 (settings can override reduced motion), P2.S13.

### #32 — Playwright timeouts for a loaded host

- **Date:** 2026-12-14 · **Who:** agent (Claude Code/claude-opus-5-5)
- **Decision:** `playwright.config.ts` sets the test timeout to 90 s and the `expect` timeout to 15 s. No spec file, assertion or explicit per-call timeout changed, and `retries` stays 0.
- **Why:** The P1 phase gate failed once in Chromium (`smoke.spec.ts` "renders a styled page with a canvas": `setViewportSize` never returned within 30 s). This is not a code regression. With three CPU-bound processes on the 4-core host, the P1.S9 build (`fe07ab0`, before P1.S10) failed 3 of 18 Chromium runs, and the current build failed 2 of 21, with the same symptom: the page stops producing frames and stops answering. A probe under the same load measured single screenshots taking 14 s, `requestAnimationFrame` taking 3–4 s and resizes taking 2 s, and every one recovered. Software WebGL (SwiftShader) runs on the CPU, so a loaded host stalls it for seconds, and the 30 s and 5 s defaults measured host load, not correctness. This is the same reasoning as #29 for the unit suite. #30 rejected longer timeouts when the suite starved itself with two workers. Here the load comes from outside the suite, and one worker is kept. Under the same load, with the new limits, 21 of 21 Chromium runs passed (the slowest test took 35 s). Disabling audio unlock (P1.S10) made no difference in an idle A/B run.
- **Alternatives:** Retries, which would hide real flakiness. Lowering the game's frame rate or falling back to the Canvas renderer in E2E builds, which would stop testing the real WebGL configuration. Changing the timeouts in spec files, which are tests.
- **Affects:** All subtasks with E2E tests.

### #33 — Details of the projectile upgrades

- **Date:** 2026-12-14 · **Who:** agent (Claude Code/claude-opus-5-5)
- **Decision:**
  - **Events.** `projectileHit` still means that the projectile is gone. A pierce emits no `projectileHit`: the `cellDestroyed` and `tankDamaged` events voice it. A ricochet emits `projectileRicocheted` instead. `explosion` carries `ownerId` and `radius`.
  - **Blast.** It happens on every impact with terrain, the border or a tank, steel and border included. It does not happen when two projectiles cancel each other. "Within the radius" means a distance ≤ the radius: from a brick's centre, or from the nearest point of an enemy's hitbox. The blast does not damage a tank that the same projectile has already damaged, which includes the tank it just hit directly. A tank damaged by a blast also counts as hit, so the projectile flies through it later without damaging it again.
  - **Ricochet.** "Nearest" uses the squared distance between the projectile's centre and each living opponent's centre. It is a tie when the nearest opponent is level with the projectile, or when equally near opponents are on both sides. "Blocked right away" means that brick, steel or the border is within 1/16 px on that side. The projectile turns at the impact point, waits there for the rest of that sub-step, and then moves in its new direction. Its volley line becomes its own centre. If both sides are blocked, the bounce is spent and the projectile disappears.
  - **Twin shot.** The projectile on the up or left side gets the lower id. Both share the id of the first one as `volleyId`, which is what the live-volley limit counts.
- **Why:** SPEC §6.5 lists the effects and their order but leaves these points open. Keeping `projectileHit` as the end of a projectile keeps the existing sound and effect tables right. Damaging each tank at most once per projectile extends the plan's "hits the same tank at most once" to blasts, so one explosive shot cannot take two hit points from a hunter.
- **Alternatives:** Emit `projectileHit` on every impact. Let the blast also damage the tank that was hit directly. Count only steel and the border as blocking a ricochet. Carry the rest of the sub-step into the new direction.
- **Affects:** P2.S2, P2.S10 (simulator), P2.S13.

### #34 — Hunter and forest cover details

- **Date:** 2026-12-14 · **Who:** agent (Claude Code/claude-sonnet-5-5)
- **Decision:**
  - **Visibility.** Players carry `lastFiredStep` (null until the first shot), set when `fireTank` actually fires. An enemy sees a player unless the whole hitbox lies on forest cells, the largest axis between centres is above 128 px and the last shot is more than 60 steps old (a shot at step N keeps the player visible through step N+60). `AiView.visiblePlayers` and `AiView.ahead` both apply it, so raiders and escape shots obey it too. The numbers are in `balance.ts`.
  - **Hunter goal.** At each decision it picks the visible player with the lowest navigation distance (distance field with the player's nearest cell as goal, ties by player order). A player whose cell is unreachable is not a candidate. With none, it goes to the last seen cell until it arrives there or 180 steps have passed since it last saw a player; then it behaves exactly like a raider until it sees one again. It remembers `lastSeen` and `goal` in `BrainMemory`.
  - **Firing.** `AiView.ahead(self, direction, throughBricks)` can ignore bricks. The hunter fires when that trace finds a visible player first (steel and the base stop it), or at a brick that lies on the route to its goal. Raider behaviour is unchanged.
  - Brains now receive the enemy's `BrainMemory` as a fourth argument.
- **Why:** SPEC §6.6 and the plan leave the arrival test, the tie rule and the memory open. A reveal of "one second" after a shot is 60 steps.
- **Alternatives:** Distance by straight line (ignores walls); hunter that stops at the last seen cell without a timeout.
- **Affects:** P2.S3, P2.S4 (the sniper uses the same view), P2.S10.

### #35 — Sniper details

- **Date:** 2026-12-14 · **Who:** agent (Claude Code/claude-opus-5-5)
- **Decision:**
  - **Lines of fire.** A firing position is a cell-aligned position in the same row or column as the target's nearest cell, 6–14 cells away (centre to centre), with no brick, steel or base cell in the two lanes the shot crosses before the target's footprint. "Cheapest" is the cost of the route from the sniper to the position (a forward distance field, because bricks make the two directions differ). Ties go to the first target in player order, then directions in `up, down, left, right` order, then the nearer distance. Positions are chosen again at most every 30 steps, and always at the first decision after a shot. When no position exists for players or the base (a base walled in by brick, for example), the sniper takes the raider's route to the base and gives an announced shot to the bricks on that route.
  - **Aim.** A sniper at a cell with a line of fire on a visible player aims at once, wherever it was heading. It aims at the base the same way unless its current firing position is for a player. It starts aiming only if the gun will be ready when the aim ends: cooldown ≤ 45 steps and no shot of its own in flight. Otherwise it waits there, facing the target. It emits `sniperAiming` (at the muzzle) on the step the aim starts and fires exactly 45 steps later. In between it stays still and faces the aim direction. A brain turns a tank without moving it through the new optional `TankCommand.face`.
  - **Retreat and cornering.** Close means a visible player within 5 cells, by the largest axis between centres. The sniper heads for the position farthest from that player by the same measure, among those it can reach in 6 moves without breaking bricks (breadth-first, ties to fewer moves). Cornered means no reachable position is strictly farther than where it is. Then it fires at a player lined up in front of it, without aiming, with a `quick` shot at 6 px/step (`SNIPER_QUICK_SHOT_SPEED`, the normal enemy projectile speed). An aim in progress is never interrupted.
  - **Stuck rule.** Escape moves of a sniper never fire, so every fast shot is announced.
  - **Aiming line.** The effects layer draws it from the muzzle to the first brick, steel, base or border, through tanks, growing more opaque until the shot. It never blinks, so reduced motion keeps it.
  - **Existing test.** `determinism.int.test.ts` kept its level running for 3,600 steps only because snipers had no brain and sat at their spawn point out of reach. With working snipers, the players' scripted fire killed every enemy and the level was won at step 1,719. The scenario now has the same roster three times over and a reserve of 12; with 4 instead of 12, the players' tanks run out before step 3,600. Every assertion is unchanged: identical events and hashes at every step, 3,600 steps, and the observed event types.
- **Why:** SPEC §6.6 and the plan leave these points open. Only announced fast shots keep the sniper dodgeable (FR-8 counter-play). The integration test checks this on 10 seeds.
- **Alternatives:** Distance from the target to the sniper, which would read the cached field backwards and ignore the cost of bricks in the right direction. Re-aiming at a moving player, which would remove the dodge. Firing unannounced fast shots when stuck. Mark P2.S4 `BLOCKED` over the determinism scenario, which tests determinism and not how long a level lasts.
- **Affects:** P2.S4, P2.S10 (simulator), P2.S11 (balance).

### #36 — Pause screen gains a Settings item

- **Date:** 2026-12-14 · **Who:** agent (Claude Code/claude-sonnet-5-5)
- **Decision:** The pause screen lists Resume, Settings and Quit to title, so volume, language, shake and full screen can be changed during a game (FR-16, FR-17). Going back from Settings returns to the screen that opened it, with the focus on the item that opened it.
  - **Existing test.** `prototype.spec.ts › pauses and resumes` reached "Quit to title" with one ArrowDown, because it was the second item. It now presses ArrowDown twice. Every assertion is unchanged.
- **Why:** SPEC §FR-17 requires the settings to be reachable; players change volume while playing. A pause screen without it would force quitting the run.
- **Alternatives:** Settings only from the title, which loses the run to change volume. Settings as the last item, which makes the destructive Quit the second item.
- **Affects:** P2.S7, P1.S9 test.

### #37 — Two players are picked with left/right on "Start"; player 2 is pale blue

- **Date:** 2026-12-14 · **Who:** agent (Claude Code/claude-sonnet-5-5)
- **Decision:** The title keeps Start, Settings and Credits in that order. Left or right on Start switches between one and two players (the label becomes "Start: two players", and a hint line says so). Confirming Start with two players opens the join screen; with one, it starts at once. The choice is remembered while the page stays open.
  - **Join rules.** Each device takes one place, in the order fire is pressed. Two players start the game as soon as both places are taken. Back on a gamepad releases that gamepad's player, or leaves the screen if it had not joined; Escape releases the keyboard half that joined last, then leaves. The join screen reads device presses itself, so the press that joins does not also confirm a menu item.
  - **Device loss.** Only players whose binding is gamepad-only can be "lost". The session pauses and waits for fire on the same gamepad (once it is connected) or on any device the other player does not use; that device then drives the player. While it waits, menu presses are ignored, because fire is also "confirm"; the mouse can still press "Quit to title".
  - **Grayscale.** `PALETTE.player2` goes from `0x4a86d6` to `0xa4d0ff`, so the two player tanks differ by about 58 grey levels (before: about 20) as well as in colour and in stripes (one for player 1, two for player 2). The HUD shows the same colour and stripes in a badge per player.
- **Why:** Existing tests (P2.S7) fix the order of the title items and that the focus wraps from Credits to Start, so a new title entry would have broken them, and AGENTS.md forbids changing them. The old blue differed from the green by a similar grey level, so the acceptance criterion would have failed in a grayscale screenshot.
- **Alternatives:** A "Two players" item (breaks the existing menu tests); a mode choice screen before every start (extra step for the common one-player case). A mouse user can pick the count by Tab and the arrow keys only; a click on Start starts the chosen mode.
- **Affects:** P2.S8, P2.S9 (campaign start uses the same bindings), P2.S12 (final art must keep the grey-level difference).

### #38 — Campaign flow: a held intro, a locked upgrade screen, and presses by device

- **Date:** 2026-12-14 · **Who:** agent (Claude Code/claude-sonnet-5-5)
- **Decision:**
  - **Level intro.** It is a caption over the field (`.intro`, a polite live region), not a menu screen. The session holds the simulation for `LEVEL_INTRO_MS` (3.5 s, in `balance.ts`) of frame time, not counting time spent paused. Fire or any direction press ends it earlier; a fire press also clears the held input so it does not shoot. `back` and `pause` do not end it. `advance()` (scripted runs) ends it at once. The caption shows "Level N of 8: name", the enemy types that appear for the first time (`newEnemyKinds`, from the campaign list) and, when storage refused the autosave, "Your progress could not be saved on this device."
  - **Upgrade screen.** Three cards per player, one half per player, each half a `listbox` whose selected card is `aria-activedescendant` and whose choice is also written as text ("Player 1 chose Ricochet. Waiting for player 2."). Each device moves and confirms only for the player whose binding uses it; a mouse click picks a card for the half it is in. `Devices` gained `movePresses()` (direction presses by device, keyboard half or gamepad) next to the existing `presses()`; `DevicePress` is unchanged. Fire presses are ignored for `UPGRADE_LOCK_MS` (0.5 s) after the screen appears, so the last shot of the level does not pick a card. A player with nothing to offer has no cards and nothing to wait for. The next level starts when `chooseUpgrade` has settled every pick.
  - **Save.** `beginLevel` saves the run each time a level starts: first level, next level, retry, and continue. A new run clears the old save first. Victory clears the save and keeps the higher best score; losing and quitting keep the save of the level's start. Start asks first when a save exists ("Keep the saved run" comes first and has the focus). "Continue" is a title entry shown only with a save, before Start; the title lists the best score when it is above 0.
  - **Prototype stand-in.** `src/levels/index.ts` exports `CAMPAIGN`, the prototype eight times, until P2.S11. `App` plays a level on its own (`start`, used by the hook and playtests) without any of the above; the campaign is `showTitle → Start/Continue`.
  - **Hook.** `__tankforge.winLevel()` and `loseLevel()` finish the current level in one step; the snapshot gains `run`, `intro`, `upgrade` and the players' derived stats.
- **Why:** The existing P1/P2 tests, which cannot be changed, press Start and expect the game at once (`screen === 'game'`, no `[data-screen]`). A caption that holds the game keeps them valid and still gives the intro. The first version also cleared the input when the intro ended by time, which dropped keys held during the intro (the two-player movement test caught it), so only a fire press clears it now.
- **Alternatives:** A modal intro screen (would change six existing E2E tests); one DOM focus ring for the upgrade screen (cannot say which player moved); playing the next level without any lock on the cards.
- **Affects:** P2.S9, P2.S11 (campaign list), P2.S13.

### #39 — Axe runs in legacy mode in the E2E tests
- **Date:** 2026-12-14 · **Who:** agent (claude/sonnet-5.5)
- **Context:** `AxeBuilder.analyze()` opens a second blank page for every run. On Chromium with software WebGL that `newPage` call is slow (about 20 s per run) and sometimes stalls for minutes, so `a11y.spec.ts` took 2.6 min on the P2.S8 commit and timed out at its 300 s limit once P2.S9 added one more axe run (the confirm dialog). The first P2.S9 attempt was killed by the orchestrator's one-hour limit while fighting this.
- **Decision:** `setLegacyMode(true)` in the axe helpers of `a11y.spec.ts` and `campaign.spec.ts`. Same rules, same tags, same `serious|critical` filter; no assertion changed. The page has no iframes, which is the only thing legacy mode does not cover. The test now takes about 1 min in Chromium.
- **Alternatives:** Raising the 300 s timeout (does not fix the stall); splitting the test per language (the Spanish pass depends on the saved run left by the English pass).
- **Affects:** P2.S9 and every later subtask that runs axe.

### #40 — Reachability rules, the bot, and `tsx`
- **Date:** 2026-12-14 · **Who:** agent (Claude Code/claude-sonnet-5-5)
- **Decision:**
  - **Rules.** `level/reachability.ts` runs inside `validateLevel` once the document is otherwise valid, with the navigation `DistanceField` (bricks passable, steel and water not; a route needs a free 2×2 position, so a one-cell gap is no route). `unreachableBase` is an error per enemy spawn. `isolatedPlayer` is a warning per player spawn with no route to any enemy spawn. `exposedBase` is a warning per enemy spawn whose footprint lines up exactly with the base (same rows or columns) with no brick or steel between, using the same `clearLine` as the sniper (now a free function in `ai/view.ts`; `AiView.clearLine` calls it). A spawn offset by a cell is not reported. Warnings come back in `warnings`; `ok` stays true.
  - **Bot.** `tests/support/bot.ts` plays through `PlayerInput`, decides from the field as it was 12 steps ago and moves from where it is now. It dodges enemy shots, announced sniper shots and guns that are about to fire along their facing, returns to the base when an enemy is within 9 cells of it, and otherwise heads for the nearest enemy (or, with none, waits near the base). It fires when an enemy is in its line of fire, and at bricks ahead on its way. It has no randomness. It stays weak against enemies that line up with it from close range (it cannot dodge in time), so its win rates are for comparing levels, not for predicting a person.
  - **Simulator.** `npm run sim:campaign` runs `tsx scripts/sim-campaign.ts`. Each level starts with a fresh reserve (the real run carries the reserve over) and with the first N entries of a fixed list (`rapidFire, armor, piercing, engine, ricochet, shield, explosive`), the same for both players. It prints win rate, median duration, median base hit points and the cause of each defeat (base, lives, time; time limit 10 minutes). 8 levels × 20 seeds take about 10 s.
  - **Dependency.** `tsx` (MIT) is a development dependency, as the plan asks.
- **Why:** Reuse of `navigation.ts` and `clearLine` keeps one idea of "route" and "line of fire" for the editor, the enemies and the tools.
- **Alternatives:** Reporting `exposedBase` for any partial alignment (noisy on legitimate layouts); carrying the reserve between simulated levels (it would make each level depend on the one before).
- **Affects:** P2.S11 (balance), P3.S4 (live validation shows these problems).

### #41 — The eight campaign levels and their measured balance
- **Date:** 2026-12-14 · **Who:** agent (Claude Code/claude-opus-5-5)
- **Decision:**
  - **Levels.** `src/levels/campaign/01.json`–`08.json` follow the plan's table (ideas, enemy kinds and counts). The base moves between levels (left, right, top, bottom-left, bottom-right, top-left, centre, right keep). Difficulty is set per level with the map, the spawn points, the roster order and `spawnIntervalSteps`; `balance.ts` did not need any change. The roster order matters: enemy *i* appears at spawn *i* mod the number of spawns, so it decides which spawn each sniper or hunter uses.
  - **Names.** The stored `name` is the English name. `levelName()` in `src/levels/index.ts` shows `campaign.level1`–`level8` from `en.ts`/`es.ts` for the campaign's own levels (matched by identity) and the stored name for any other level. The level intro uses it.
  - **Tests.** `campaign.int.test.ts`: "two independent routes" parks a 2×2 tank (as steel) at every cell-aligned position more than 4 cells (largest axis between top-left cells) from the base and every spawn, and checks that every enemy spawn still reaches the base with bricks passable (the navigation distance field). "Alike" compares the terrain with the base and spawns drawn in, cell by cell, against the other level as is, mirrored left-right, top-bottom and both, ignoring cells empty in both. `campaign.slow.test.ts` asserts, over seeds 0–19: level 1 ≥ 80 % for one player; every level ≥ 15 % for one player and ≥ 25 % for two; level 8 the hardest or second hardest for one player. It takes about 90 s, so it carries its own 4-minute timeout.
  - **Duration.** Levels 2–8 have one-player medians of 94–113 s. Level 1 has 83 s: 8 raiders (plan) at the longest interval the validator accepts (600 steps, first spawn at step 600) cannot last 90 s when the player wins. It is the learning level, so it stays short instead of getting more enemies than the plan's table.
  - **Simulator output** (`npm run sim:campaign`, then `-- --players 2`):

```
Bot, 1 player, 20 seeds per level
Level  Name          Win rate     Median  Base HP  Defeats
1      First Light   95% (19/20)  83 s    3        base 0, lives 1, time 0
2      Steel Divide  60% (12/20)  112 s   3        base 0, lives 8, time 0
3      Greenwood     55% (11/20)  98 s    3        base 0, lives 9, time 0
4      Two Fords     45% (9/20)   113 s   3        base 0, lives 11, time 0
5      Long Halls    45% (9/20)   94 s    1        base 6, lives 5, time 0
6      Mason Maze    40% (8/20)   99 s    3        base 0, lives 12, time 0
7      Crossfire     30% (6/20)   101 s   3        base 0, lives 14, time 0
8      Iron Keep     25% (5/20)   106 s   3        base 0, lives 15, time 0

Bot, 2 players, 20 seeds per level
Level  Name          Win rate      Median  Base HP  Defeats
1      First Light   100% (20/20)  83 s    3        base 0, lives 0, time 0
2      Steel Divide  100% (20/20)  113 s   3        base 0, lives 0, time 0
3      Greenwood     100% (20/20)  100 s   3        base 0, lives 0, time 0
4      Two Fords     95% (19/20)   115 s   3        base 1, lives 0, time 0
5      Long Halls    100% (20/20)  96 s    3        base 0, lives 0, time 0
6      Mason Maze    100% (20/20)  147 s   3        base 0, lives 0, time 0
7      Crossfire     100% (20/20)  110 s   3        base 0, lives 0, time 0
8      Iron Keep     100% (20/20)  123 s   3        base 0, lives 0, time 0
```

- **Why:** The plan leaves the exact route, likeness and duration rules open. A parked tank is the obstacle a player meets; mirrored comparison catches a level that is another one flipped. Two bots win almost everything because they share four respawns and cover two lanes; the target there is only a floor.
- **Alternatives:** Changing `balance.ts` (not needed: maps and rosters reached every win-rate target); raising level 1 to 9 or more raiders to reach 90 s (departs from the plan's table); raising the validator's 600-step interval limit (a SPEC rule).
- **Affects:** P2.S11, P2.S13 (regression baseline), any later change to the bot, the AI or `balance.ts` (re-run `npm run test:slow`).

### #42 — P2.S12 blocked: Kenney asset pack missing

- **Who:** agent (claude/sonnet-5.5)
- **Decision:** `assets-src/kenney_topdownTanksRedux.zip` is not present (only `assets-src/README.md`). Per DECISIONS #12 and the PLAN, P2.S12 is marked `BLOCKED`; nothing was downloaded and no `STOP.md` was written.
- **Why:** Agents must not download the pack; the user provides it.
- **Alternatives:** Downloading it ourselves (forbidden by #12).
- **Affects:** P2.S12 only; no other subtask depends on it. Re-run once the zip is in place.

### #43 — Golden runs, performance test, screen cues and the README

- **Date:** 2026-12-14 · **Who:** agent (Claude Code/claude-sonnet-5-5)
- **Decision:**
  - **Golden runs.** `tests/golden/runs.json` holds four runs recorded by `npm run golden:update` (`scripts/golden-update.ts`, which plays the P2.S10 bot and stores what it did): level 1 (one player, no upgrades, seed 101, 5,462 steps, won), level 3 (one player, rapid fire and armor, seed 303, 5,952 steps, lost), level 5 (two players, three upgrades each, seed 505, 5,803 steps, won) and level 8 (one player, every upgrade at its maximum, seed 808, 7,419 steps, won). Each stores its inputs as "input × steps" (`tests/golden/codec.ts`: `5xU1-0` is five steps of player 1 up and firing, player 2 idle), the world hash every 600 steps and the final hash. The runs reference campaign levels by index, so a change to a campaign map, the AI, `balance.ts` or the simulation changes a hash on purpose: re-record with `npm run golden:update` only with a new entry here that says why the new result is right. This entry is the baseline.
  - **Browser replay.** The E2E hook gained `hash()` (`hashWorld`) and `start({ upgrades })` (App `StartOptions.upgrades`, default none, so every existing caller is unchanged). `e2e/golden.spec.ts` replays all four runs in Chromium and Firefox, in chunks that end on every multiple of 600 steps, and compares every checkpoint and the final hash with the file. All four matched Node in both browsers.
  - **Performance test.** `tests/performance.int.test.ts` (not in `src/core`, whose lint forbids `performance`) runs 3,600 steps with two players with every upgrade at maximum and nine enemies on the field. Nine is the cap with two players (`maxAlive` 8 + 2 − 1, `spawner.ts`); the level format allows at most 8. The players fire only now and then, because enemies would otherwise never reach nine. The budget is 3 s; the best of up to three runs counts, since a busy host can stall one run while the code costs the same.
  - **Screen cues.** Two sounds that no simulation event owns: `upgradePick` (a card was confirmed) and `levelStart` (a level intro appears). `Sfx.cue(id)` plays them through the same limits and the same mute as event sounds; `App` calls it through the optional `EventSink.cue`. The upgrade pick has no new visual effect: the card screen already shows the choice as text and as a highlighted card (P2.S9).
  - **Flash limit.** A new test in `effects.test.ts` plays 3,600 steps with two players with every upgrade at maximum against 8–9 enemies and checks, with the literal 3 of NFR-7 and not the constant, that no one-second window holds more than three flash starts. Changing `MAX_FLASHES_PER_SECOND` to 6 fails it.
  - **README.** It now explains what the game is, the controls, development with every command, the golden runs and publishing on GitHub Pages step by step.
- **Why:** The plan asks for golden runs that replay stored inputs, so that changing the bot does not move them, and for one of them to be checked in the browsers.
- **Alternatives:** Hashing the bot's own play in the test (it would follow every bot change); recording the golden runs with the same seeds and no upgrades only (it would not exercise ricochet, explosions, piercing or the shield).
- **Affects:** every later change to the simulation, the AI, `balance.ts` or a campaign level, which must re-run `npm test` and re-record only with a new entry.

### #44 — Final art: atlas, fallback and E2E adaptation

- **Date:** 2026-12-16 · **Who:** agent (Claude Code/claude-sonnet-5-5)
- **Decision:** The pack was provided, so #42's block is lifted. Sprites are packed into `public/assets/atlas.png` by `scripts/build-atlas.mjs`; water, base, projectiles and the spawn marker stay code-drawn. The E2E checks that compared code-drawn colours now compare atlas pixels. The grayscale test keeps its grey-level difference (> 40) and replaces the "second stripe" marking, which the sprites do not have, with a hue check (player 2 is blue, player 1 green). The spawn-marker check compares centre, outline and ground (the marker pulses in alpha) instead of exact colours.
- **Why:** The atlas sprites have no stripes; the two tanks still differ in grey level and hue (DECISIONS #20 intent).
- **Alternatives:** Adding stripes to the sprites (alters Kenney art).
- **Affects:** P2.S12.

### #45 — Editor document model

- **Date:** 2026-12-16 · **Who:** agent (Claude Code/claude-sonnet-5-5)
- **Decision:** `EditorDocument` is immutable; every operation returns a new document, or the same object when nothing changed (which is how the session avoids empty undo steps). `EditorSession` (tools.ts) owns the history and one stroke = pointer down to `endStroke` = one step; `apply()` is one step for settings, clear and similar. Rules that SPEC leaves open: (1) a new document has one enemy spawn at (0,0), no base or player spawns, 6 raiders, `maxAlive` 3, normal pace; (2) under the base only empty ground is allowed, under any spawn forest is also allowed (as `validateLevel` does), so placing a base clears everything below it and placing a spawn clears brick, steel and water; (3) a placement that would overlap another, or a 7th enemy spawn, is refused and the document returned unchanged; positions are clamped so the 2×2 area fits; (4) the last enemy spawn cannot be removed; (5) roster counts are clamped to 0–20 each and 40 in all, a draft may hold 0 enemies (`toLevel` reports `emptyRoster`) and any count change regenerates the order with `spreadRoster` (position (2n+1)/2count, ties by raider, hunter, sniper); (6) "clear" empties the terrain only; (7) `toLevel` trims the name and reports an incomplete draft as a `schema` error, `missingParts` says what is missing; (8) a custom `spawnIntervalSteps` (campaign) is kept as is, `paceOf` returns undefined for it. Tests that need the campaign import it through `tests/support/campaign.ts`, because the layer lint only lets `src/editor/model` reach `src/core` and `tests/support`.
- **Why:** Keeps invalid drafts unrepresentable where it is cheap, and leaves the rest to the one validator (FR-20).
- **Alternatives:** Allowing overlapping placements and letting validation flag them (more invalid states to explain in the UI); a mutable document with command objects for undo (more code, same behaviour).
- **Affects:** P3.S3, P3.S4, P3.S5, P3.S8.

### #46 — Link codec details

- **Date:** 2026-12-16 · **Who:** agent (Claude Code/claude-opus-5-5)
- **Decision:**
  - **What it encodes.** `encodeLevel(level)` returns the value of the `map` parameter, `1.<payload>`; P3.S7 adds `#map=` and the page address. The JSON is rebuilt field by field in the format's order, so nothing outside the format reaches a link. `decodeLevel(text)` takes the same value.
  - **Order of checks.** More than 8,192 characters → `tooLarge`. A version written without leading zeros, then a dot, or else `corrupt`. A version other than 1 → `unsupportedVersion`, checked before the payload, so a newer format may spell its payload differently. Then canonical base64url (alphabet `A–Z a–z 0–9 - _`, no padding, no length ≡ 1 mod 4, no stray bits in the last character), raw DEFLATE, strict UTF-8 (`TextDecoder` with `fatal`) and `JSON.parse`: any failure → `corrupt`. A JSON value that `validateLevel` rejects → `invalidLevel`, with its `problems`. Trailing data after the DEFLATE stream and a truncated stream are `corrupt` (browsers and Node both reject them).
  - **Limit.** Output bytes are counted per chunk read and the stream is cancelled once the count passes 65,536 (`tooLarge`). Input is handed to the decompressor 128 bytes at a time, so an implementation that inflates a whole input chunk eagerly still produces at most about 130 KB before the check.
  - **Errors.** The write side's rejection is observed at once and cancels the read side, so a read cannot wait forever and nothing rejects unhandled. A missing `DecompressionStream` is `corrupt`.
  - **Bomb test.** It wraps the real `DecompressionStream` and counts what the decoder reads. It does not measure bytes written: Node accepts writes into its buffer without waiting, so that count says nothing about how much was inflated.
  - `src/core/web-globals.d.ts` declares `TextDecoder` and `DecompressionStream` for the core type check; the unused `atob` declaration was removed (base64url is coded by hand, to enforce the canonical form).
- **Why:** SPEC §7.3 and the plan fix the format and the error names, but not the order of the checks or what text the functions take.
- **Alternatives:** Taking the whole fragment (`#map=…`) in the codec, which ties it to URL parsing; `atob` after replacing `-_` (accepts padding and stray bits unless checked separately); checking the version after decompression (a newer link would be reported as corrupt).
- **Affects:** P3.S2, P3.S7.

### #47 — Editor screen: layout, input and entry point

- **Date:** 2026-12-16 · **Who:** agent (Claude Code/claude-sonnet-5-5)
- **Decision:**
  - **Entry.** "Level editor" is the last item of the title menu (after Credits), so the keyboard positions that the existing E2E tests use for Start, Settings and Credits do not move. It opens `editor-start`: "New empty level" or a copy of one of the 8 campaign levels (`fromLevel` copies, so the campaign is never touched). The copy keeps the level's visible (localized) name as the document name.
  - **Layout.** The palette is in the 80 px bar (two rows of buttons, groups: terrain, place, brush, edit, Exit); the field below stays whole at 1024×640. The editor is a `section[data-screen=editor]` appended to `#ui`, not shown through the `ScreenManager`: that one cancels Enter and Space on its layer, and the toolbar needs their native button behaviour. For that, `#ui` is now `pointer-events: none` (before, it covered the canvas and would have swallowed every click on the field); screens, the HUD and the editor bar set their own.
  - **Drawing.** `FieldHandle.showEditor(view)` takes a plain `EditorFieldView` (terrain rows, base, spawns, pointer preview); `render/editor-renderer.ts` draws it with the game's textures, redrawing only changed cells, plus a faint grid and the preview. `FieldHandle.canvas` is the element the pointer is read from (DOM pointer events with pointer capture; `editor/view/pointer.ts` converts to cells for any displayed size).
  - **Input.** Left paints and right erases (the tool comes back after the stroke). `1`–`5` terrain (brick, steel, water, forest, erase), `B` base, `P` player spawn (a second `P` switches to player 2), `E` enemy spawn, `[` and `]` brush 1 and 2 (also with AltGr, which many layouts need), Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z (Cmd on a Mac). Nothing acts while the target is an input, select or textarea, nor while the leave question is open. Letters and digits are read from `event.key`, so they follow the layout. The game's own keyboard reader still sees these keys, so the editor calls `resetInput` when it opens and when it closes: a press recorded in the editor must not start a game on the title.
  - **Leaving.** `dirty` is "the document is not the one opened or last saved" (a reference check, so undoing back to the start is clean; `markSaved()` is for P3.S6). A dirty Exit or Escape shows an in-page dialog (Keep editing has the focus; Escape keeps editing; Tab stays inside). `beforeunload` calls `preventDefault` while dirty (`returnValue` is deprecated).
  - **Hook.** `state().editor` carries tool, brush, undo/redo availability, dirty, confirming, name, terrain, base, spawns and enemy counts; `state().screen` is `editor` or `editor-start`.
  - **Not here.** The name field, the enemy counts and the validation list are P3.S4; the shortcut guard for typing is already in place and tested with an input element.
- **Why:** The plan leaves the exact layout and keys open; the choices keep the existing screens and tests intact and the field whole.
- **Alternatives:** Editor item right after Start (shifts positions used by existing E2E tests); a side panel (shrinks the field at 1024×640); `window.confirm` for leaving (unstyled, not testable with the hook, blocked in some embeddings).
- **Affects:** P3.S4, P3.S5 (playtest must keep the `EditorSession` alive while the game runs), P3.S6, P3.S7, P3.S8.

### #48 — Title menu tests updated for the Editor item

- **Date:** 2026-12-16 · **Who:** agent (Claude Code/claude-sonnet-5-5)
- **Decision:** `menus.spec.ts` "reaches every screen with the keyboard only" and "… with a gamepad only" assumed the title menu ended at Credits (focus wraps from Credits to Start). The plan adds "Editor" to the title screen (P3.S3), so the menu now ends at the editor. The two tests keep every assertion and gain one extra step: the keyboard test checks that the focus goes from Credits to "Level editor" and then wraps to Start; the gamepad test presses Down twice after Credits. No assertion was removed or relaxed.
- **Why:** A menu with a new item needs one more step to reach the wrap-around; the behaviour tested (wrap, no stray fire into the game) is unchanged.
- **Alternatives:** Putting the editor before Settings (shifts three more tests and the confirm flow).
- **Affects:** P3.S3.

### #49 — Level panel and live checks

- **Date:** 2026-12-16 · **Who:** agent (Claude Code/claude-sonnet-5-5)
- **Decision:**
  - **Where.** The settings and checks live in a drawer over the right 31% of the field, closed by default so the field stays whole (DECISIONS #47). A "Level" button in the bar toggles it and always shows a short status ("4 to do", "ready", "checking…"). A drawer over the field was chosen over a side panel (shrinks the field at 1024×640) and over more bar rows (the bar has room for two).
  - **Checks.** `view/problems.ts` `checkDocument` lists, in order: things still to do (`base`, `player1`, `player2`, `name`), then errors, then warnings. `todo` is a fourth kind next to the validator's `error` and `warning`: it blocks play like an error but is worded and styled as a checklist item, so an empty level does not look like a failure. The validator runs only when base and both spawns are placed (as `toLevel` already requires). An empty name is the new code `name` (a todo) instead of the validator's `schema`, which is skipped in that case. `canPlay(document)` in `model/document.ts` is the one rule for playing and sharing (`toLevel(document).ok`); the Play and Share buttons are disabled while a validation is pending, when `checkDocument` is not ok, and `run()` asks again before acting.
  - **Timing.** `LiveValidation` runs the check 200 ms after the last change (a stroke is one run). Meanwhile Play and Share are disabled with "being checked".
  - **Locating.** Picking an entry marks its 2×2 cell on the field (`EditorFieldView.marks`, a dark and pink double frame); a `todo` entry instead picks the tool that places the missing part. Picking again lets go. The mark goes away when the problem is fixed.
  - **Announcing.** The summary sentence sits in an `aria-live="polite"` region without `role="status"` (the existing status region keeps announcing tool changes); it is only rewritten when its text changes.
  - **Settings fields.** Name, one number per enemy type, maximum alive and pace use native inputs and a select, so the keyboard works natively; each input is one undo step. A field being typed in is not rewritten until it is left (`change`), when clamped values are shown as kept.
  - **Play and Share buttons.** They exist now because the enabling rule belongs to this subtask; they call the optional `play` and `share` dependencies, which P3.S5 and P3.S7 wire.
- **Why:** The plan fixes the behaviour, not the layout or the "todo" wording.
- **Alternatives:** Opening the panel at start (covers the field and breaks the full-width strokes of existing tests); validating on every change (hundreds of runs per stroke).
- **Affects:** P3.S5, P3.S6, P3.S7, P3.S8.

### #50 — Playtest: single-level mode and how the editor is kept

- **Date:** 2026-12-16 · **Who:** agent (Claude Code/claude-sonnet-5-5)
- **Decision:**
  - **Single-level mode.** `App.start` keeps its meaning (one level, no run, no saving) and now shares a private `startSingle(options, single)` with the playtest. `single` only says how the game ends: the second result button and the pause entry read "Edit" / "Back to the editor" and go back to the editor instead of the title. `restart()` reuses the same options, so "Play again" takes a new seed from `nextSeed` (the options carry none). There is no run, so nothing reaches `RunStorage`: the saved run and the best score are untouched (tested in `single-level.test.ts`). P3.S6 and P3.S7 reuse `startSingle` with their own `quit`.
  - **Keeping the editor.** `EditorScreen.suspend()` hides the element, clears the field's editor view and stops reacting to keys and the pointer; `resume()` shows it again. No listener is added or removed on the way, so going back and forth cannot accumulate any. `App.endSession` leaves the editor alone while `playtesting` is set; leaving by the title, or opening another editor, disposes it as before.
  - **Players.** The panel has "Play" (one player) and "Play with two players". `T` plays with the last number picked. Two players go through the join screen the first time; the bindings are remembered in the app until the editor is closed (`playtestBindings`). Back on the join screen returns to the editor.
  - **Score and upgrades.** Not kept: a playtest has no upgrades and shows the HUD score of the level only (no run).
- **Why:** FR-24 and the plan; one generic mode avoids a second path through `GameSession`.
- **Alternatives:** Disposing and rebuilding the editor from its document (loses the undo history); a second `GameSession` owner outside `App` (duplicates the wiring).
- **Affects:** P3.S6, P3.S7.

### #51 — Level library: storage shape, screens and saving

- **Date:** 2026-12-16 · **Who:** agent (Claude Code/claude-sonnet-5-5)
- **Decision:**
  - **Storage.** `platform/level-store.ts` `LevelLibrary` keeps `tankforge.levels` as `{ levels: [{ id, draft, document }] }`, where `document` is the editor document (so a draft with no base or spawn can be kept). Ids are base-36 counters chosen after re-reading. Every change reads the storage again just before writing (two tabs), and a failed write leaves the old value. The limit (50) is `LIBRARY_MAX_LEVELS` in `balance.ts`; saving over an existing level is allowed at the limit, adding or duplicating is refused with `limit`.
  - **Reading.** Each level is decoded on its own (document shape field by field, ids, a `draft: false` level must pass `canPlay`, duplicated ids and anything past 50 are counted as unreadable). Reading deletes nothing; the next successful write stores only the readable ones, which is the "user saves something" moment. The screen says how many were left out.
  - **Draft or playable.** Decided by `canPlay` when saving. A draft cannot be played from the library (its page has no Play, and says why); Edit opens it.
  - **Save in the editor.** A "Save" button (in the Edit group) and Ctrl/Cmd+S. It saves over the level the editor was opened from, or over the one it saved before, else adds a new one. Success calls `markSaved()`; failure leaves the document dirty and shows the reason in a visible status note (`editor-save-note`, cleared on the next change; `state().editor.saveNote` in the hook). The title menu is unchanged: "My levels (n)" is the second item of the editor start screen.
  - **Screens.** `ui/screens/library.ts`: a grid of one button per level (thumbnail canvas, name, "Draft" tag; the button's `aria-label` carries the text alternative), then a page per level (Edit, Play, Play with two players, Rename, Duplicate, Delete, Back), a delete question where Keep has the focus, and a rename page whose text field takes the focus and stops key events from reaching the screen layer (which cancels Space and Enter). Everything but typing a new name works with the menu presses, so keyboard and gamepad reach it; Escape or back goes up one level. Playing a saved level reuses `startSingle` and returns to the level's page.
  - **Thumbnails.** `ui/thumbnail.ts`: `thumbnailPixels` (pure, 3 px per cell) drawn with `putImageData`; no canvas means no picture, and the text alternative stays.
- **Why:** The plan fixes the goals and tests, not the format or flow. Keeping documents lets drafts with errors round-trip.
- **Alternatives:** Storing `Level` (cannot hold an incomplete draft); one button row per level (hundreds of focus stops); a Library item on the title (shifts keyboard positions that E2E tests use).
- **Affects:** P3.S7 (Copy link in the library), P3.S8.

### #52 — Sharing by link: flow, "in progress" and the new menu item

- **Date:** 2026-12-16 · **Who:** agent (Claude Code/claude-sonnet-5-5)
- **Decision:**
  - **Link.** `app/shared-link.ts`: `buildShareUrl(href, value)` is the page's current address without its fragment, then `#map=<value>` (so it works locally and under any folder; the query is kept). `mapFromHash` finds the `map` parameter in a fragment; a fragment without it is left alone. The page's address and clipboard are behind `LinkHost` (`createLinkHost(window)` in `browser.ts`); `App` takes it as the optional `links` dependency and `App.watchLinks()` (called by `main.ts` after the title) reads the address once and then on every `hashchange`. The fragment is removed with `history.replaceState` before decoding; if several links arrive close together the newest wins (a counter drops the older decode).
  - **Copy.** `navigator.clipboard.writeText`; when it fails the link is shown in a read-only, selected field: in the editor a labelled field (`editor-link-field`, `state().editor.shareLink` in the hook) that goes away with the next change; in the library a page (`library-link`). The editor's Share button and the library's new "Copy link" item (not shown for drafts) are the two entry points; both need a valid level.
  - **Preview.** `ui/screens/shared-level.ts`: `shared` screen (thumbnail, name, enemy counts, warnings count, a note that nothing is saved; Play, Play with two players, Edit a copy, Cancel), `shared-error` (one text per codec error, one button to the title) and `shared-leave`. The name goes through `textContent` only. Play uses `startSingle` and returns to the preview ("Back to the shared level"); Edit a copy opens the editor on `fromLevel(level)` (not dirty, not saved).
  - **"A game or unsaved changes".** A session that is running or paused, or an editor whose document is dirty (a playtest counts as a game). Then the game is paused (or the editor suspended) and `shared-leave` asks; "Keep what I was doing" puts the pause menu or the editor back, "Open the shared level" goes on. An error link asks the same question. Between the levels of a campaign (upgrade, retry and victory screens) nothing is asked: the run is already saved and continues from the title.
  - **Snapshot.** `AppSnapshot.screen` is `editor` only while the editor is not suspended; a suspended editor (playtest or question) reports the screen on top.
  - **Library page.** "Copy link" is a new item after "Play with two players", so `app-library.test.ts › is usable with a keyboard or a gamepad only` goes down one more step to reach Delete (as in #48: no assertion removed).
- **Why:** The plan fixes the behaviour (FR-26, NFR-5), not where the link lives or what counts as work in progress.
- **Alternatives:** Reading `location` directly from `App` (untestable without a browser); asking also between campaign levels (needs restoring screens that tick); a "Copy link" at the end of the library page (next to Back, away from the other actions).
- **Affects:** P3.S8.

### #53 — Back to the code-drawn art

- **Date:** 2026-12-16 · **Who:** user
- **Decision:** remove the Kenney sprite atlas added by P2.S12; every texture is drawn by code again. The atlas, its build script, its tests and the `pngjs` development dependency are gone.
- **Why:** after playing both, the user prefers the code-drawn look: clearer bricks, tank direction and contrast.
- **Alternatives:** keep the atlas (rejected by the user).
- **Affects:** P2.S12 (its atlas acceptance criteria and tests no longer apply), DECISIONS #12.

### #54 — Stabilising the editor leak test

- **Date:** 2026-12-16 · **Who:** user (asked), agent
- **Decision:** the object and listener count is read after two rendered frames, and the test has three times the default time. The assertions are unchanged.
- **Why:** the field removes the game's objects on the frame after the screen changes, and eleven trips on SwiftShader can exceed 90 s. 3 of 10 repetitions failed.
- **Affects:** P3.S5.

### #55 — Campaign enemy settings

- **Date:** 2026-12-16 · **Who:** user
- **Decision:** Settings gains "enemies at once" (level default or 1–8) and "spawn pace" (level default, slow, normal, fast). They override campaign levels only, from the start of the next level. Editor, library and shared levels keep their own values.
- **Alternatives:** every game; only the initial values of new editor levels.
- **Affects:** FR settings; the campaign difficulty ranges (DECISIONS #41) hold only for the defaults.

### #56 — Campaign grows to thirteen levels

- **Date:** 2026-12-20 · **Who:** user
- **Decision:** Five levels are appended (9–13). They take only a general idea (slanted steel, canals, ponds, a walled gatehouse, a river) and are drawn from scratch; no map of another game is copied. The bot takes twelve upgrades. The last offers may hold fewer than three cards.
- **Alternatives:** slightly altered copies of existing maps (rejected: still derivative); inserting them between the current levels (rejected: moves saved runs and golden runs).
- **Affects:** FR-9, FR-10, FR-12.

### #57 — A fourth enemy, the runner, in the editor only

- **Date:** 2026-12-23 · **Who:** user
- **Decision:** New enemy type `runner`: speed 3, 1 hit point, 200 points, goes for the base and shoots players only to get free. It can be placed in editor and shared levels; no campaign level uses it yet. The level format stays version 1.
- **Alternatives:** add it to the campaign at once (deferred until it has been playtested).
- **Affects:** FR-8, FR-22.

### #58 — A fifth enemy, the rival, in the editor only

- **Date:** 2026-12-24 · **Who:** user
- **Decision:** New enemy type `rival`: the figures of a player without upgrades, 500 points, behaviour that imitates a person (dodge, lead aim, stay out of sights while unable to shoot, forest ambush, choice of target, delayed reactions). It sees only what a player could. At most two are alive (first one, raised after playtesting); the next waits. It reacts after 0.1 s (first 0.2 s). Editor and shared levels only.
- **Alternatives:** parrying shots, flanking, feints and loopholes (left for after playtesting).
- **Affects:** FR-7, FR-8.

### #59 — A sixth enemy, the butcher, in the editor only

- **Date:** 2026-12-24 · **Who:** user
- **Decision:** New enemy type `butcher`: speed 1.75, 4 hit points, one slow shot every 1.5 s, 600 points, one alive at once. It crushes the brick it drives over. When a player is in line it warns for 0.5 s (a yellow line shows the path), then charges at speed 4 until something stops it: a player loses one hit point (shield and armor work as against a shot); steel, water, the base or the border stun it for 1.5 s. It rests 3 s between charges. On its last hit point it walks at 2.25 and warns for 0.3 s. Editor and shared levels only.
- **Alternatives:** front armor, a fan shot and ignoring players to ram the base (left out: hard to read, or too frustrating).
- **Affects:** FR-7, FR-8.

### #60 — Campaign grows to eighteen levels, and enemies appear away from the base

- **Date:** 2026-12-24 · **Who:** user
- **Decision:** Levels 14–18 are new (Hidden Grove, Iron Stairs, Marshland, Twin Rivers, Great Forge), drawn from scratch. They bring the runner (14), the butcher (15) and the rival (16) into the campaign, which replaces "editor only" in #57, #58 and #59. No enemy spawn is fewer than 24 moves (ignoring walls) from the base, and a test enforces it; the spawns of levels 9 (8 and 10 moves before) and 11 (16 and 18) moved. Levels 1, 3, 5 and 8 are unchanged, so the golden runs stay as they were.
- **Upgrades:** there are 16 stacks and 17 level changes, so level 18 starts without a choice; the run already handled an empty offer. The simulation bot takes all 16.
- **Balance:** bot wins over seeds 0–19 with one player: 14: 60 %, 15: 55 %, 16: 60 %, 17: 50 %, 18: 20 %. Not yet playtested by a person.
- **Alternatives:** four levels, one per upgrade left (rejected: the user gave five ideas); a seventeenth upgrade stack (not asked for).
- **Affects:** FR-8, FR-9, FR-10, FR-12.

### #61 — The twin shot becomes a triple shot

- **Date:** 2026-12-25 · **Who:** user
- **Decision:** The `twinShot` upgrade is replaced by `tripleShot`. The twin's two projectiles left a gap down the centre line, so an enemy shot head on passed between them. The middle projectile of the triple closes it. One, two and three projectiles of a volley on a tank take 1, 1.5 and 2 hit points, so the most a volley does is what the twin did. Blasts count towards the same limit, and only two projectiles of a volley destroy brick. A saved run that names `twinShot` gets `tripleShot`.
- **Golden runs:** recorded again. The three without the upgrade play exactly as before (checked by hashing under the old field name); their hashes changed only because the tank field is now `triple`. The run with every upgrade at maximum (level 8) plays differently.
- **Alternatives:** full damage for each projectile (rejected: three times the damage).
- **Affects:** FR-10, §6.5.

### #62 — Levels 10 to 17 are harder

- **Date:** 2026-12-25 · **Who:** user
- **Decision:** With the triple shot the bot won levels 10 to 17 far more often than with the twin shot, so they bring more enemies, faster, or both (interval in steps, roster size): 10: 290, 24; 11: 330, 21; 12: 330, 33; 13: 310, 25; 14: 150, 37; 15: 180, 30; 16: 210, 35; 17: 150, 40. The added enemies are hunters and snipers.
- **Note:** the bot's win rate swings a lot with small changes to these numbers, so it is a rough guide, not a measure of how hard a level feels to a person.
- **Affects:** FR-10.

### #63 — The game can be played on a phone

- **Date:** 2026-12-26 · **Who:** user
- **Decision:** On a device whose main pointer is coarse the game draws a direction pad and fire and pause buttons in the margins beside the field, sizes menus for a finger, and asks to turn an upright device. One player only; the level editor, "My levels" and the editing and two-player buttons of a shared level are left out. Full screen takes the whole document there, so the controls come along.
- **Why:** the game is a web page and its link gets opened on phones, which until now only showed a notice. A pad with four directions, not a stick, because tanks move in four.
- **Limits:** tested with Chromium's phone emulation, not on a real phone.
- **Affects:** overview (out of scope), FR-15, NFR-6.
