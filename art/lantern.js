// Direction B: "Night Lantern".  A moonlit night in layered silhouettes.  Light is the
// only thing with colour: the hero is a warm lantern, the player's ink is cool light that
// burns out into sparks, hazards are hot magenta, spiky and striped.  The terrain is a dark
// mass with a moonlit rim, so the rolling line always reads.

import { tracePoly, tracePath, surface, rng } from './scene.js';

export const meta = {
  letter: 'B',
  title: 'Night Lantern: light in the dark',
  pitch: 'Wick, a paper-lantern sprite, rolls home through a moonlit valley. Your ink is drawn in cool light that burns out into sparks; everything warm is the hero.',
  palette: [
    ['night', '#0B1029'],
    ['dusk', '#27306A'],
    ['moon rim', '#9DB2E8'],
    ['ink light', '#7EF0FF'],
    ['lantern', '#FFB547'],
    ['hazard', '#FF3D7A'],
  ],
};

const C = {
  night: '#0B1029',
  ground: '#0D1330',
  groundTop: '#1B2452',
  far: '#1C2556',
  mid: '#141B42',
  rim: '#9DB2E8',
  ink: '#7EF0FF',
  inkCore: '#F2FFFF',
  warm: '#FFB547',
  warmCore: '#FFF1C9',
  hazard: '#FF3D7A',
  firefly: '#D8FF72',
  text: '#D6DEFF',
};
const FONT = '"Avenir Next", "Segoe UI", "Helvetica Neue", system-ui, sans-serif';

function layer(W, H, dpr) {
  const c = document.createElement('canvas');
  c.width = Math.round(W * dpr);
  c.height = Math.round(H * dpr);
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  return { c, ctx };
}

// Draw into an offscreen layer, then add it back blurred (bloom) and sharp.
function glow(ctx, W, H, dpr, blurPx, fn, { sharp = true, strength = 1 } = {}) {
  const L = layer(W, H, dpr);
  fn(L.ctx);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = strength;
  ctx.filter = `blur(${blurPx}px)`;
  ctx.drawImage(L.c, 0, 0, W, H);
  ctx.filter = 'none';
  ctx.globalAlpha = 1;
  if (sharp) ctx.drawImage(L.c, 0, 0, W, H);
  ctx.restore();
}

function ridge(c, cam, base, amp, seed, freq = 1, step = 0.15) {
  const r = rng(seed);
  const ph = [r() * 6, r() * 6, r() * 6];
  c.beginPath();
  c.moveTo(cam.x(-2), cam.y(-8));
  for (let x = -2; x <= 18; x += step) {
    const y = base + amp * (0.6 * Math.sin(x * 0.35 * freq + ph[0]) + 0.28 * Math.sin(x * 0.9 * freq + ph[1]) + 0.12 * Math.abs(Math.sin(x * 2.1 * freq + ph[2])));
    c.lineTo(cam.x(x), cam.y(y));
  }
  c.lineTo(cam.x(18), cam.y(-8));
  c.closePath();
}

function tree(c, x, y, h, w, kind) {
  c.beginPath();
  if (kind === 'pine') {
    for (let k = 0; k < 4; k++) {
      const yy = y - h * (0.25 + k * 0.2);
      const ww = w * (1 - k * 0.22);
      c.moveTo(x - ww, yy + h * 0.18);
      c.lineTo(x, yy - h * 0.14);
      c.lineTo(x + ww, yy + h * 0.18);
    }
    c.rect(x - w * 0.08, y - h * 0.3, w * 0.16, h * 0.3);
  } else {
    c.ellipse(x, y - h * 0.62, w, h * 0.42, 0, 0, Math.PI * 2);
    c.rect(x - w * 0.09, y - h * 0.3, w * 0.18, h * 0.3);
  }
  c.fill();
}

function thorns(c, x0, x1, yb, yt, n, seed) {
  const r = rng(seed);
  const w = (x1 - x0) / n;
  c.beginPath();
  c.moveTo(x0, yb);
  for (let i = 0; i < n; i++) {
    c.lineTo(x0 + (i + 0.5) * w + (r() - 0.5) * w * 0.4, yt + r() * (yb - yt) * 0.3);
    c.lineTo(x0 + (i + 1) * w, yb - (yb - yt) * 0.2);
  }
  c.lineTo(x1, yb);
  c.closePath();
}

