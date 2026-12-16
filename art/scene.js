// The frozen game moment every art direction is rendered from, so the three mock-ups
// compare like for like.  World units are metres, y up, as in the engine.
//
// The moment: the hero has just crossed a pit on a bridge whose oldest end is already
// melting, passed a checkpoint, and dashed; the player is drawing a ramp up the next step.
// A falling hazard waits over the upper platform, and the goal is in view.

export const VIEW = { cx: 8.2, cy: 1.75, w: 14 }; // 14 x 7.9 m

export const SCENE = {
  terrain: [
    // start ground, sloping gently down to the pit
    { pts: [[-1, -6], [-1, 0.45], [1.5, 0.35], [3.2, 0.1], [4.2, -0.12], [5.0, -0.22], [5.0, -6]] },
    // middle ground, then a step up
    { pts: [[6.4, -6], [6.4, 0.02], [7.6, -0.04], [8.6, -0.1], [9.8, -0.13], [9.8, 0.62], [11.2, 0.66], [12.6, 0.72], [14.2, 0.78], [17.2, 0.8], [17.2, -6]] },
  ],
  pit: { x0: 5.0, x1: 6.4, floor: -1.9 },
  hazards: [{ box: [5.0, -1.9, 6.4, -1.4], kind: 'thorns' }],
  // strokes as polylines; age per point, 0 = just drawn, 1 = gone
  strokes: [
    {
      pts: [[5.18, -0.2], [5.45, -0.16], [5.75, -0.1], [6.05, -0.04], [6.35, 0.0], [6.62, 0.02]],
      age: [0.82, 0.78, 0.74, 0.7, 0.67, 0.64],
    },
    {
      pts: [[8.85, -0.11], [9.1, 0.07], [9.35, 0.27], [9.6, 0.47], [9.82, 0.64]],
      age: [0.08, 0.06, 0.04, 0.02, 0.0],
    },
  ],
  melted: [[4.82, -0.22], [5.18, -0.2]], // where the bridge's first pieces were
  pen: [9.82, 0.64],
  hero: { x: 8.3, y: -0.08 + 0.25, vx: 6.4, angle: -2.1, dashing: true },
  trail: [[6.9, 0.22], [7.3, 0.2], [7.7, 0.19], [8.05, 0.18]],
  pickups: [
    { x: 5.35, y: 0.95, got: true },
    { x: 5.75, y: 1.25, got: true },
    { x: 6.15, y: 1.0, got: false },
    { x: 10.7, y: 1.85, got: false },
    { x: 11.25, y: 2.15, got: false },
  ],
  checkpoint: { x: 7.25, y: -0.02, lit: true },
  faller: { x: 12.5, y: 4.3, anchor: 5.6 },
  goal: [13.9, 0.8, 14.7, 1.85],
  hud: { ink: 0.58, dash: 0.35, time: '0:14.3', pickups: [2, 5], par: '0:21.0' },
};

export function camera(W, H) {
  const s = W / VIEW.w;
  return {
    s,
    x: (x) => (x - VIEW.cx) * s + W / 2,
    y: (y) => (VIEW.cy - y) * s + H / 2,
    W,
    H,
  };
}

// Deterministic noise for textures.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Surface of a terrain polygon: the run of vertices between the two deepest corners,
// i.e. what the ball rolls on and what gets a top-edge treatment.
export function surface(poly) {
  const pts = poly.pts;
  const deep = Math.min(...pts.map((p) => p[1]));
  const idx = pts.map((p, i) => (p[1] === deep ? i : -1)).filter((i) => i >= 0);
  const [a, b] = [idx[0], idx[idx.length - 1]];
  return pts.slice(a + 1, b);
}

export function tracePoly(ctx, cam, pts) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(cam.x(x), cam.y(y)) : ctx.moveTo(cam.x(x), cam.y(y))));
  ctx.closePath();
}

export function tracePath(ctx, cam, pts) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(cam.x(x), cam.y(y)) : ctx.moveTo(cam.x(x), cam.y(y))));
}
