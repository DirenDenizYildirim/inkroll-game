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
| `hazards` | no | `{ "box": [x0, y0, x1, y1], "kind": "thorns" }`: touching the box is a fall. Thorns at the bottom of a pit are the usual case. |
| `fallers` | no | `{ "trigger": x, "x": .., "y": .. }`: a burr hanging at `(x, y)` that drops when the ball passes `trigger`. It is a body of radius 0.3 m that rolls on ground and ink. Touching it is a fall. |
| `checkpoints` | no | `{ "x": .., "y": .. }`: passing `x` makes this the respawn point (on the ground at `(x, y)`). An optional `at` moves the activation line. The start is always checkpoint 0. |
| `pickups` | no | `{ "x": .., "y": .. }`: seeds; collected within 0.45 m of the ball's centre. Place them where a bolder line than necessary reaches them. |
| `guides` | no | The designer's intended line: `{ "at": x, "pts": [[x, y], ...], "dash": false, "show": "falls" }`. `show: "always"` prints it as a dotted carving from the start (teaching), `"falls"` after two falls since the last checkpoint (a hint), `"never"` only for tools. `tools/solve.mjs` plays a level by drawing each guide when the ball nears `at` (default: 1.5 m before the first point) and dashing where `dash` is set. |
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