function stripes(c, x, y, w, h, gap, lw) {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.lineWidth = lw;
  c.beginPath();
  for (let s = -h; s < w + h; s += gap) {
    c.moveTo(x + s, y + h);
    c.lineTo(x + s + h, y);
  }
  c.stroke();
  c.restore();
}

function burr(c, x, y, R) {
  c.beginPath();
  for (let k = 0; k < 16; k++) {
    const th = (k / 16) * Math.PI * 2;
    const th2 = th + Math.PI / 16;
    c.lineTo(x + Math.cos(th) * R * 1.35, y + Math.sin(th) * R * 1.35);
    c.lineTo(x + Math.cos(th2) * R * 0.88, y + Math.sin(th2) * R * 0.88);
  }
  c.closePath();
}

function firefly(c, x, y, s, lit = true) {
  c.save();
  c.translate(x, y);
  c.fillStyle = lit ? 'rgba(220,255,140,0.55)' : 'rgba(180,200,255,0.18)';
  c.beginPath();
  c.ellipse(-s * 0.55, -s * 0.5, s * 0.55, s * 0.28, -0.6, 0, Math.PI * 2);
  c.ellipse(s * 0.55, -s * 0.5, s * 0.55, s * 0.28, 0.6, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = lit ? C.firefly : 'rgba(180,200,255,0.25)';
  c.beginPath();
  c.ellipse(0, 0, s * 0.32, s * 0.5, 0, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

// Wick.  (cx, cy) centre px, r radius px.  `angle` spins the ribs; the face and the flame
// stay upright.  `lean` streams the flame back with speed.
function wick(ctx, W, H, dpr, cx, cy, r, { angle = 0, pose = 'roll' } = {}) {
  const dim = pose === 'bonk' ? 0.45 : 1;
  // halo
  ctx.save();
  const halo = ctx.createRadialGradient(cx, cy, r * 0.4, cx, cy, r * 4.2);
  halo.addColorStop(0, `rgba(255,181,71,${0.32 * dim})`);
  halo.addColorStop(1, 'rgba(255,181,71,0)');
  ctx.fillStyle = halo;
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillRect(cx - r * 4.2, cy - r * 4.2, r * 8.4, r * 8.4);
  ctx.restore();

  // flame tuft
  const lean = { roll: 0.35, dash: 1.25, air: -0.1, bonk: 0.1, hold: 0.0 }[pose];
  const tall = { roll: 1, dash: 0.85, air: 1.35, bonk: 0.45, hold: 1.25 }[pose];
  glow(ctx, W, H, dpr, r * 0.25, (c) => {
    const bx = cx + r * 0.05;
    const by = cy - r * 0.92;
    const tx = bx - lean * r * 0.9;
    const ty = by - tall * r * 0.95;
    const g = c.createLinearGradient(bx, by, tx, ty);
    g.addColorStop(0, '#FFD27A');
    g.addColorStop(1, '#FF7A3D');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(bx - r * 0.26, by + r * 0.05);
    c.quadraticCurveTo(bx - r * 0.3 - lean * r * 0.2, by - tall * r * 0.5, tx, ty);
    c.quadraticCurveTo(bx + r * 0.2 - lean * r * 0.25, by - tall * r * 0.4, bx + r * 0.26, by + r * 0.05);
    c.closePath();
    c.fill();
    c.fillStyle = C.warmCore;
    c.beginPath();
    c.ellipse(bx - lean * r * 0.2, by - r * 0.18 * tall, r * 0.09, r * 0.2 * tall, -lean * 0.4, 0, Math.PI * 2);
    c.fill();
  }, { strength: dim });

  // paper body: warm gradient
  ctx.save();
  const body = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.3, r * 0.1, cx, cy, r);
  body.addColorStop(0, pose === 'bonk' ? '#C98B45' : C.warmCore);
  body.addColorStop(0.55, pose === 'bonk' ? '#9A5E2C' : '#FFC765');
  body.addColorStop(1, pose === 'bonk' ? '#6A3C22' : '#F08A32');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  // ribs: parallel bamboo hoops, seen side-on as gently bowed chords; the whole cage
  // (with the dark caps at its poles) turns with the spin
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.strokeStyle = `rgba(150,70,20,${pose === 'bonk' ? 0.45 : 0.5})`;
  ctx.lineWidth = Math.max(1, r * 0.045);
  for (let k = -3; k <= 3; k++) {
    const yy = (k / 4) * r;
    const half = Math.sqrt(Math.max(0, r * r - yy * yy));
    ctx.beginPath();
    ctx.moveTo(-half, yy);
    ctx.quadraticCurveTo(0, yy + r * 0.12, half, yy);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(60,30,30,0.85)';
  ctx.fillRect(-r * 0.34, -r * 1.02, r * 0.68, r * 0.2);
  ctx.fillRect(-r * 0.34, r * 0.82, r * 0.68, r * 0.2);
  ctx.restore();
  ctx.restore();

  // face (upright)
  ctx.save();
  ctx.fillStyle = '#4A2416';
  ctx.strokeStyle = '#4A2416';
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1.2, r * 0.07);
  const fx = cx + r * 0.22;
  const fy = cy - r * 0.02;
  if (pose === 'bonk') {
    for (const ex of [-0.22, 0.2]) {
      ctx.beginPath();
      ctx.moveTo(fx + (ex - 0.08) * r, fy - 0.1 * r);
      ctx.lineTo(fx + (ex + 0.08) * r, fy + 0.06 * r);
      ctx.moveTo(fx + (ex + 0.08) * r, fy - 0.1 * r);
      ctx.lineTo(fx + (ex - 0.08) * r, fy + 0.06 * r);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(fx, fy + 0.3 * r, 0.08 * r, 0.06 * r, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (pose === 'dash') {
    for (const ex of [-0.22, 0.2]) {
      ctx.beginPath();
      ctx.moveTo(fx + (ex - 0.1) * r, fy - 0.02 * r);
      ctx.lineTo(fx + (ex + 0.1) * r, fy - 0.06 * r);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(fx, fy + 0.18 * r, 0.14 * r, 0.1, Math.PI - 0.1);
    ctx.stroke();
  } else {
    const big = pose === 'air' ? 1.35 : 1;
    for (const ex of [-0.22, 0.2]) {
      ctx.beginPath();
      ctx.ellipse(fx + ex * r, fy - 0.04 * r, 0.065 * r * big, 0.1 * r * big, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    if (pose === 'air') ctx.ellipse(fx, fy + 0.24 * r, 0.07 * r, 0.09 * r, 0, 0, Math.PI * 2);
    else ctx.arc(fx, fy + 0.14 * r, 0.12 * r, 0.25, Math.PI - 0.25);
    if (pose === 'air') ctx.fill();
    else ctx.stroke();
  }
  ctx.restore();
}

// Player ink: a cool light line.  Fresh ink burns bright; as it ages it thins, dims and
// breaks into dashes, throwing off sparks.
function inkLight(ctx, W, H, dpr, segs, opts = {}) {
  const { width = 8, sparks = true, seed = 3 } = opts;
  glow(ctx, W, H, dpr, width * 1.4, (c) => {
    c.lineCap = 'round';
    for (const { a, b, age } of segs) {
      const life = Math.max(0, 1 - age);
      if (age > 0.55) c.setLineDash([width * 1.4 * life + 2, width * (age - 0.4) * 2.2]);
      else c.setLineDash([]);
      c.strokeStyle = `rgba(126,240,255,${0.35 + 0.65 * life})`;
      c.lineWidth = width * (0.45 + 0.55 * life);
      c.beginPath();
      c.moveTo(a[0], a[1]);
      c.lineTo(b[0], b[1]);
      c.stroke();
      c.strokeStyle = `rgba(242,255,255,${0.9 * life})`;
      c.lineWidth = Math.max(1, width * 0.32 * life);
      c.beginPath();
      c.moveTo(a[0], a[1]);
      c.lineTo(b[0], b[1]);
      c.stroke();
    }
    if (!sparks) return;
    const r = rng(seed);
    c.setLineDash([]);
    for (const { a, b, age } of segs) {
      if (age < 0.6) continue;
      for (let k = 0; k < 3; k++) {
        const t = r();
        const x = a[0] + (b[0] - a[0]) * t + (r() - 0.5) * 6;
        const y = a[1] + (b[1] - a[1]) * t - r() * 26 * age;
        c.fillStyle = `rgba(190,250,255,${0.4 + 0.5 * r()})`;
        c.beginPath();
        c.arc(x, y, 0.8 + r() * 1.6, 0, Math.PI * 2);
        c.fill();
      }
    }
  });
}

export async function renderScene(ctx, cam, S, dpr) {
  const { W, H, s } = cam;
  const X = cam.x;
  const Y = cam.y;

  // sky
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#070B22');
  sky.addColorStop(0.55, '#1A2257');
  sky.addColorStop(0.8, '#2E2F6B');
  sky.addColorStop(1, '#3B2F66');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  // stars
  const r = rng(9);
  for (let i = 0; i < 220; i++) {
    const x = r() * W;
    const y = r() * H * 0.6;
    const a = 0.2 + r() * 0.7;
    ctx.fillStyle = `rgba(220,230,255,${a * (1 - y / (H * 0.7))})`;
    ctx.fillRect(x, y, r() < 0.9 ? 1 : 1.6, r() < 0.9 ? 1 : 1.6);
  }
  // moon with halo
  {
    const mx = X(3.3);
    const my = Y(4.5);
    const mr = 0.62 * s;
    const g = ctx.createRadialGradient(mx, my, mr, mx, my, mr * 5);
    g.addColorStop(0, 'rgba(170,190,255,0.28)');
    g.addColorStop(1, 'rgba(170,190,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(mx - mr * 5, my - mr * 5, mr * 10, mr * 10);
    ctx.fillStyle = '#ECEBDD';
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(160,165,190,0.35)';
    for (const [dx, dy, rr] of [[-0.3, -0.2, 0.18], [0.25, 0.1, 0.12], [-0.05, 0.35, 0.09]]) {
      ctx.beginPath();
      ctx.arc(mx + dx * mr, my + dy * mr, rr * mr, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // far ridges with mist
  ctx.fillStyle = '#222C63';
  ridge(ctx, cam, 2.6, 1.0, 4, 0.8);
  ctx.fill();
  let mist = ctx.createLinearGradient(0, Y(2.2), 0, Y(0.6));
  mist.addColorStop(0, 'rgba(120,140,220,0)');
  mist.addColorStop(1, 'rgba(120,140,220,0.22)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, Y(2.2), W, (1.6) * s);
  ctx.fillStyle = '#18204C';
  ridge(ctx, cam, 1.5, 0.55, 12, 1.2);
  ctx.fill();
  // tree line
  ctx.fillStyle = '#111840';
  const tr = rng(31);
  for (let x = 0.4; x < 16.5; x += 0.55 + tr() * 0.8) {
    const h = (1.0 + tr() * 1.2) * s;
    tree(ctx, X(x), Y(0.9), h, (0.28 + tr() * 0.22) * s, tr() < 0.6 ? 'pine' : 'round');
  }
  ctx.fillRect(0, Y(1.0), W, H);
  // fireflies in the trees (background, not collectibles: tiny and dim)
  glow(ctx, W, H, dpr, 3, (c) => {
    const fr = rng(77);
    for (let i = 0; i < 26; i++) {
      c.fillStyle = `rgba(216,255,114,${0.25 + fr() * 0.4})`;
      c.beginPath();
      c.arc(fr() * W, Y(1.1 + fr() * 1.6), 1.2, 0, Math.PI * 2);
      c.fill();
    }
  });

  // pit: deeper dark
  ctx.fillStyle = '#080C20';
  ctx.fillRect(X(S.pit.x0), Y(0.4), (S.pit.x1 - S.pit.x0) * s, H);

  // hazard: thorns, hot magenta glow, striped base
  for (const h of S.hazards) {
    const [x0, y0, x1, y1] = h.box;
    glow(ctx, W, H, dpr, 7, (c) => {
      c.fillStyle = 'rgba(255,61,122,0.5)';
      thorns(c, X(x0), X(x1), Y(y0 - 0.3), Y(y1), 8, 6);
      c.fill();
    }, { sharp: false, strength: 0.9 });
    ctx.fillStyle = '#3A0E2A';
    thorns(ctx, X(x0), X(x1), Y(y0 - 0.3), Y(y1), 8, 6);
    ctx.fill();
    ctx.strokeStyle = C.hazard;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.fillStyle = '#3A0E2A';
    ctx.fillRect(X(x0), Y(y0 + 0.08), (x1 - x0) * s, H);
    ctx.strokeStyle = C.hazard;
    stripes(ctx, X(x0), Y(y0 + 0.08), (x1 - x0) * s, 0.18 * s, 12, 3);
  }

  // terrain: dark mass, faint inner gradient, moonlit rim, grass silhouette
  for (const poly of S.terrain) {
    const top = surface(poly);
    ctx.save();
    tracePoly(ctx, cam, poly.pts);
    const g = ctx.createLinearGradient(0, Y(0.8), 0, Y(-2.2));
    g.addColorStop(0, C.groundTop);
    g.addColorStop(0.35, C.ground);
    g.addColorStop(1, '#070A1C');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.clip();
    // buried stones catch a little moonlight
    const sr = rng(poly.pts.length * 13);
    const xs = poly.pts.map((p) => p[0]);
    for (let i = 0; i < (Math.max(...xs) - Math.min(...xs)) * 1.5; i++) {
      const x = Math.min(...xs) + sr() * (Math.max(...xs) - Math.min(...xs));
      const y = -0.6 - sr() * 1.8;
      ctx.fillStyle = 'rgba(120,140,220,0.07)';
      ctx.beginPath();
      ctx.ellipse(X(x), Y(y), (0.08 + sr() * 0.15) * s, (0.05 + sr() * 0.06) * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // grass blades poking up, same dark as the ground
    ctx.fillStyle = C.groundTop;
    const gr = rng(poly.pts.length);
    for (let i = 1; i < top.length; i++) {
      const [ax, ay] = top[i - 1];
      const [bx, by] = top[i];
      if (Math.abs(bx - ax) < 0.2) continue;
      for (let x = ax + 0.05; x < bx - 0.05; x += 0.07 + gr() * 0.1) {
        const y = ay + ((by - ay) * (x - ax)) / (bx - ax);
        const hgt = 0.05 + gr() * 0.12;
        ctx.beginPath();
        ctx.moveTo(X(x - 0.025), Y(y));
        ctx.lineTo(X(x + (gr() - 0.3) * 0.06), Y(y + hgt));
        ctx.lineTo(X(x + 0.025), Y(y));
        ctx.fill();
      }
    }
    glow(ctx, W, H, dpr, 3, (c) => {
      c.strokeStyle = 'rgba(157,178,232,0.9)';
      c.lineWidth = 1.6;
      c.lineJoin = 'round';
      tracePath(c, cam, top);
      c.stroke();
    }, { strength: 0.6 });
  }

  // checkpoint: a small stone lamp, lit
  {
    const { x, y } = S.checkpoint;
    ctx.fillStyle = '#2A3366';
    ctx.fillRect(X(x) - 0.05 * s, Y(y + 0.75), 0.1 * s, 0.75 * s);
    ctx.fillRect(X(x) - 0.14 * s, Y(y + 0.1), 0.28 * s, 0.1 * s);
    ctx.beginPath();
    ctx.moveTo(X(x - 0.2), Y(y + 1.05));
    ctx.lineTo(X(x), Y(y + 1.22));
    ctx.lineTo(X(x + 0.2), Y(y + 1.05));
    ctx.fill();
    glow(ctx, W, H, dpr, 9, (c) => {
      c.fillStyle = C.warm;
      c.fillRect(X(x - 0.12), Y(y + 1.02), 0.24 * s, 0.26 * s);
      c.fillStyle = C.warmCore;
      c.fillRect(X(x - 0.06), Y(y + 0.96), 0.12 * s, 0.16 * s);
    });
  }

  // goal: an arch of festival lanterns waiting to be lit, glowing gate between the posts
  {
    const [gx0, gy0, gx1, gy1] = S.goal;
    ctx.fillStyle = '#2A3366';
    for (const px of [gx0 - 0.15, gx1 + 0.1]) ctx.fillRect(X(px), Y(gy1 + 0.65), 0.08 * s, (gy1 + 0.65 - gy0) * s);
    ctx.strokeStyle = '#2A3366';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(X(gx0 - 0.11), Y(gy1 + 0.6));
    ctx.quadraticCurveTo(X((gx0 + gx1) / 2), Y(gy1 + 0.25), X(gx1 + 0.14), Y(gy1 + 0.6));
    ctx.stroke();
    const gate = ctx.createLinearGradient(0, Y(gy1 + 0.4), 0, Y(gy0));
    gate.addColorStop(0, 'rgba(255,181,71,0)');
    gate.addColorStop(1, 'rgba(255,181,71,0.42)');
    ctx.fillStyle = gate;
    ctx.fillRect(X(gx0 - 0.07), Y(gy1 + 0.4), (gx1 - gx0 + 0.17) * s, (gy1 + 0.4 - gy0) * s);
    for (let k = 0; k < 4; k++) {
      const t = (k + 0.5) / 4;
      const lx = gx0 - 0.11 + (gx1 - gx0 + 0.25) * t;
      const ly = gy1 + 0.6 - 0.35 * 4 * t * (1 - t) * 0.9 - 0.18;
      ctx.fillStyle = '#3B3F70';
      ctx.beginPath();
      ctx.ellipse(X(lx), Y(ly), 0.09 * s, 0.12 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,181,71,0.5)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // falling hazard: a burr hanging from a branch, magenta rim and dotted drop line
  {
    const { x, y } = S.faller;
    const R = 0.3 * s;
    ctx.strokeStyle = '#141B42';
    ctx.lineWidth = 0.14 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(X(16), Y(6));
    ctx.quadraticCurveTo(X(13.6), Y(5.0), X(11.4), Y(5.6));
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#2A3366';
    ctx.beginPath();
    ctx.moveTo(X(x), Y(5.25));
    ctx.lineTo(X(x), Y(y) - R);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,61,122,0.45)';
    ctx.setLineDash([2, 8]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(X(x), Y(y) + R * 1.5);
    ctx.lineTo(X(x), Y(0.9));
    ctx.stroke();
    ctx.setLineDash([]);
    glow(ctx, W, H, dpr, 8, (c) => {
      c.fillStyle = 'rgba(255,61,122,0.55)';
      burr(c, X(x), Y(y), R);
      c.fill();
    }, { sharp: false });
    ctx.fillStyle = '#3A0E2A';
    burr(ctx, X(x), Y(y), R);
    ctx.fill();
    ctx.strokeStyle = C.hazard;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    ctx.arc(X(x), Y(y), R * 0.7, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = C.hazard;
    stripes(ctx, X(x) - R, Y(y) - R, 2 * R, 2 * R, 9, 2.5);
    ctx.restore();
  }

  // collectibles: fireflies, a dim ghost where one was caught
  glow(ctx, W, H, dpr, 6, (c) => {
    for (const p of S.pickups) firefly(c, X(p.x), Y(p.y), 0.13 * s, !p.got);
  });

  // player ink
  const segs = [];
  for (const st of S.strokes) {
    for (let i = 1; i < st.pts.length; i++) {
      segs.push({
        a: [X(st.pts[i - 1][0]), Y(st.pts[i - 1][1])],
        b: [X(st.pts[i][0]), Y(st.pts[i][1])],
        age: (st.age[i - 1] + st.age[i]) / 2,
      });
    }
  }
  inkLight(ctx, W, H, dpr, segs, { width: 0.1 * s });
  // pen tip: a cool spark
  glow(ctx, W, H, dpr, 6, (c) => {
    const [px, py] = S.pen;
    c.fillStyle = C.inkCore;
    c.beginPath();
    c.arc(X(px), Y(py), 3.2, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = 'rgba(126,240,255,0.7)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(X(px), Y(py), 0.15 * s, 0, Math.PI * 2);
    c.stroke();
  });

  // hero, dashing: a warm streak behind, light pooled on the ground below
  {
    const h = S.hero;
    const hx = X(h.x);
    const hy = Y(h.y);
    const R = 0.25 * s;
    glow(ctx, W, H, dpr, 6, (c) => {
      const g = c.createLinearGradient(hx - 4.5 * R, hy, hx, hy);
      g.addColorStop(0, 'rgba(255,181,71,0)');
      g.addColorStop(1, 'rgba(255,181,71,0.55)');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(hx, hy - R * 0.9);
      c.lineTo(hx - 4.5 * R, hy - R * 0.1);
      c.lineTo(hx - 4.5 * R, hy + R * 0.2);
      c.lineTo(hx, hy + R * 0.9);
      c.fill();
    }, { sharp: false });
    const pool = ctx.createRadialGradient(hx, Y(-0.08), 0, hx, Y(-0.08), 1.2 * s);
    pool.addColorStop(0, 'rgba(255,181,71,0.35)');
    pool.addColorStop(1, 'rgba(255,181,71,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.ellipse(hx, Y(-0.08), 1.2 * s, 0.3 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    wick(ctx, W, H, dpr, hx, hy, R, { angle: h.angle, pose: 'dash' });
  }

  // HUD: thin and quiet
  ctx.save();
  ctx.fillStyle = C.text;
  ctx.font = `500 12px ${FONT}`;
  ctx.globalAlpha = 0.75;
  ctx.fillText('INK', 24, 33);
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(126,240,255,0.15)';
  ctx.fillRect(56, 27, 200, 4);
  ctx.restore();
  glow(ctx, W, H, dpr, 4, (c) => {
    c.fillStyle = C.ink;
    c.fillRect(56, 27, 200 * S.hud.ink, 4);
    c.fillStyle = C.inkCore;
    c.fillRect(56, 28, 200 * S.hud.ink, 2);
  });
  ctx.save();
  ctx.strokeStyle = 'rgba(214,222,255,0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(284, 29, 11, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = C.warm;
  ctx.beginPath();
  ctx.arc(284, 29, 11, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * S.hud.dash);
  ctx.stroke();
  ctx.fillStyle = C.text;
  ctx.globalAlpha = 0.75;
  ctx.font = `500 9px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('DASH', 284, 54);
  ctx.textAlign = 'right';
  ctx.globalAlpha = 1;
  ctx.font = `300 28px ${FONT}`;
  ctx.fillText(S.hud.time, W - 24, 44);
  ctx.globalAlpha = 0.7;
  ctx.font = `500 12px ${FONT}`;
  ctx.fillText(`PAR ${S.hud.par}`, W - 24, 64);
  ctx.fillText(`${S.hud.pickups[0]} / ${S.hud.pickups[1]}`, W - 24, 88);
  ctx.restore();
  glow(ctx, W, H, dpr, 3, (c) => firefly(c, W - 76, 84, 9, true));
}

export async function renderSheet(ctx, W, H, dpr) {
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0B1029');
  bg.addColorStop(1, '#161D45');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const ground = 262;
  const r = 50;
  const poses = [
    ['roll', 'rolls on its own', 0.5],
    ['dash', 'dash', -1.2],
    ['air', 'airborne', 0.9],
    ['bonk', 'snuffed', 0.2],
    ['hold', 'rekindled', 0],
  ];
  poses.forEach(([pose, label, angle], i) => {
    const cx = 96 + i * 148;
    const cy = pose === 'air' ? ground - r - 36 : ground - r;
    ctx.fillStyle = '#1B2452';
    ctx.fillRect(cx - 68, ground, 136, 3);
    if (pose === 'dash') {
      glow(ctx, W, H, dpr, 5, (c) => {
        const g = c.createLinearGradient(cx - 4 * r, cy, cx, cy);
        g.addColorStop(0, 'rgba(255,181,71,0)');
        g.addColorStop(1, 'rgba(255,181,71,0.5)');
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(cx, cy - r * 0.9);
        c.lineTo(cx - 2.6 * r, cy);
        c.lineTo(cx, cy + r * 0.9);
        c.fill();
      }, { sharp: false });
    }
    if (pose === 'hold') {
      glow(ctx, W, H, dpr, 4, (c) => {
        c.strokeStyle = 'rgba(255,210,122,0.8)';
        c.lineWidth = 2;
        for (let k = 0; k < 8; k++) {
          const th = (k / 8) * Math.PI * 2;
          if (Math.sin(th) > 0.9) continue; // keep clear of the label below
          c.beginPath();
          c.moveTo(cx + Math.cos(th) * r * 1.35, cy + Math.sin(th) * r * 1.35);
          c.lineTo(cx + Math.cos(th) * r * 1.7, cy + Math.sin(th) * r * 1.7);
          c.stroke();
        }
      });
    }
    wick(ctx, W, H, dpr, cx, cy, r, { angle, pose });
    ctx.fillStyle = C.text;
    ctx.globalAlpha = 0.8;
    ctx.font = `500 12px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(label.toUpperCase(), cx, ground + 30);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  });
  ctx.fillStyle = C.text;
  ctx.font = `600 22px ${FONT}`;
  ctx.fillText('Wick', 24, 40);
  ctx.font = `400 13px ${FONT}`;
  ctx.globalAlpha = 0.8;
  ctx.fillText('a paper-lantern sprite carrying its own small flame home. The ribs and caps turn with the spin;', 24, 62);
  ctx.fillText('the face and flame stay upright. The flame streams back on a dash and gutters on a bonk.', 24, 80);
  ctx.globalAlpha = 1;

  const kx = 800;
  ctx.fillStyle = C.text;
  ctx.font = `500 12px ${FONT}`;
  ctx.globalAlpha = 0.8;
  ctx.fillText('YOUR INK, FRESH TO BURNING OUT', kx, 112);
  ctx.fillText('HAZARD', kx, 202);
  ctx.fillText('FIREFLY', kx + 190, 202);
  ctx.fillText('CHECKPOINT', kx + 310, 202);
  ctx.globalAlpha = 1;
  const segs = [];
  for (let i = 0; i < 10; i++) segs.push({ a: [kx + i * 42, 145], b: [kx + (i + 1) * 42, 145], age: i / 9 });
  inkLight(ctx, W, H, dpr, segs, { width: 9, seed: 5 });
  glow(ctx, W, H, dpr, 6, (c) => {
    c.fillStyle = 'rgba(255,61,122,0.5)';
    thorns(c, kx, kx + 140, 300, 236, 7, 3);
    c.fill();
  }, { sharp: false });
  ctx.fillStyle = '#3A0E2A';
  thorns(ctx, kx, kx + 140, 300, 236, 7, 3);
  ctx.fill();
  ctx.strokeStyle = C.hazard;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#3A0E2A';
  ctx.fillRect(kx, 282, 140, 18);
  stripes(ctx, kx, 282, 140, 18, 11, 3);
  glow(ctx, W, H, dpr, 6, (c) => firefly(c, kx + 215, 262, 18, true));
  ctx.fillStyle = '#2A3366';
  ctx.fillRect(kx + 335, 232, 8, 68);
  ctx.beginPath();
  ctx.moveTo(kx + 320, 236);
  ctx.lineTo(kx + 339, 222);
  ctx.lineTo(kx + 358, 236);
  ctx.fill();
  glow(ctx, W, H, dpr, 8, (c) => {
    c.fillStyle = C.warm;
    c.fillRect(kx + 328, 236, 22, 22);
    c.fillStyle = C.warmCore;
    c.fillRect(kx + 333, 241, 12, 12);
  });
}
