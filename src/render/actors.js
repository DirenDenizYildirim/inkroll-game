// Everything that moves, drawn every frame in the woodcut's colours: the hero (Roly), the
// player's ink, seeds, burrs, checkpoint banners, guides and the pen.  All functions take a
// context whose transform maps world metres with y up (see scene.js).

import { PAPER, KEY, RED, rng, gouge } from './print.js';

// ---- Roly --------------------------------------------------------------------------------

// angle: visual spin, clockwise positive (rolling right).  pose: roll | dash | air | bonk | hold
export function drawHero(c, x, y, r, angle, pose = 'roll') {
  c.save();
  c.translate(x, y);
  c.scale(1, -1); // local frame: y down, like the sketches
  c.lineCap = 'round';
  if (pose === 'bonk') {
    heroFlat(c, r);
    c.restore();
    return;
  }
  c.fillStyle = KEY;
  c.beginPath();
  c.arc(0, 0, r, 0, Math.PI * 2);
  c.fill();
  // plates: cream bands radiating from just off-centre, black seams between them
  c.save();
  c.rotate(angle);
  c.beginPath();
  c.arc(0, 0, r * 0.9, 0, Math.PI * 2);
  c.clip();
  c.fillStyle = PAPER;
  const n = 6;
  for (let k = 0; k < n; k++) {
    const a0 = -Math.PI / 2 + (k / n) * Math.PI;
    const a1 = -Math.PI / 2 + ((k + 1) / n) * Math.PI;
    c.beginPath();
    c.moveTo(-r * 0.15, 0);
    c.arc(-r * 0.15, 0, r * 1.2, a0 + 0.08, a1 - 0.08);
    c.closePath();
    c.fill();
  }
  c.restore();
  // the seam where it tucks in, turning with the spin: antennae, an eye, legs
  const tx = Math.cos(angle + Math.PI);
  const ty = Math.sin(angle + Math.PI);
  const nx = -ty;
  const ny = tx;
  const sx = tx * r * 0.82;
  const sy = ty * r * 0.82;
  c.fillStyle = KEY;
  c.strokeStyle = KEY;
  c.beginPath();
  c.ellipse(sx, sy, r * 0.32, r * 0.2, angle + Math.PI / 2, 0, Math.PI * 2);
  c.fill();
  c.lineWidth = r * 0.07;
  const sweep = pose === 'dash' ? -0.9 : pose === 'air' ? 0.6 : 0;
  for (const side of [-1, 1]) {
    c.beginPath();
    c.moveTo(sx + nx * side * r * 0.1, sy + ny * side * r * 0.1);
    c.quadraticCurveTo(sx + tx * r * 0.45, sy + ty * r * 0.45, sx + tx * r * 0.65 + nx * side * r * (0.35 + sweep * 0.2), sy + ty * r * 0.65 + ny * side * r * (0.35 + sweep * 0.2));
    c.stroke();
  }
  if (pose === 'air' || pose === 'hold') {
    c.lineWidth = r * 0.06;
    for (let k = -2; k <= 2; k++) {
      const bx = sx + nx * k * r * 0.12;
      const by = sy + ny * k * r * 0.12;
      c.beginPath();
      c.moveTo(bx, by);
      c.lineTo(bx + tx * r * 0.3 + (k % 2) * r * 0.05, by + ty * r * 0.3 + r * 0.05);
      c.stroke();
    }
  }
  const ex = sx + nx * r * 0.06;
  const ey = sy + ny * r * 0.06;
  c.fillStyle = PAPER;
  c.beginPath();
  c.arc(ex, ey, r * 0.14, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = KEY;
  c.strokeStyle = KEY;
  if (pose === 'dash') {
    c.lineWidth = r * 0.07;
    c.beginPath();
    c.moveTo(ex - r * 0.1, ey);
    c.lineTo(ex + r * 0.1, ey);
    c.stroke();
  } else {
    c.beginPath();
    c.arc(ex + r * 0.04, ey - (pose === 'air' ? r * 0.04 : 0), r * 0.07, 0, Math.PI * 2);
    c.fill();
  }
  // a carved highlight on the upper left, fixed to the light, not the spin
  c.strokeStyle = PAPER;
  c.lineWidth = r * 0.06;
  c.beginPath();
  c.arc(0, 0, r * 0.95, -Math.PI * 0.85, -Math.PI * 0.5);
  c.stroke();
  c.restore();
}

// Knocked flat on its back, legs up.
function heroFlat(c, r) {
  c.fillStyle = KEY;
  c.beginPath();
  c.ellipse(0, r * 0.55, r * 1.2, r * 0.5, 0, Math.PI, 0);
  c.closePath();
  c.fill();
  c.strokeStyle = PAPER;
  c.lineWidth = r * 0.07;
  for (let k = 0; k < 6; k++) {
    const lx = -r * 0.85 + k * r * 0.34;
    c.beginPath();
    c.moveTo(lx, r * 0.5);
    c.lineTo(lx + r * 0.05, r * 0.2 - Math.abs(k - 2.5) * r * 0.06);
    c.stroke();
  }
  c.strokeStyle = KEY;
  c.lineWidth = r * 0.07;
  for (let k = 0; k < 7; k++) {
    const lx = -r * 0.75 + k * r * 0.25;
    c.beginPath();
    c.moveTo(lx, r * 0.1);
    c.lineTo(lx + (k % 2 ? 0.08 : -0.08) * r, -r * 0.35 - (k % 3) * r * 0.06);
    c.stroke();
  }
  c.strokeStyle = KEY;
  c.lineWidth = r * 0.05;
  c.beginPath();
  c.arc(r * 1.0, r * 0.25, r * 0.13, 0, Math.PI * 1.6);
  c.stroke();
}

// ---- the player's ink ------------------------------------------------------------------

// Fresh ink prints solid; as a piece ages it thins and chips into pieces, flecked with paper.
export function drawInk(c, segs, frame, lifeFrames, width = 0.1) {
  c.lineCap = 'round';
  c.strokeStyle = RED;
  for (const s of segs) {
    if (!s._chip) {
      const r = rng((Math.round(s.ax * 997) * 31 + Math.round(s.ay * 991) * 17 + s.born) >>> 0);
      s._chip = Array.from({ length: 24 }, r);
    }
    const ch = s._chip;
    const age = Math.min(1, (frame - s.born) / lifeFrames);
    const pieces = age < 0.55 ? 1 : 1 + Math.floor((age - 0.55) * 9);
    const fade = age < 0.55 ? 1 : 1 - (age - 0.55) * 1.1;
    c.globalAlpha = Math.max(0.25, fade);
    for (let p = 0; p < pieces; p++) {
      const t0 = p / pieces + (pieces > 1 ? ch[p % 24] * 0.12 : 0);
      const t1 = (p + 1) / pieces - (pieces > 1 ? 0.1 + ch[(p + 7) % 24] * 0.25 * age : 0);
      if (t1 <= t0) continue;
      c.lineWidth = width * (0.55 + 0.45 * Math.min(1, (1 - age) * 1.8)) * (0.92 + ch[(p + 3) % 24] * 0.16);
      c.beginPath();
      c.moveTo(s.ax + (s.bx - s.ax) * t0, s.ay + (s.by - s.ay) * t0);
      c.lineTo(s.ax + (s.bx - s.ax) * t1, s.ay + (s.by - s.ay) * t1);
      c.stroke();
    }
    // paper flecks where the block didn't take
    c.globalAlpha = 1;
    c.fillStyle = PAPER;
    const nf = 2 + Math.floor(age * 6);
    for (let k = 0; k < nf; k++) {
      const t = ch[(k * 3) % 24];
      const o = (ch[(k * 5 + 1) % 24] - 0.5) * width * 0.5;
      const fx = s.ax + (s.bx - s.ax) * t;
      const fy = s.ay + (s.by - s.ay) * t + o;
      c.fillRect(fx, fy, width * 0.12, width * 0.12);
    }
  }
  c.globalAlpha = 1;
}

// ---- level objects -----------------------------------------------------------------------

export function drawSeed(c, x, y, s, t, i) {
  const bob = Math.sin(t * 2.2 + i * 1.7) * 0.03;
  c.save();
  c.translate(x, y + bob);
  c.rotate(-0.3);
  c.fillStyle = KEY;
  c.beginPath();
  c.ellipse(0, 0, s * 0.55, s * 0.75, 0, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = KEY;
  c.lineWidth = s * 0.12;
  c.beginPath();
  c.moveTo(-s * 0.15, s * 0.72);
  c.quadraticCurveTo(s * 0.1, s * 1.2, s * 0.4, s * 1.0);
  c.stroke();
  c.fillStyle = PAPER;
  gouge(c, -s * 0.18, s * 0.4, -s * 0.32, -s * 0.35, s * 0.07);
  gouge(c, s * 0.02, s * 0.5, -s * 0.05, -s * 0.5, s * 0.05);
  c.restore();
  // a slow carved shimmer of rays
  c.fillStyle = KEY;
  const k0 = Math.floor(t * 3 + i) % 6;
  for (let k = 0; k < 6; k++) {
    if (k === k0) continue;
    const th = (k / 6) * Math.PI * 2 + 0.3;
    gouge(c, x + Math.cos(th) * s * 1.15, y + bob + Math.sin(th) * s * 1.15, x + Math.cos(th) * s * 1.5, y + bob + Math.sin(th) * s * 1.5, s * 0.06);
  }
}

export function drawBurr(c, x, y, R, spin = 0) {
  c.save();
  c.translate(x, y);
  c.rotate(spin);
  c.fillStyle = KEY;
  c.beginPath();
  for (let k = 0; k < 18; k++) {
    const th = (k / 18) * Math.PI * 2;
    const th2 = th + Math.PI / 18;
    c.lineTo(Math.cos(th) * R * 1.32, Math.sin(th) * R * 1.32);
    c.lineTo(Math.cos(th2) * R * 0.9, Math.sin(th2) * R * 0.9);
  }
  c.closePath();
  c.fill();
  c.beginPath();
  c.arc(0, 0, R * 0.72, 0, Math.PI * 2);
  c.clip();
  c.fillStyle = PAPER;
  for (let s = -R * 2; s < R * 2; s += R * 0.32) gouge(c, s, -R, s + R, R, R * 0.06);
  c.restore();
}

export function drawThread(c, x, y0, y1) {
  c.strokeStyle = KEY;
  c.lineWidth = 0.02;
  c.beginPath();
  c.moveTo(x, y0);
  c.lineTo(x, y1);
  c.stroke();
}

export function drawDropLine(c, x, y0, y1) {
  c.fillStyle = KEY;
  for (let y = y0; y > y1; y -= 0.16) c.fillRect(x - 0.012, y - 0.05, 0.024, 0.05);
}

// A carved post with a banner; `raised` 0..1 animates it up when reached.
export function drawCheckpoint(c, x, y, raised) {
  c.fillStyle = KEY;
  c.fillRect(x - 0.03, y, 0.06, 1.2);
  c.beginPath();
  c.ellipse(x, y, 0.16, 0.05, 0, 0, Math.PI * 2);
  c.fill();
  const top = y + 0.45 + 0.73 * raised;
  const len = 0.25 + 0.37 * raised;
  c.beginPath();
  c.moveTo(x + 0.02, top);
  c.lineTo(x + len, top - 0.04);
  c.lineTo(x + len - 0.12 * raised, top - 0.16);
  c.lineTo(x + len, top - 0.3);
  c.lineTo(x + 0.02, top - 0.28);
  c.closePath();
  c.fill();
  if (raised > 0.5) {
    c.fillStyle = PAPER;
    c.beginPath();
    c.moveTo(x + 0.06, top - 0.05);
    c.lineTo(x + len - 0.12, top - 0.08);
    c.lineTo(x + len - 0.2, top - 0.15);
    c.lineTo(x + len - 0.12, top - 0.24);
    c.lineTo(x + 0.06, top - 0.23);
    c.closePath();
    c.fill();
    c.fillStyle = KEY;
    c.beginPath();
    c.arc(x + 0.2, top - 0.15, 0.035, 0, Math.PI * 2);
    c.fill();
  }
}

// A guide: the designer's line, as a dotted carving.
export function drawGuide(c, pts, alpha, t) {
  c.save();
  c.globalAlpha = alpha;
  c.fillStyle = KEY;
  // carved dashes crawling along the stroke, the way it should be drawn
  const lens = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    lens.push(l);
    total += l;
  }
  const at = (d) => {
    for (let i = 0; i < lens.length; i++) {
      if (d <= lens[i] || i === lens.length - 1) {
        const k = Math.min(1, d / lens[i]);
        return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k];
      }
      d -= lens[i];
    }
    return pts[pts.length - 1];
  };
  const step = 0.17;
  for (let d = (t * 0.35) % step; d < total - 0.02; d += step) {
    const [ax, ay] = at(d);
    const [bx, by] = at(Math.min(total, d + 0.09));
    gouge(c, ax, ay, bx, by, 0.05);
  }
  // a ghost nib tracing it: "draw here, this way"
  const period = 1.8;
  const ph = (t % period) / period;
  if (ph < 0.75) {
    const [x, y] = at(total * (ph / 0.75));
    c.globalAlpha = alpha * Math.min(1, ph * 8, (0.75 - ph) * 8);
    drawNib(c, x, y);
  }
  c.restore();
}

