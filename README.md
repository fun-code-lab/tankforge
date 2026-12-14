# Arcade tank game

A static browser game for one or two local players, with stackable upgrades and shareable levels.

Use Node.js 26 for development. Run `npm ci` to install dependencies and `npm run dev` to start Vite.

| Command                 | Purpose                      |
| ----------------------- | ---------------------------- |
| `npm run lint`          | Check layers and formatting  |
| `npm run typecheck`     | Check core and browser types |
| `npm test`              | Run the standard unit suite  |
| `npm run test:coverage` | Check unit-test coverage     |
| `npm run test:slow`     | Run slow simulation tests    |
| `npm run build`         | Build the static site        |

## Play the prototype

Run `npm run dev` and open the address Vite prints. Press Enter on the title screen to start the prototype level: defend the base from ten raiders and destroy them all. You lose when the base is destroyed or you run out of spare tanks.

| Action | Keys                                                   |
| ------ | ------------------------------------------------------ |
| Move   | W, A, S, D or the arrow keys                           |
| Fire   | Space (with W, A, S, D) or Enter (with the arrow keys) |
| Pause  | Escape, or losing the window focus                     |

A gamepad also works: the left stick moves and the A button or the right trigger fires; Start pauses. Sound starts with your first key press or click. With `prefers-reduced-motion` set in your system, screen shake and flashes are off.

See the [specification](docs/specs/SPEC.md) for the architecture and requirements.
