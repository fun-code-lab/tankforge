# Progress
Last updated: 2026-12-14 (P2.S1 complete)

## Phases
| Phase | Status | Done / Total |
|---|---|---|
| P0 Scaffolding | DONE | 3/3 |
| P1 Prototype | DONE | 10/10 |
| P2 MVP | IN_PROGRESS | 1/13 |
| P3 Editor and sharing | TODO | 0/8 |

## Subtasks
| ID | Title | Status | Depends on | Tests (pass/total) | Notes |
|---|---|---|---|---|---|
| P0.S1 | Workspace, layering and unit-test harness | DONE | — | 3/3 | Clean install, lint, typecheck, targeted and full unit tests, coverage, slow command and build passed. Temporary probes confirmed DOM rejection and both 90% line coverage gates. No slow tests yet. |
| P0.S2 | Phaser canvas, E2E harness and CSP | DONE | P0.S1 | 8/11 | Host build and E2E suite passed; see host-e2e log |
| P0.S3 | CI, publishing workflow and release checks | DONE | P0.S2 | 8/8 | CI validates push and pull requests; Pages deploy is workflow_dispatch only. Release checks cover gzip bundle budget, production dependency licences, E2E hook and asset licence inventory. Lint, typecheck, targeted tests, full tests, coverage, slow tests, build and check:release passed. |
| P1.S1 | Geometry, random generator and fixed-step loop | DONE | P0.S1 | 13/13 | Geometry, seeded RNG and fixed-step accumulator complete. Focused tests 13/13 and full suite 21/21. Lint, typecheck, coverage, build and release checks passed. |
| P1.S2 | Level format and validation | DONE | P1.S1 | 13/13 | Version 1 validator, original prototype and level builder complete. All in-scope problem codes, detached output and 500 seeded mutations verified. Focused tests 13/13 and full suite 34/34. Lint, typecheck, coverage, build and release checks passed. |
| P1.S3 | World and tank movement | DONE | P1.S2 | 13/13 | World creation, ordered tank movement, cornering and world hashing complete. Four tanks stayed clear of solids for 20,000 steps on each of five seeds. Focused tests 13/13 and full suite 47/47. Lint, typecheck, coverage, build and release checks passed. |
| P1.S4 | Projectiles, destruction and damage | DONE | P1.S3 | 15/15 | Lockstep firing, brick strips, damage and impact events complete. Verified opposing shots at 1–40 px offsets, 12 px/step shots against walls in all four directions, and driving through a self-opened gap. Focused 15/15 and full suite 62/62. Lint, typecheck, coverage, build and release checks passed. |
| P1.S5 | Enemy spawning, lives and outcome | DONE | P1.S4 | 14/14 | Verified spawn order, warnings, caps and occupancy, shared-reserve respawns, continued play with one player out, loss precedence and terminal freeze. Determinism matched over 3,600 active steps. Focused 14/14 and full suite 76/76. Lint, typecheck and build passed. |
| P1.S6 | Navigation and raider AI | DONE | P1.S5 | 12/12 | Bucketed distance fields per goal, cached in the world and refreshed every 15 steps after brick loss (DECISIONS #28). Raider brain, AiView without the forest rule, type-to-brain table and stuck rule complete. With 10 seeds on the prototype, raiders destroyed the undefended base in under 90 s, and none stayed in one cell for over 5 s while it had a route. A warm and an empty cache gave identical events and hashes. 3,600 steps with 8 raiders took about 0.25 s. Focused 12/12 and full suite 88/88. Lint, typecheck and build passed. The first verification hit Vitest's default 5 s timeout on a host about nine times slower than usual. testTimeout is now 60 s (DECISIONS #29), with all assertions unchanged. |
| P1.S7 | Keyboard and gamepad input | DONE | P1.S1 | 11/11 | KeyboardInput (both layouts, last-pressed priority, tap latch, blur release, editable targets ignored, preventDefault only while playing), GamepadReader (dead zone 0.4, hysteresis 0.15, non-standard fallback) and Devices (menu presses, per-player bindings) in src/input. Focused 11/11 and full suite 99/99. Lint, typecheck and build passed. No E2E in this subtask. |
| P1.S8 | Field renderer | DONE | P0.S2, P1.S5 | 7/7 | src/render: texture-keys (typed keys), palette, textures (Graphics-generated, one painter per key), view-sync (pure view bookkeeping, interpolation, blink, spawn markers, terrain diff), tank-view, field-renderer (layers by depth, only changed terrain cells redrawn, reset on a new world) and field-scene (FieldHandle: show/clear/objectCount/readPixel). E2E hook gained start({level, seed}), advance(steps), objectCount() and pixel(x, y); P1.S9 completes it. Unit 5/5 (full suite 104/104); E2E field.spec.ts 2/2 in Chromium and Firefox (full e2e 10/10). 20 restarts kept 7 objects. Screenshot checked: distinct silhouettes for all tank types, player stripes, base pips, spawn marker. Lint, typecheck, build and check:release passed. |
| P1.S9 | Game session, HUD and basic screens | DONE | P1.S6, P1.S7, P1.S8 | 123/123 | app: session (running/paused/ended, pauses on blur/hidden without simulating the paused time), app, browser (frame loop, focus source); ui: screen-manager, hud, title/menu/pause/result screens; i18n en/es; full e2e-hook (start, advance, state, objectCount, pixel). Unit: 123/123 in the full suite. E2E prototype.spec.ts 3/3 in Chromium and Firefox (full e2e 16/16). Lint, typecheck, build and check:release passed. DECISIONS #30: one Playwright worker. Removed leftover debug logging and e2e/dbg.spec.ts from the timed-out attempt. |
| P1.S10 | Game feel: sound, effects and tuning | DONE | P1.S9 | 136/136 | audio: sounds (18 ZzFX sounds), sfx (typed table, one entry per event, 8 at once, 40 ms per sound), output (lazy ZzFX player started by the first key or click). render: effects (pure: pool of 200 particles, shake ≤6 px/≤200 ms, ≤3 flashes/s, recoil, damage flash, tread marks that leave 80 particles free), effects-layer (one Graphics, camera shake), tank-view flash and recoil. FieldHandle.handle(events, world) and App wiring; reduced motion read from `prefers-reduced-motion`. Fixed `this` loss in the sfx table. Unit: sfx 5 and effects 8 new tests (full suite 136/136), both check the simulation hash is the same with sound or effects on. E2E prototype.spec.ts › plays a whole level without errors 60 s, full e2e 18/18 in Chromium and Firefox. Lint, typecheck, build and check:release passed. Screenshot checked: brick debris and tread marks are drawn. README explains how to play. DECISIONS #31: no simulation numbers changed (crossing ≈7.7 s); level length estimated, not measured with a human. |
| P2.S1 | Upgrade catalogue and tank statistics | DONE | P1.S10 | 147/147 | upgrades/catalog (ids, stack counting clamped to maximums), stats (`deriveStats`, only place upgrades become numbers; already returns ricochets, pierces, blastRadius, twin for P2.S2), offer (seeded, 3 different, below max). Balance numbers in balance.ts (rapid fire −4 steps cooldown and +1 volley per stack, engine +0.5 px/step, armor +1 hp, shield 900/600 steps, blast 48/80 px). `playerTank()` in world.ts builds players and respawns from upgrades (full hp and shield). PlayerTank gained maxHp, shieldRechargeSteps, shieldReady, shieldRechargeLeft. Combat: invulnerability, then shield (`shieldAbsorbed`), then hp. New unit tests: stats 5, offer 3, combat 3 (full suite 147/147). Lint, typecheck, build passed. No visual change (shield drawing not in scope). |
| P2.S2 | Projectile upgrades | TODO | P2.S1 | — |  |
| P2.S3 | Hunter AI and forest cover | TODO | P1.S10 | — |  |
| P2.S4 | Sniper AI | TODO | P2.S3 | — |  |
| P2.S5 | Run, score and retries | TODO | P2.S1 | — |  |
| P2.S6 | Storage, autosave and settings | TODO | P2.S5 | — |  |
| P2.S7 | Menus, settings and navigation without a mouse | TODO | P2.S6 | — |  |
| P2.S8 | Two players: joining and devices | TODO | P2.S7 | — |  |
| P2.S9 | Campaign flow | TODO | P2.S2, P2.S5, P2.S8 | — |  |
| P2.S10 | Reachability checks and campaign simulator | TODO | P2.S2, P2.S4 | — |  |
| P2.S11 | The eight levels and their balance | TODO | P2.S9, P2.S10 | — |  |
| P2.S12 | Final art | TODO | P2.S4, P2.S8 | — | Needs `assets-src/kenney_topdownTanksRedux.zip` (DECISIONS #12) |
| P2.S13 | MVP polish and regression baseline | TODO | P2.S11 | — |  |
| P3.S1 | Editor document | TODO | P2.S13 | — |  |
| P3.S2 | Link codec | TODO | P2.S13 | — |  |
| P3.S3 | Editor screen | TODO | P3.S1 | — |  |
| P3.S4 | Enemies panel and live validation | TODO | P3.S3 | — |  |
| P3.S5 | Playtest from the editor | TODO | P3.S4 | — |  |
| P3.S6 | Level library | TODO | P3.S4 | — |  |
| P3.S7 | Sharing by link | TODO | P3.S2, P3.S5, P3.S6 | — |  |
| P3.S8 | Final review and documentation | TODO | P3.S7 | — |  |

Status legend: TODO · IN_PROGRESS · VERIFY_E2E (E2E pending host verification) · DONE · BLOCKED