// A pen nib pointing down-left at (x, y): the brush that lays red ink.
function drawNib(c, x, y) {
  c.save();
  c.translate(x, y);
  c.rotate(-0.6);
  c.fillStyle = KEY;
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(0.07, 0.16);
  c.lineTo(0.07, 0.42);
  c.lineTo(-0.07, 0.42);
  c.lineTo(-0.07, 0.16);
  c.closePath();
  c.fill();
  c.fillStyle = RED;
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(0.045, 0.11);
  c.lineTo(-0.045, 0.11);
  c.closePath();
  c.fill();
  c.restore();
}

export function drawPen(c, x, y, dry) {
  c.strokeStyle = dry ? 'rgba(28,24,20,0.35)' : KEY;
  c.lineWidth = 0.02;
  c.beginPath();
  c.arc(x, y, 0.15, 0, Math.PI * 2);
  c.stroke();
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    c.beginPath();
    c.moveTo(x + dx * 0.19, y + dy * 0.19);
    c.lineTo(x + dx * 0.25, y + dy * 0.25);
    c.stroke();
  }
}

// "Dash here": three chevrons carved into a little paper plaque standing on the ground,
// pointing the way.  Shown with the guide that asks for a dash.
export function drawDashMark(c, x, y, alpha, t) {
  c.save();
  c.globalAlpha = alpha;
  const pulse = 0.5 + 0.5 * Math.sin(t * 5);
  for (let i = 0; i < 3; i++) {
    const cx = x - 0.22 + i * 0.2 + pulse * 0.04;
    c.fillStyle = KEY;
    c.beginPath();
    c.moveTo(cx - 0.07, y + 0.13);
    c.lineTo(cx + 0.07, y);
    c.lineTo(cx - 0.07, y - 0.13);
    c.lineTo(cx - 0.02, y - 0.13);
    c.lineTo(cx + 0.12, y);
    c.lineTo(cx - 0.02, y + 0.13);
    c.closePath();
    c.globalAlpha = alpha * (0.45 + 0.55 * ((i + 1) / 3));
    c.fill();
  }
  c.restore();
}

