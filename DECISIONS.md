# Decisions

A numbered log of design choices and deviations. Entries are never renumbered; a later
entry that changes an earlier one says so.

## Engine

**1. The engine is copied from inkroll-canvas at c97bd26, not shared.**
`engine/params.js`, `engine/physics.js` and `engine/world.js` are byte-for-byte copies of
inkroll-canvas `src/` at that commit. The four test suites (`physics`, `rollout`,
`levelgen`, `human`) and both JAX fixtures came over with them, and all 18 tests pass here.
The game does not depend on inkroll-canvas at run time or build time; the copy is the
engine from now on.

**2. The benchmark level builder and oracle live in `engine/bench/` and only serve the
tests.** `levelgen.js` (port of inkroll's `primitives.py` / `level_gen.py`), `oracle.js` and
`benchmark_levels.js` are needed by the verification tests: they rebuild the JAX levels and
replay the JAX rollouts. Only their import paths changed. The game never imports them and
the build never bundles them. Its levels are hand-authored JSON (`levels/`).

**3. The contact model and its constants are frozen.** `test/engine/frozen.test.mjs` pins
the SHA-256 of `engine/physics.js` and a snapshot of every value in `P`. New mechanics are
level objects layered on top, each with its own tests, and per-level parameters (ink supply
and the like) live in the level file. A change to either pinned item needs a new entry here
first, plus a fresh run against the JAX fixtures.

**4. `human.test.mjs` no longer reads inkroll-canvas's campaign module.** That module
(worlds, tips, saves) is part of the prototype's campaign, which this game does not carry.
The test now builds the same benchmark levels the same way (`buildLevel({id, seed, prims})`
with scenery faces on) inline, so what it checks is unchanged.

## Game skeleton

**5. Levels are JSON files of closed terrain polygons plus objects (format 1, provisional).**
Every polygon edge is a static collider. The polygons extend below the screen to give a
filled ground to draw. The kill height defaults to 5 m below the lowest start, checkpoint
or goal (the benchmark's `KILL_Y`), not below the lowest polygon point. The format is
written up in full with the editor (step 3).

**6. Falls, respawns and the clock are counted in simulation frames.** The prototype timed
the respawn delay and hold in wall-clock seconds, so a recorded input sequence could not
replay a run with a fall. `src/run.js` counts them in 60 Hz frames: 51 frames dead
(`FEEL.RESPAWN_DELAY`), then 36 frames held (`FEEL.RESPAWN_HOLD`). The run clock keeps
running through both, so a fall costs time against par.

**7. The camera is render-only.** It follows the interpolated hero at display rate, so the
simulation never depends on it. Pointer positions are mapped to world space with the
camera as drawn when the event arrives.

**8. The offline build is a small bundler of our own (`tools/build.mjs`).** It flattens the
ES modules into one classic script and embeds every level file. It writes
`dist/game.html`, which opens by double-click. Screenshot checks use the pre-installed
Playwright through `tools/shoot.mjs` and stay out of `npm test`, which has no dependencies.
