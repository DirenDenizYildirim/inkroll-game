# Roly: Artist's Proof

A drawing-physics browser game. Roly, a pill bug curled into a ball, rolls on its own
through a gallery of woodcuts. You cannot steer it: you lay short-lived lines of red ink
in its way (bridges, ramps, walls) and give it a push with a dash.

Status: **complete**. Six rooms of seven levels each, plus four bonus plates in the
Print Room, opened by seeds. Every level has checkpoints, three seeds, a par time and a
completion label. Progress and settings are saved in the browser.

| Room | After | Idea | Notes |
|---|---|---|---|
| I | Vincent van Gogh | Bridges: pits to span | [`docs/WORLD1.md`](docs/WORLD1.md) |
| II | Katsushika Hokusai | Brakes: steep drops into low passages, thorns facing any way | [`docs/WORLD2.md`](docs/WORLD2.md) |
| III | Paul Cézanne | Steps: ramp and dash | [`docs/WORLD3.md`](docs/WORLD3.md) |
| IV | Pieter Bruegel the Elder | Shields: falling burrs | [`docs/WORLD4.md`](docs/WORLD4.md) |
| V | J. M. W. Turner | Wind: headwinds, tailwinds, updrafts | [`docs/WORLD5.md`](docs/WORLD5.md) |
| VI | Johannes Vermeer | Switches and doors | [`docs/WORLD6.md`](docs/WORLD6.md) |
| Print Room | Dürer, Rembrandt, Piranesi | Everything, with a safe route and a bold one | [`docs/PRINTS.md`](docs/PRINTS.md) |

Each room introduces its idea, develops it, twists it and ends with a level that combines
it with the rooms before. Design choices and deviations are logged in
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
after it is drawn. Each level sets its own tank: 10 m in the first levels, as little as
3.5 m later. A dash pushes forward and needs the ground; it recharges in a second. If
Roly stays in one spot for a few seconds, the HUD names the key that goes back to the
last checkpoint.

Seeds are the collectibles: three per level, placed where a bolder line goes. They open
the Print Room's plates at 20, 40, 60 and 80 seeds. To try any level at once, turn on
*Open every level* under Settings › Progress.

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
node tools/shots.mjs             # every menu and level from dist/game.html, plus a contact sheet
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
image, sound or font files. The backdrops are two-ink woodcut re-compositions, drawn in
code, after works in the public domain: paintings by Vincent van Gogh (1853–1890),
Katsushika Hokusai (1760–1849), Paul Cézanne (1839–1906), Pieter Bruegel the Elder
(c. 1525–1569), J. M. W. Turner (1775–1851) and Johannes Vermeer (1632–1675), and prints
by Albrecht Dürer (1471–1528), Rembrandt van Rijn (1606–1669) and Giovanni Battista
Piranesi (1720–1778). The music and sound effects are synthesised at run time with the
Web Audio API. The UI uses system fonts. The rolling physics is a port of the inkroll
research environment.