// Wind: carved streaks drifting downwind through the box, each with a curl at its head.
// `state` is windState(): a gust at rest shows a few faint, nearly still streaks, which stir
// in the last 0.6 s before it blows.  Motion and shape carry it, not colour.
export function drawWind(c, w, i, t, state) {
  const W = w.hi[0] - w.lo[0];
  const H = w.hi[1] - w.lo[1];
  const f = Math.hypot(w.ax, w.ay) || 1;
  const dx = w.ax / f;
  const dy = w.ay / f;
  const warn = !state.on && state.left < 0.6;
  const strength = state.on ? 1 : warn ? 0.5 : 0.2;
  const speed = state.on ? 1.2 + f * 0.3 : warn ? 0.9 : 0.12;
  const r = rng(7919 + i * 104729);
  const n = Math.max(4, Math.round((W * H) / 0.9));
  c.fillStyle = KEY;
  c.strokeStyle = KEY;
  for (let k = 0; k < n; k++) {
    const u0 = r() * W;
    const v0 = r() * H;
    const len = 0.4 + r() * 0.45;
    const travel = t * speed * (0.75 + r() * 0.5);
    const x = w.lo[0] + ((((u0 + dx * travel) % W) + W) % W);
    const y = w.lo[1] + ((((v0 + dy * travel) % H) + H) % H);
    // fade in and out at the box's edges, so streaks do not pop
    const edge = Math.min(x - w.lo[0], w.hi[0] - x, y - w.lo[1], w.hi[1] - y, len);
    const a = strength * Math.min(1, edge / 0.45);
    if (a < 0.03) continue;
    c.globalAlpha = a * 0.62;
    const tx = x - dx * len;
    const ty = y - dy * len;
    const nx = -dy;
    const ny = dx;
    const hw = 0.028;
    c.beginPath();
    c.moveTo(tx, ty);
    c.lineTo(x + nx * hw, y + ny * hw);
    c.lineTo(x - nx * hw, y - ny * hw);
    c.closePath();
    c.fill();
    // the curl: a quarter turn back over the streak
    c.lineWidth = 0.022;
    c.beginPath();
    const cr = len * 0.16;
    const cx = x + nx * cr;
    const cy = y + ny * cr;
    const a0 = Math.atan2(-ny, -nx);
    c.arc(cx, cy, cr, a0, a0 + Math.PI * 1.1);
    c.stroke();
  }
  c.globalAlpha = 1;
}

