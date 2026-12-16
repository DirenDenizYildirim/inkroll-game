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
