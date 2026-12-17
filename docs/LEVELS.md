# Level files

Levels are JSON files in `levels/`, one per level, named `<id>.json`. They are plain data,
written by hand or by the editor (`editor.html`, see the README). `src/level.js` validates
and compiles them. `levels/index.json` lists the campaign: worlds in order, each with its
level ids.

Units are metres, with y up. The hero is a ball of radius 0.25 m. It starts rolling at
1 m/s and loses about 10 % of its speed per second on the flat, so it keeps moving only
downhill (on a 3° slope it settles near 5 m/s). A dash adds 6 m/s toward the goal; it
needs the ground (with 0.1 s of grace) and recharges in 1 s.

## Example

```json
{
  "format": 1,
  "id": "w1-1",
  "name": "Langlois Bridge",
  "par": 14.5,
  "backdrop": "langlois-bridge",
  "params": { "inkMax": 10 },
  "start": [1, 0.4],
  "goal": [24.2, -1.1, 25, -0.1],
  "terrain": [
    { "surface": [[0, 0.4], [6, 0.1], [8.2, 0]] },
    { "surface": [[9.1, -0.05], [25.6, -1.1]] },
    { "pts": [[-0.6, -9], [-0.6, 3.5], [0, 3.5], [0, -9]] }
  ],
  "hazards": [{ "box": [8.2, -1.5, 9.1, -1.0] }],
  "checkpoints": [{ "x": 10, "y": -0.1 }],
  "pickups": [{ "x": 8.65, "y": 0.75 }],
  "guides": [{ "at": 6.6, "pts": [[8.05, 0.02], [9.25, -0.05]], "show": "always" }]
}
```

## Fields