// ---- switches and doors -----------------------------------------------------------------

// The carved signs that pair a door with its switches: shape, not colour, carries the link.
export function drawSign(c, x, y, s, k, fill) {
  c.beginPath();
  switch (k % 5) {
    case 0:
      c.arc(x, y, s, 0, Math.PI * 2);
      break;
    case 1:
      c.rect(x - s * 0.85, y - s * 0.85, s * 1.7, s * 1.7);
      break;
    case 2:
      c.moveTo(x, y + s * 1.05);
      c.lineTo(x + s * 1.0, y - s * 0.7);
      c.lineTo(x - s * 1.0, y - s * 0.7);
      c.closePath();
      break;
    case 3:
      c.moveTo(x, y + s * 1.1);
      c.lineTo(x + s * 0.9, y);
      c.lineTo(x, y - s * 1.1);
      c.lineTo(x - s * 0.9, y);
      c.closePath();
      break;
    default: {
      const a = s * 0.32;
      const b = s * 1.0;
      c.moveTo(x - a, y + b);
      c.lineTo(x + a, y + b);
      c.lineTo(x + a, y + a);
      c.lineTo(x + b, y + a);
      c.lineTo(x + b, y - a);
      c.lineTo(x + a, y - a);
      c.lineTo(x + a, y - b);
      c.lineTo(x - a, y - b);
      c.lineTo(x - a, y - a);
      c.lineTo(x - b, y - a);
      c.lineTo(x - b, y + a);
      c.lineTo(x - a, y + a);
      c.closePath();
    }
  }
  if (fill) c.fill();
  else c.stroke();
}

