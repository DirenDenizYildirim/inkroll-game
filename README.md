# Roly: Artist's Proof

A drawing-physics browser game. Roly, a pill bug curled into a ball, rolls on its own
through a gallery of woodcuts. You cannot steer it: you lay short-lived lines of red ink
in its way (bridges, ramps, walls) and give it a push with a dash.

Status: **vertical slice**. Room I (World 1, seven levels after paintings by Vincent van
Gogh) is playable end to end: title, gallery, levels, completion label and saves.
Design notes are in [`docs/WORLD1.md`](docs/WORLD1.md) and choices in
[`DECISIONS.md`](DECISIONS.md).

## Play

- **Offline:** `npm run build`, then double-click `dist/game.html`. It is one file and needs
  no network.
- **From source:** `npm run serve`, then open <http://localhost:8000/>.

### Controls

| | Mouse / pen | Touch | Keyboard |
|---|---|---|---|
| Draw ink | press and drag | drag one finger | — |
| Dash | right-click | second finger, or the DASH button | Space |
| Back to the last checkpoint | — | pause menu | Backspace |
| Restart | — | pause menu | R |
| Pause | ‖ button | ‖ button | Esc or P |

Keys can be remapped in Settings. Ink costs its length, refills over time, and fades 3 s
after it is drawn. A dash pushes forward and needs the ground; it recharges in a second.

Settings also offer relaxed speed (75 %), always-visible hint lines and fewer effects.
Hazards are told apart by shape and carved stripes, never by colour alone.

## Develop

```bash
npm test             # node >= 18, no install step; engine, levels, solutions, saves
npm run build        # -> dist/game.html
npm run serve        # dev server on :8000 (also saves from the editor)
node tools/solve.mjs w1-3        # replay a level's guides, record solutions/w1-3.json
node tools/difficulty.mjs --all  # per guide: time window to draw it; least ink; checkpoint stretches
node tools/sloppy.mjs --all      # 24 clumsy-hand runs per level: clean rate and where it falls
node tools/shoot.mjs <url> out.png --size 1280x720   # Playwright screenshot
```

- **Level editor:** with `npm run serve` running, open <http://localhost:8000/editor.html>.
  - Place terrain, thorns, burrs, seeds, checkpoints, the start, the goal and guides. **W** toggles the printed look; **Y** shows the path the guides take.
  - **P** playtests at once; **Shift+P** playtests from the mouse. A finished playtest can be saved as the level's solution.
  - The level format is documented in [`docs/LEVELS.md`](docs/LEVELS.md).
- **Dev URLs:**
  - `?level=<id>` plays any level directly; add `&pilot=1` to watch its guides play it.
  - `&bg=<painting>` tries another backdrop, e.g. `index.html?level=w1-4&bg=cafe-terrace`.
  - `?screen=gallery` opens the gallery.
  - `tools/plate.html?bg=<painting>` prints one backdrop on its own.

Every level ships with a recorded input sequence in `solutions/`. `npm test` replays each
one on the fixed-step simulation and fails if the level is not finished, on the recorded
frame and within par.

## Layout

| Path | What |
|---|---|
| `engine/` | The physics core: a verified port of the inkroll research environment, kept unchanged (`test/engine/` checks it against recorded JAX rollouts). |
| `src/level.js`, `src/run.js`, `src/pilot.js` | Level format, one attempt (respawns, seeds, recorded inputs), the guide follower. |
| `src/render/` | The woodcut press: terrain tiles, hero, ink, effects, and `backdrops/`, the paintings. |
| `src/game/` | Title, gallery, HUD, menus, saves (`localStorage`), synthesised audio. |
| `src/editor/`, `editor.html` | The level editor. |
| `levels/`, `solutions/` | Level files, `index.json` (the campaign), recorded solutions. |
| `tools/` | Build, dev server, solver, screenshots. |

## Credits and licences

Code, levels, art and sound are original and made in code for this game; there are no
image, sound or font files. The backdrops are woodcut re-compositions after paintings in
the public domain: Room I is after Vincent van Gogh (1853–1890). The UI uses system fonts.
The rolling physics is a port of the inkroll research environment.
