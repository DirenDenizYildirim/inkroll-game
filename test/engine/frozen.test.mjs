// The contact model and its constants are the part of the engine that was checked against
// inkroll's JAX environment (rollout, levelgen and physics tests).  Nothing in this game may
// change them: new mechanics are level objects layered on top, and per-level parameters
// (ink supply and the like) live in the level file, not in P.  These two checks make an
// accidental edit fail loudly instead of drifting silently.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { P, DT, FRAME_DT, LIFETIME_FRAMES } from '../../engine/params.js';

// engine/physics.js as copied from inkroll-canvas c97bd26 (line endings normalised).
const PHYSICS_SHA256 = '0ca48238b6ea6284c453257a40ed9eaa12f12a87fe5a5401648539847bb16270';

const VERIFIED_P = {
  PHYSICS_HZ: 60, SUBSTEPS: 4, ACTION_REPEAT: 6, MAX_STEPS: 400,
  BALL_RADIUS: 0.25, G: -9.8, RESTITUTION: 0.1, FRICTION_RATE: 0.1, MAX_SPEED: 15,
  START_VX: 1, SPAWN_X: 1, KILL_Y: -5, REST_VEL_EPS: 0.1, CONTACT_EPS: 0.001, K_CONTACT_ITERS: 3,
  STROKE_POINTS: 8, MAX_STROKES: 8, LINE_LIFETIME: 3, INK_MAX: 10, INK_REFILL_RATE: 2.5,
  DASH_DV: 6, DASH_COOLDOWN: 1, DASH_ACTIVE: 0.25, FALLER_RADIUS: 0.3, STROKE_WINDOW: 4,
  START_PLATFORM_LEN: 3, END_PLATFORM_LEN: 3,
  gap_min: 0.75, gap_max: 1.5, gap_dh_min: 0.25, gap_dh_max: 0.5,
  brake_len_min: 1.5, brake_len_max: 2.5, brake_dist_min: 1, brake_dist_max: 1.5,
  gate_h_min: 0.6, gate_h_max: 1, gate_approach_min: 1.5, gate_approach_max: 2.5,
  overhead_h_min: 1, overhead_h_max: 1.15, overhead_lead_min: 1.3, overhead_lead_max: 1.5,
};

test('the contact model is byte-identical to the verified port', () => {
  const src = readFileSync(new URL('../../engine/physics.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const sha = createHash('sha256').update(src).digest('hex');
  assert.equal(sha, PHYSICS_SHA256, 'engine/physics.js changed; see DECISIONS.md 3');
});

test('the benchmark constants are unchanged', () => {
  assert.deepEqual({ ...P }, VERIFIED_P);
  assert.ok(Object.isFrozen(P));
  assert.equal(DT, 1 / 240);
  assert.equal(FRAME_DT, 1 / 60);
  assert.equal(LIFETIME_FRAMES, 180);
});
