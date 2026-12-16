// Physics and generator constants, mirrored from inkroll's env/params.py (EnvParams
// defaults) and env/primitives.py.  The benchmark's values are kept exactly; everything the
// game adds for human players lives in FEEL below, so the two never mix.

export const P = Object.freeze({
  // §3.0 time
  PHYSICS_HZ: 60,
  SUBSTEPS: 4,
  ACTION_REPEAT: 6, // frames per agent decision (agent-rules mode only)
  MAX_STEPS: 400, // decisions per agent episode (40 s)

  // §3.1 ball
  BALL_RADIUS: 0.25,
  G: -9.8,
  RESTITUTION: 0.1,
  FRICTION_RATE: 0.1,
  MAX_SPEED: 15.0,
  START_VX: 1.0,
  SPAWN_X: 1.0,
  KILL_Y: -5.0,
  REST_VEL_EPS: 0.1,
  CONTACT_EPS: 1e-3,
  K_CONTACT_ITERS: 3,

  // §3.2 ink and strokes
  STROKE_POINTS: 8,
  MAX_STROKES: 8,
  LINE_LIFETIME: 3.0,
  INK_MAX: 10.0,
  INK_REFILL_RATE: 2.5,

  // §3.3 dash
  DASH_DV: 6.0,
  DASH_COOLDOWN: 1.0,
  DASH_ACTIVE: 0.25,

  // §3.4 level elements
  FALLER_RADIUS: 0.3,

  // §4.2 action window
  STROKE_WINDOW: 4.0,

  // §5 generator
  START_PLATFORM_LEN: 3.0,
  END_PLATFORM_LEN: 3.0,
  gap_min: 0.75,
  gap_max: 1.5,
  gap_dh_min: 0.25,
  gap_dh_max: 0.5,
  brake_len_min: 1.5,
  brake_len_max: 2.5,
  brake_dist_min: 1.0,
  brake_dist_max: 1.5,
  gate_h_min: 0.6,
  gate_h_max: 1.0,
  gate_approach_min: 1.5,
  gate_approach_max: 2.5,
  overhead_h_min: 1.0,
  overhead_h_max: 1.15,
  overhead_lead_min: 1.3,
  overhead_lead_max: 1.5,
});

// Derived, as EnvParams.create() computes them.
export const DT = 1 / (P.PHYSICS_HZ * P.SUBSTEPS); // substep
export const FRAME_DT = 1 / P.PHYSICS_HZ;
export const LIFETIME_FRAMES = Math.ceil(P.LINE_LIFETIME * P.PHYSICS_HZ - 1e-9);

// primitives.py constants
export const PRIM = Object.freeze({
  GAP_APPROACH: [1.5, 2.5],
  GAP_FAR: [1.5, 2.5],
  GAP_PIT_DEPTH: 1.0,
  GAP_PIT_HEIGHT: 0.5,
  GAP_BRIDGE_OVERHANG: 0.15,
  GAP_TRIGGER_LEAD: 0.5,
  GAP_DASH_MARGIN: 0.5,

  BRAKE_APPROACH: [0.5, 1.0],
  BRAKE_SLOPE_DEG: 30.0,
  BRAKE_LEDGE: [1.5, 1.8],
  BRAKE_LEDGE_GRADE_DEG: 2.5,
  BRAKE_DROP: 1.25,
  BRAKE_CLEARANCE: 0.7,
  BRAKE_HAZARD_W: 0.5,
  BRAKE_HAZARD_TOP: 2.0,
  BRAKE_TAIL: 0.75,
  BRAKE_WALL_OFFSET: 0.6,
  BRAKE_WALL_LEAN_DEG: 5.0,
  BRAKE_WALL_TOP: 1.2,
  BRAKE_TRIGGER_LEAD: 0.8,
  BRAKE_EXIT_DASH_BELOW_V: 2.5,

  GATE_UPPER: [1.5, 2.5],
  GATE_RAMP_DEG: 40.0,
  GATE_RAMP_OVERHANG: 0.15,
  GATE_RAMP_LIFT: 0.05,
  GATE_TRIGGER_LEAD: 0.5,
  GATE_DASH_MARGIN: 0.5,

  OVERHEAD_APPROACH: [1.0, 1.5],
  OVERHEAD_TAIL: 2.0,
  OVERHEAD_SHIELD_H: 0.65,
  OVERHEAD_SHIELD_X0: -0.6,
  OVERHEAD_SHIELD_X1: 0.3,
  OVERHEAD_RULE_LEAD: 0.05,
  OVERHEAD_DASH_BELOW_V: 2.0,

  WALL_HEIGHT: 3.0,
  GOAL_WIDTH: 0.75,
  GOAL_HEIGHT: 1.0,
});

// Human-play additions.  None of these exist in the benchmark; agent-rules mode ignores
// them all.
export const FEEL = Object.freeze({
  // Strokes are laid down while the pointer moves, one short segment at a time, instead of
  // as one 8-point polyline on release.  Each segment ages on its own, so a long stroke
  // melts away from the end it was started at.
  SEG_MIN: 0.09, // m: pointer must move this far before a segment is laid
  SEG_MAX: 0.3, // m: longer pointer jumps are split so each piece fades on its own
  // Lazy-brush stabiliser: the pen tip trails the pointer on a string this long, which
  // removes hand and touch jitter.  With 1-2 cm of jitter, a ball at 7 m/s on raw strokes
  // hopped up to 5 cm and spent half its frames airborne (so it could not dash); on 4 cm
  // of string it stays within ~1.5 cm.
  PEN_STRING: 0.04,
  // The benchmark refuses a whole stroke that comes within BALL_RADIUS of the ball.  Here
  // only the pieces that would touch the ball are skipped, with this much clearance.
  OVERLAP_MARGIN: 0.03,
  RESUME_INK: 0.25, // m of ink needed to start laying again after running dry
  // Dash forgiveness: a press is remembered for DASH_BUFFER seconds, and the ball counts as
  // grounded for COYOTE seconds after it last touched something.
  DASH_BUFFER: 0.18,
  COYOTE: 0.1,
  // Tap the ball to dash, as in Kirby: Canvas Curse.  Only the ball's own body counts
  // (plus a little): strokes often start just in front of it, and a pointer-down there
  // must draw.  Radius in metres, with a floor in CSS pixels for small screens.
  TAP_RADIUS: 0.33,
  TAP_RADIUS_PX: 22,
  // (world.js) In human mode the dash always points toward the goal (+x) rather than
  // along the current motion.
  RESPAWN_DELAY: 0.85, // s from death to respawn at the last checkpoint
  RESPAWN_HOLD: 0.6, // s the ball waits after respawning (drawing already works)
  // Terrain faces the benchmark does not need (the far side of a pit, the drop at the end
  // of a BRAKE ledge) are added as colliders so the ball never rolls into scenery.  They
  // start this far below the corner they hang from so no corner gets a doubled contact.
  FACE_TRIM: 0.03,
});