// A door: a planked shutter with its sign carved in a roundel.  `shut` 0..1 is how much of it
// is there (it lifts away upward if tall, slides right if long); open, only a dotted outline.
export function drawDoor(c, d, shut, k) {
  const [x0, y0] = d.lo;
  const [x1, y1] = d.hi;
  const W = x1 - x0;
  const H = y1 - y0;
  const tall = H >= W;
  c.save();
  // the doorway, always: dotted, so an open door shows where it will close
  c.fillStyle = KEY;
  c.globalAlpha = 0.55;
  const dot = (ax, ay, bx, by) => {
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 0.16));
    for (let i = 0; i <= n; i++) c.fillRect(ax + ((bx - ax) * i) / n - 0.02, ay + ((by - ay) * i) / n - 0.02, 0.04, 0.04);
  };
  dot(x0, y0, x1, y0);
  dot(x1, y0, x1, y1);
  dot(x1, y1, x0, y1);
  dot(x0, y1, x0, y0);
  c.globalAlpha = 1;
  if (shut > 0.01) {
    const bx0 = tall ? x0 : x0 + W * (1 - shut);
    const by0 = tall ? y0 + H * (1 - shut) : y0;
    c.beginPath();
    c.rect(bx0, by0, x1 - bx0, y1 - by0);
    c.fillStyle = KEY;
    c.fill();
    c.clip();
    // planks along the long side, iron bands across it
    c.fillStyle = PAPER;
    const along = tall ? W : H;
    const n = Math.max(3, Math.round(along / 0.11));
    for (let i = 1; i < n; i++) {
      const u = (i / n) * along;
      if (tall) gouge(c, x0 + u, y0 + 0.05, x0 + u, y1 - 0.05, 0.022);
      else gouge(c, x0 + 0.05, y0 + u, x1 - 0.05, y0 + u, 0.022);
    }
    const span = tall ? H : W;
    for (const f of [0.18, 0.82]) {
      const v = f * span;
      if (tall) gouge(c, x0 + 0.03, y0 + v, x1 - 0.03, y0 + v, 0.03);
      else gouge(c, x0 + v, y0 + 0.03, x0 + v, y1 - 0.03, 0.03);
    }
    const s = Math.min(0.2, Math.min(W, H) * 0.32);
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    c.beginPath();
    c.arc(cx, cy, s * 1.55, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = KEY;
    drawSign(c, cx, cy, s * 0.8, k, true);
  }
  c.restore();
}

