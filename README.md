# inkroll-game (working title)

A drawing-physics browser game: the hero rolls on its own, and you steer it only by
drawing short-lived ink lines and by dashing. Work in progress; see `DECISIONS.md`.

```bash
npm test          # node >= 18, no install step
npm run build     # -> dist/game.html, opens offline by double-click
npm run serve     # http://localhost:8000/?level=blank
```

The physics engine (`engine/`) is a verified port of the inkroll research environment,
copied from inkroll-canvas; `test/engine/` checks it against recorded JAX rollouts.
