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

See the [specification](docs/specs/SPEC.md) for the architecture and requirements.