| Field | Required | Meaning |
|---|---|---|
| `format` | yes | Always `1`. |
| `id` | yes | Lower-case letters, digits and dashes; the file name without `.json`. |
| `name` | yes | Shown on the level card. For gallery levels, the painting's title. |
| `par` | yes | Seconds. Beating it earns the par seal. Must be no less than the recorded solution's time (the replay test checks). |
| `start` | yes | `[x, y]`: a point on the ground; the ball's centre spawns 0.25 m above it. |
| `goal` | yes | `[x0, y0, x1, y1]`: the level ends the moment the ball touches this box. |
| `terrain` | yes | Solid ground, as a list of bodies (below). |
| `backdrop` | no | Key of the painting behind the level (`src/render/backdrops/`). |
| `params` | no | Per-level ink rules: `inkMax` (m of ink, default 10), `inkRefill` (m/s, default 2.5), `inkLife` (s a piece of ink lasts, default 3). |
| `hazards` | no | `{ "box": [x0, y0, x1, y1], "kind": "thorns", "face": "up" }`: touching the box is a fall. Thorns at the bottom of a pit are the usual case. `face` (`up`, `down`, `left` or `right`; default `up`) is the way the points face: `down` hangs a bed from a ceiling, `left`/`right` set it in a wall. It changes only the look. |
| `fallers` | no | `{ "trigger": x, "x": .., "y": .. }`: a burr hanging at `(x, y)` that drops when the ball passes `trigger`. It is a body of radius 0.3 m that rests on and rolls along ground and ink. Touching it is a fall. A respawn hangs again the burrs whose trigger lies past the checkpoint's line and removes those already dropped before it, so a burr dropped before a checkpoint's line must hang before the checkpoint too (validation refuses it otherwise). Hang a burr meant for an umbrella at most about 2.4 m above it (DECISIONS 40). |
| `winds` | no | `{ "box": [x0, y0, x1, y1], "force": [ax, ay], "gust": { "period": s, "on": s, "phase": s } }`: while the centre of the ball or of a burr is inside the box, it gains the acceleration `force` (m/s², at most 30; gravity is 9.8). `[0, 12]` is an updraft that lifts the hero, `[-4, 0]` a headwind. Without `gust` the wind always blows. With it, the wind blows for `on` seconds of every `period`, starting `phase` seconds into the cycle, on the clock of the current life (it starts again at every respawn). The game shows streaks moving downwind, faint and still while a gust rests, stirring 0.6 s before it blows. |
| `switches` | no | `{ "box": [x0, y0, x1, y1], "hold": s }`: a switch is on while the hero, a burr or any piece of ink touches its box, and for `hold` seconds after (default 0). A plate on the road, pressed in passing; a box out of reach, held by a line drawn across it for as long as the ink lasts; a burr that comes to rest on one holds it for good. Every switch starts each life off. |
| `doors` | no | `{ "box": [x0, y0, x1, y1], "switches": [i, ...], "closes": false }`: a solid box, closed at the start, open while any of its `switches` (indices into `switches`) is on. With `closes: true` it is the other way round: open at the start, shut while a switch is on. A door never shuts on the hero or a burr; it waits until they are clear. Tall doors are gates, flat ones trapdoors or lids. A door and its switches share a carved sign (circle, square, triangle, diamond, cross, by the door's index), struck through on a switch that shuts it. |
| `checkpoints` | no | `{ "x": .., "y": .. }`: passing `x` makes this the respawn point (on the ground at `(x, y)`). An optional `at` moves the activation line, and an optional `below: y` holds it back until the ball is also lower than `y` (for switchbacks, where the ball passes the same x on several levels). An optional `vx` is the speed the hero respawns with there (default: the start speed, 1 m/s to the right; negative rolls left). Set it where a standing start could not make the next obstacle, such as a kicker, a tall step or a bridge the ink would outlive. List them in the order the ball reaches them. The start is always checkpoint 0. |
| `pickups` | no | `{ "x": .., "y": .. }`: seeds; collected within 0.45 m of the ball's centre. Place them where a bolder line than necessary reaches them. |
| `guides` | no | The designer's intended line: `{ "at": x, "pts": [[x, y], ...], "dash": false, "show": "falls" }`. `show: "always"` prints it as a dotted carving from the start (teaching), `"falls"` after three falls since the last checkpoint (a hint), `"never"` only for tools. `tools/solve.mjs` plays a level by drawing each guide when the ball nears `at` (default: 1.5 m before the first point) and dashing where `dash` is set; with `below: y` it also waits until the ball is lower than `y` (for example a dash after a drop), and with `back: true` it fires when the ball, rolling left, comes back to `at` (switchbacks). |
| `killY` | no | Falling below this height is a fall. Default: 5 m below the lowest of the start, goal, checkpoints and surface points. |

## Terrain bodies

- **Ground**, `{ "surface": [[x, y], ...] }`: the top edge of the ground, left to right.
  The body is closed straight down to 3 m below the kill height. Its sides are walls, so
  a gap between two ground bodies is a pit with sheer sides.
- **Block**, `{ "pts": [[x, y], ...] }`: any closed polygon. Use it for floating ledges,
  ceilings, pillars and the walls at either end of a level.

Every edge of every body is solid from both sides. The outline of each body is a linked
ring, so a curved surface made of many short pieces rolls smoothly (DECISIONS 12).
Keep at least 0.5 m (two ball widths) of clearance where the ball must pass under
something.

## Solutions

Every level has a recorded solution in `solutions/<id>.json`:

```json
{ "level": "w1-1", "source": "pilot", "frames": 812, "time": 13.533, "falls": 0, "pickups": 3,
  "inputs": [[402, "d", 8.05, 0.02], [402, "m", 8.15, 0.019], [402, "u"], [640, "dash"]] }
```

Each input is `[frame, kind, ...]`: `"d"` pen down at `x, y`, `"m"` pen moved to `x, y`,
`"u"` pen up, `"dash"`. It applies before the simulation step that frame. Coordinates are
rounded to the millimetre before they reach the simulation, in live play as in replay, so
recording and replay are the same run. `test/game/solutions.test.mjs` replays every
solution and requires the level to finish on the recorded frame, within par. A solution
can be recorded by playing the level in the editor, or generated from the level's guides
with `node tools/solve.mjs <id>`. A hand-recorded one is never overwritten without
`--force`.

## The editor

`editor.html`, served by `npm run serve` (the dev server is what lets it save).

| Key | Tool |
|---|---|
| V | Select: click to select, drag to move; drag a body's inside to move all of it. Double-click an edge to add a vertex; Delete removes. |
| S | Ground: click the top edge left to right, Enter to finish. |
| B | Block: click a closed shape's corners, Enter to finish. |
| T / G / C | Start / goal box (drag) / checkpoint. |
| K / H / F | Seed / thorns box (drag) / burr (click it, then click its trigger x). |
| A | Wind box (drag); O turns a selected wind a quarter turn. Set `force` and `gust` in the selection box. |
| X / D | Switch box (drag, or click for a road plate) / door box (drag, or click for a gate), worked by the selected switch or the last one placed. Set `hold`, `switches` and `closes` in the selection box; a dashed line runs from each door to its switches. |
| L | Guide: click the stroke's points; set `at`, `dash`, `show` in the selection box. |
| N, W, Y, Q, Home | Snap (0.05 m; Alt suspends it), printed look, guide trace, in-game view frame (hold), fit. |
| P, Shift+P | Playtest from the start / from the mouse. |
| Ctrl+Z, Ctrl+Shift+Z, Ctrl+S, Ctrl+D | Undo, redo, save, duplicate. |

The selection box shows the selected object's JSON; edit it and press Apply (or
Ctrl+Enter). The Check panel lists every validation problem and replays the saved
solution as you edit, so you see at once when a change breaks it. A playtest that started
from the start and finished can be saved as `solutions/<id>.json` (`source: "recorded"`).
"Solve from guides" records the pilot's run instead (`source: "pilot"`).

## Guides, as players see them

A guide with `show: "always"` is carved over the level from the start as a crawling dotted
line, with a ghost nib tracing it in the drawing direction. Use it for teaching, once per
idea. A `"falls"` guide appears after two falls since the last checkpoint, or always when
the player turns on hint lines. A guide with `dash: true` also carves three chevrons on the
ground at its `at`.
