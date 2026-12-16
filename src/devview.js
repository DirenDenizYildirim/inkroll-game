// A plain, style-free view of the simulation: grey terrain, black ink, a circle for the
// hero.  It is the placeholder until an art direction is chosen, and it stays on as the
// editor's and tests' view of what the physics actually sees.

import { P } from '../engine/params.js';
import { FALLER_ACTIVE } from '../engine/world.js';

const R = P.BALL_RADIUS;

export function drawDev(ctx, cam, world, alpha, { inkMax = P.INK_MAX } = {}) {
  const lv = world.level;
  const s = cam.scale;
  ctx.fillStyle = '#f4f4f4';
  ctx.fillRect(0, 0, cam.w, cam.h);

  const path = (pts, close) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => {
      const [sx, sy] = cam.toScreen(x, y);
      if (i) ctx.lineTo(sx, sy);
      else ctx.moveTo(sx, sy);
    });
    if (close) ctx.closePath();
  };

  // terrain
  ctx.fillStyle = '#b9b9b9';
  ctx.strokeStyle = '#555';
  ctx.lineWidth = 1;
  for (const t of lv.source.terrain) {
    path(t.pts, true);
    ctx.fill();
    ctx.stroke();
  }
  // hazards
  ctx.fillStyle = 'rgba(200,40,40,0.35)';
  for (const h of lv.hazards) {
    const [x0, y0] = cam.toScreen(h.lo[0], h.hi[1]);
    ctx.fillRect(x0, y0, (h.hi[0] - h.lo[0]) * s, (h.hi[1] - h.lo[1]) * s);
  }
  // goal
  {
    const g = lv.goal;
    const [x0, y0] = cam.toScreen(g[0], g[3]);
    ctx.strokeStyle = '#2a7';
    ctx.lineWidth = 2;
    ctx.strokeRect(x0, y0, (g[2] - g[0]) * s, (g[3] - g[1]) * s);
  }
  // checkpoints
  ctx.strokeStyle = '#27a';
  for (const c of lv.checkpoints.slice(1)) {
    path([[c.at, c.y], [c.at, c.y + 1.2]]);
    ctx.stroke();
  }
  // ink
  ctx.strokeStyle = '#111';
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(2, 0.05 * s);
  for (const g of world.segs) {
    path([[g.ax, g.ay], [g.bx, g.by]]);
    ctx.stroke();
  }
  // fallers
  ctx.fillStyle = '#733';
  for (const f of world.fallers) {
    if (f.state !== FALLER_ACTIVE) continue;
    const [sx, sy] = cam.toScreen(f.px + (f.x - f.px) * alpha, f.py + (f.y - f.py) * alpha);
    ctx.beginPath();
    ctx.arc(sx, sy, P.FALLER_RADIUS * s, 0, Math.PI * 2);
    ctx.fill();
  }
  // hero
  const b = world.ball;
  const pb = world.prevBall;
  const [bx, by] = cam.toScreen(pb.x + (b.x - pb.x) * alpha, pb.y + (b.y - pb.y) * alpha);
  ctx.fillStyle = world.status === 'dead' ? '#a33' : '#333';
  ctx.beginPath();
  ctx.arc(bx, by, R * s, 0, Math.PI * 2);
  ctx.fill();

  // ink and dash meters
  ctx.fillStyle = '#ddd';
  ctx.fillRect(16, 16, 200, 10);
  ctx.fillStyle = '#111';
  ctx.fillRect(16, 16, 200 * (world.ink / inkMax), 10);
  ctx.fillStyle = world.dashCooldown > 0 ? '#bbb' : '#2a7';
  ctx.fillRect(16, 32, 200 * (1 - world.dashCooldown / P.DASH_COOLDOWN), 4);
  ctx.fillStyle = '#333';
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText(`${lv.name}  ${world.time.toFixed(2)} s  ${world.status}`, 16, 56);
}