// A switch: a carved plate over its box, and a round tag on a stem above it showing the signs
// of the doors it works (struck through for a door it shuts).  On, the plate is pressed and
// the tag is inked; while a hold runs down, a ring around the tag shrinks with it.
export function drawSwitch(c, w, on, left, signs) {
  const [x0, y0] = w.lo;
  const [x1, y1] = w.hi;
  const cx = (x0 + x1) / 2;
  const press = on ? Math.min(0.04, (y1 - y0) * 0.4) : 0;
  c.save();
  c.fillStyle = KEY;
  c.fillRect(x0, y0, x1 - x0, y1 - y0 - press);
  if (!on) {
    c.fillStyle = PAPER;
    const n = Math.max(1, Math.round((x1 - x0) / 0.18));
    for (let i = 0; i < n; i++) {
      const u = x0 + ((i + 0.5) / n) * (x1 - x0);
      c.fillRect(u - 0.015, y0 + (y1 - y0) * 0.3, 0.03, (y1 - y0) * 0.4);
    }
  }
  const ty = y1 + 0.42;
  const r = 0.17;
  c.fillStyle = KEY;
  c.fillRect(cx - 0.02, y1 - press, 0.04, ty - r - y1 + press);
  c.beginPath();
  c.arc(cx, ty, r, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = on ? KEY : PAPER;
  c.beginPath();
  c.arc(cx, ty, r - 0.035, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = on ? PAPER : KEY;
  c.strokeStyle = on ? PAPER : KEY;
  c.lineWidth = 0.022;
  const m = signs.length;
  signs.forEach(([k, inverse], j) => {
    const sx = cx + (m > 1 ? (j - (m - 1) / 2) * 0.13 : 0);
    const ss = m > 1 ? 0.05 : 0.075;
    drawSign(c, sx, ty, ss, k, true);
    if (inverse) {
      c.beginPath();
      c.moveTo(sx - ss * 1.4, ty - ss * 1.4);
      c.lineTo(sx + ss * 1.4, ty + ss * 1.4);
      c.stroke();
    }
  });
  if (left > 0 && left < 1) {
    c.strokeStyle = KEY;
    c.lineWidth = 0.035;
    c.beginPath();
    c.arc(cx, ty, r + 0.06, Math.PI / 2, Math.PI / 2 - left * Math.PI * 2, true);
    c.stroke();
  }
  c.restore();
}
