# Contributing

TankForge is a static browser game: TypeScript, Phaser 4 (drawing only), Vite, no backend. Read the [specification](docs/specs/SPEC.md) for what it must do and [DECISIONS.md](docs/specs/DECISIONS.md) for the choices that bind it.

## Commands

You need Node.js 26 (22.22+ and 24.15+ also work) and npm. Run `npx playwright install chromium firefox` once before the browser tests.

| Command                 | Purpose                                                             |
| ----------------------- | ------------------------------------------------------------------- |
| `npm ci`                | Install exactly what `package-lock.json` says                       |
| `npm run dev`           | Start the dev server                                                |
| `npm run lint`          | Layers, code rules and formatting                                   |
| `npm run typecheck`     | Core and browser types                                              |
| `npm test`              | The unit suite, including the golden runs                           |
| `npm run test:coverage` | The unit suite with coverage thresholds                             |
| `npm run test:slow`     | Slow simulations (campaign win rates, about two minutes)            |
| `npm run build`         | Build the static site into `dist/`                                  |
| `npm run e2e`           | Browser tests in Chromium and Firefox                               |
| `npm run check:release` | Bundle size, dependency licences, assets, no test hook in the build |
| `npm run sim:campaign`  | Play the campaign with a bot and print win rates                    |
| `npm run golden:update` | Record the golden runs again                                        |

Before you propose a change, run them in this order: `npm ci`, `npm run lint`, `npm run typecheck`, `npm run test:coverage`, `npm run test:slow`, `npm run build`, `npm run e2e`, `npm run check:release`.

## Architecture on one page

```
src/core      the simulation: pure and deterministic
src/editor    the level editor: model (pure) and view (DOM)
src/render    Phaser drawing: reads the world, never changes it
src/audio     ZzFX sounds: reads events
src/input     keyboard and gamepad
src/ui        HTML screens and the HUD
src/platform  localStorage (only here), the level library
src/app       the App that wires it all, the game session, the E2E hook
src/i18n      en.ts and es.ts
src/levels    the eighteen campaign levels
```

- **`src/core` has no Phaser, DOM, storage, `Math.random`, `Date`, timers or trigonometry.** The same level, players, seed and inputs give the same world on every step, in Node, Chromium and Firefox. Lint and `tests/layering.test.ts` enforce it; never relax those rules.
- **The renderer, audio and HUD read the world and its events.** They never change it.
- **Balance numbers live only in `src/core/balance.ts`**, and the product name only in `src/app/config.ts`.
- **Visible text lives only in `src/i18n/en.ts` and `es.ts`**, and both are always complete. Write text with `textContent`, never `innerHTML`.
- **Data from links and storage is untrusted.** It passes `validateLevel` (and, for links, the codec in `src/core/share`) before anything uses it.
- **The golden runs** (`tests/golden`) replay four recorded games. A change that alters the simulation fails them; if the change is intended, run `npm run golden:update` and add an entry to `docs/specs/DECISIONS.md` that explains why the new result is right.
- Runtime dependencies are only `phaser` and `zzfx`. There are no requests to other origins, no analytics and no external fonts. Do not copy maps, sprites, sounds or names from other games.
- Code, comments and documentation are in English. Files are UTF-8 without BOM.

## Tests

Unit tests sit next to the code (`*.test.ts`); simulations of whole levels are `*.int.test.ts`; slow ones are `*.slow.test.ts`; browser tests are in `e2e/`. Every bug fix comes with a test that fails without the fix. Do not delete, skip or weaken a test to get a green build.

## How to add a level

A campaign level is a JSON file in the [level format](docs/level-format.md).

1. Make the level in the editor (title → Level editor), play it, and fix every error it lists. Copy its JSON, or start from a file in `src/levels/campaign`.
2. Save it as `src/levels/campaign/NN.json` import it in `src/levels/index.ts` and add it to `CAMPAIGN_DOCUMENTS` and its name key to `CAMPAIGN_NAME_KEYS`.
3. Add its name for both languages (`campaign.levelN` in `src/i18n/en.ts` and `es.ts`).
4. `npm run sim:campaign -- --level N` shows how often a bot wins it; compare with the neighbouring levels.
5. Run `src/levels/campaign.int.test.ts` (every level must validate, keep enemy spawns away from the base, have two routes and look different from the others) and the full suite. The campaign length is fixed at eighteen levels in `src/core/balance.ts`, so a longer campaign also needs the run, the upgrade offers and the tests to follow.

A level for yourself or a friend needs no code: build it in the editor, save it in My levels and share the link.
