# Arcade tank game

A static browser game for one or two players on the same screen. Defend your base through eighteen hand-made levels, pick a stackable upgrade after each win, and play it all with a keyboard, a gamepad or the screen of a phone. There is no server, no account and no tracking: everything runs in the page, and your progress stays on your device.

The interface is in English and Spanish. The first visit uses your browser language; you can change it in Settings.

## How to play

Destroy every enemy tank before they destroy your base, and do not run out of spare tanks. A level is lost when the base falls or when no player is alive and the shared reserve of spare tanks is empty.

- **Enemies.** Raiders go for the base, hunters chase you (hide in forest to lose them), and snipers keep their distance and show an aiming line before they fire a fast shot. Later levels add runners, very fast and fragile tanks that race for your base, the butcher, a tough brute that crushes brick and charges in a straight line, and the rival, a tank like yours that dodges, ambushes and leads its aim.
- **Terrain.** Bricks break when shot; steel does not. Water stops tanks but not shots. Forest hides a tank from enemies that are far away.
- **Upgrades.** After levels 1 to 12 each player picks one of three upgrades: ricochet, triple shot, piercing, explosive shells, rapid fire, engine, armor and shield. They stack and combine.
- **Score.** Raider 100, hunter 200, sniper 250, runner 200, rival 500, butcher 600, plus 500 and 250 per remaining base hit point for winning a level. The best score is kept on the device.
- **Saving.** The run is saved at the start of every level. Choose Continue on the title screen to resume there.
- **Two players.** On the title screen press left or right on Start to switch between one and two players. Each player presses fire on the device they want to use. Players do not hurt each other.

### Controls

| Action        | Keyboard, left hand | Keyboard, right hand | Gamepad                                                                  |
| ------------- | ------------------- | -------------------- | ------------------------------------------------------------------------ |
| Move          | W A S D             | Arrow keys           | D-pad or left stick                                                      |
| Fire, confirm | Space               | Enter                | Bottom face button or right trigger (also the right face button in play) |
| Back          | Escape              | Escape               | Right face button                                                        |
| Pause         | Escape              | Escape               | Start                                                                    |

On a phone or a tablet, held sideways, a direction pad appears on the left of the field and the fire and pause buttons on the right; menus and upgrade cards are tapped. It is one player only, without the level editor.

In a one-player game every device works at once. The game pauses when the tab loses focus. Menus can be used with the keyboard alone or the gamepad alone. A gamepad shows up only after you press one of its buttons, and sound starts with your first key press or click.

Settings has the sound volume, language, screen shake and full screen. With `prefers-reduced-motion` set in your system, screen shake and flashes are off by default, and nothing flashes more than three times a second.

On a computer a window of at least 1024×640 pixels is needed. Current desktop Chromium and Firefox are tested; other browsers may work.

## Level editor

Choose **Level editor** on the title screen to build your own level, starting empty or from a copy of a campaign level. Press **F1** (or the Help button) for the list of tools and shortcuts.

- **Paint.** The left mouse button paints with the chosen tool, the right one erases. Tools: brick, steel, water, forest and erase (keys 1 to 5), the base (B), the player spawns (P, again for player 2) and the enemy spawns (E). `[` and `]` pick a 1×1 or 2×2 brush; Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z undo and redo.
- **Level panel.** The Level button opens the name, the number of enemies of each type, how many can be alive at once, the pace, and a live list of what is missing or wrong. Picking an entry marks the cell. A level that has errors cannot be played or shared.
- **Play it.** Play (or T) tries the level with one or two players and brings you back to the editor.
- **Save it.** Ctrl+S saves the level in **My levels** on this device (up to 50).
- **Share it.** Share copies a link that holds the whole level, with no server. Whoever opens it sees a preview and can play it or edit a copy; nothing is saved unless they choose to.

The level format is described in [docs/level-format.md](docs/level-format.md).

## Development

You need Node.js 26 (22.22+ and 24.15+ also work) and npm.

```sh
npm ci          # install exactly what package-lock.json says
npm run dev     # start Vite and open the address it prints
```

| Command                 | Purpose                                                                       |
| ----------------------- | ----------------------------------------------------------------------------- |
| `npm run dev`           | Start the Vite dev server                                                     |
| `npm run lint`          | Check layers, code rules and formatting                                       |
| `npm run typecheck`     | Check core and browser types                                                  |
| `npm test`              | Run the standard unit suite, including the golden runs                        |
| `npm run test:coverage` | Run the unit suite with coverage thresholds                                   |
| `npm run test:slow`     | Run the slow simulations (campaign win rates, about two minutes)              |
| `npm run build`         | Build the static site into `dist/`                                            |
| `npm run e2e`           | Build in E2E mode and run the browser tests in Chromium and Firefox           |
| `npm run check:release` | Check the bundle size budget, dependency licences and the absence of the hook |
| `npm run sim:campaign`  | Play the campaign with a bot and print win rates (`-- --players 2` for two)   |
| `npm run golden:update` | Record the golden runs again (see below)                                      |

Before running `npm run e2e` for the first time, install the browsers with `npx playwright install chromium firefox`. To check the whole project the way CI does, run these in order: `npm ci`, `npm run lint`, `npm run typecheck`, `npm run test:coverage`, `npm run test:slow`, `npm run build`, `npm run e2e`, `npm run check:release`.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the architecture on one page and how to add a level.

### How the code is organised

`src/core` is the simulation: pure, deterministic and free of Phaser, the DOM, timers and `Math.random`. The same level, players, seed and inputs give the same world on every step, in Node, Chromium and Firefox. Rendering (Phaser, drawing only), sound, input and screens only read the world and its events. Balance numbers are in `src/core/balance.ts`; visible text is in `src/i18n/en.ts` and `es.ts`. See the [specification](docs/specs/SPEC.md) for the architecture and requirements, and [DECISIONS.md](docs/specs/DECISIONS.md) for the choices behind it.

### Golden runs

`tests/golden/runs.json` holds four recorded games (different levels, one and two players, from no upgrades to every upgrade at maximum). Each stores its inputs, compressed as "input × steps", and the world hash every 600 steps and at the end. `npm test` replays them and the browser test replays them in Chromium and Firefox; any change that alters the simulation changes a hash and fails. If the change is intended, run `npm run golden:update` and add an entry to `docs/specs/DECISIONS.md` explaining why the new result is right.

## Publish on GitHub Pages

The game is a static site, and the build uses relative paths, so it works under any address such as `https://<your-user>.github.io/<your-repo>/`. The repository already has a workflow for it (`.github/workflows/pages.yml`).

1. Create an empty repository on GitHub and push this project to it.
2. On GitHub, open the repository's **Settings → Pages**. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Open the **Actions** tab, choose **Publish to GitHub Pages** in the list on the left, press **Run workflow** and pick the branch.
4. The workflow runs lint, type check, all tests, the build, the browser tests and the release checks, and only then publishes. Wait for the **deploy** job to turn green.
5. Open the address shown in that job (the `github-pages` environment), or the one at the top of **Settings → Pages**.

Publishing is manual on purpose: pushing never changes the live site. Run the workflow again whenever you want to publish a new version. The separate **CI** workflow runs the same checks on every push and pull request.

## Licence and credits

MIT, see [LICENSE](LICENSE). Sounds are synthesised in the browser with [ZzFX](https://github.com/KilledByAPixel/ZzFX); drawing uses [Phaser](https://phaser.io/). The Credits screen in the game lists the rest.
