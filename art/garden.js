// Direction A: "Garden Press".  A risograph print: four spot inks on cream stock, each
// printed as its own layer with halftone tints, grain and a little misregistration, then
// multiplied together (teal over yellow prints green).  Fluorescent orange is reserved
// for the player's ink, so it is the one hot colour on the page; hazards are the darkest
// ink (federal blue), jagged and striped.

import { tracePoly, tracePath, surface, rng } from './scene.js';

export const meta = {
  letter: 'A',
  title: 'Garden Press: a risograph print',
  pitch: 'Swift, a garden snail with places to be, rolls through allotments printed in spot inks. Your ink is the only fluorescent thing on the page.',
  palette: [
    ['paper', '#F3EBDC'],
    ['teal', '#0E8C8A'],
    ['fluoro orange', '#FF6A2E'],
    ['federal blue', '#3D5588'],
    ['yellow', '#FFD84A'],
  ],
};

const INK = { yellow: '#FFD84A', teal: '#0E8C8A', orange: '#FF6A2E', navy: '#3D5588' };
const PAPER = '#F3EBDC';
const SCREEN = { yellow: 5, teal: 15, orange: 75, navy: 45 }; // halftone angles
const MISREG = { yellow: [0.7, 0.9], teal: [0, 0], orange: [1.1, -0.7], navy: [-0.8, 0.9] };
const FONT = '"Arial Rounded MT Bold", ui-rounded, "Nunito", system-ui, sans-serif';

function mk(W, H, dpr) {
  const c = document.createElement('canvas');
  c.width = Math.round(W * dpr);
  c.height = Math.round(H * dpr);
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  return { c, ctx };
}

// One sheet going through the press: per ink a solid plate and a tone plate (halftoned).
class Press {
  constructor(W, H, dpr, seed) {
    this.W = W;
    this.H = H;
    this.dpr = dpr;
    this.seed = seed;
    this.plates = {};
    for (const k of Object.keys(INK)) this.plates[k] = { solid: mk(W, H, dpr), tone: mk(W, H, dpr) };
  }

  solid(ink, fn) {
    const c = this.plates[ink].solid.ctx;
    c.save();
    c.fillStyle = c.strokeStyle = '#000';
    fn(c);
    c.restore();
  }

  tint(ink, t, fn) {
    const c = this.plates[ink].tone.ctx;
    c.save();
    c.fillStyle = c.strokeStyle = `rgba(0,0,0,${t})`;
    fn(c);
    c.restore();
  }

  // Knock paper back out of a plate (both solid and tone).
  knock(ink, fn) {
    for (const p of [this.plates[ink].solid, this.plates[ink].tone]) {
      const c = p.ctx;
      c.save();
      c.globalCompositeOperation = 'destination-out';
      c.fillStyle = c.strokeStyle = '#000';
      fn(c);
      c.restore();
    }
  }

  print(main) {
    main.save();
    main.fillStyle = PAPER;
    main.fillRect(0, 0, this.W, this.H);
    // paper tooth
    const r = rng(this.seed);
    main.fillStyle = 'rgba(120,100,70,0.05)';
    for (let i = 0; i < (this.W * this.H) / 60; i++) main.fillRect(r() * this.W, r() * this.H, 1, 1);
    let k = 1;
    for (const ink of Object.keys(INK)) {
      const { solid, tone } = this.plates[ink];
      halftone(tone.c, solid.ctx, 3.6 * this.dpr, SCREEN[ink]);
      grain(solid.ctx, solid.c.width, solid.c.height, rng(this.seed + 17 * k++));
      solid.ctx.save();
      solid.ctx.setTransform(1, 0, 0, 1, 0, 0);
      solid.ctx.globalCompositeOperation = 'source-in';
      solid.ctx.fillStyle = INK[ink];
      solid.ctx.fillRect(0, 0, solid.c.width, solid.c.height);
      solid.ctx.restore();
      main.globalCompositeOperation = 'multiply';
      const [dx, dy] = MISREG[ink];
      main.drawImage(solid.c, dx, dy, this.W, this.H);
    }
    main.restore();
  }
}

function halftone(toneCanvas, out, cell, angleDeg) {
  const w = toneCanvas.width;
  const h = toneCanvas.height;
  const data = toneCanvas.getContext('2d').getImageData(0, 0, w, h).data;
  const a = (angleDeg * Math.PI) / 180;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const n = Math.ceil(Math.hypot(w, h) / cell / 2) + 1;
  out.save();
  out.setTransform(1, 0, 0, 1, 0, 0);
  out.fillStyle = '#000';
  out.beginPath();
  for (let i = -n; i <= n; i++) {
    for (let j = -n; j <= n; j++) {
      const u = (i + 0.5) * cell;
      const v = (j + 0.5) * cell;
      const x = w / 2 + u * ca - v * sa;
      const y = h / 2 + u * sa + v * ca;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const t = data[((y | 0) * w + (x | 0)) * 4 + 3] / 255;
      if (t < 0.04) continue;
      const rad = cell * Math.sqrt(t / Math.PI) * 1.08;
      out.moveTo(x + rad, y);
      out.arc(x, y, rad, 0, Math.PI * 2);
    }
  }
  out.fill();
  out.restore();
}

function grain(c, w, h, r) {
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'destination-out';
  // starved patches: the drum ran a little dry here and there
  for (let i = 0; i < 40; i++) {
    const x = r() * w;
    const y = r() * h;
    const rad = (40 + r() * 140) * (w / 2560);
    const g = c.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, 'rgba(0,0,0,0.16)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(x - rad, y - rad, 2 * rad, 2 * rad);
  }
  // speckle
  c.fillStyle = '#000';
  const n = (w * h) / 38;
  for (let i = 0; i < n; i++) {
    const s = r() < 0.85 ? 1 : 2;
    c.fillRect(r() * w, r() * h, s, s);
  }
  c.restore();
}

// ---- scene ------------------------------------------------------------------------------

function blob(c, pts) {
  c.beginPath();
  for (const [x, y, rad] of pts) {
    c.moveTo(x + rad, y);
    c.arc(x, y, rad, 0, Math.PI * 2);
  }
  c.fill();
}

function hills(c, cam, base, amp, seed, step = 0.25) {
  const r = rng(seed);
  const ph = [r() * 6, r() * 6, r() * 6];
  c.beginPath();
  c.moveTo(cam.x(-2), cam.y(-6));
  for (let x = -2; x <= 18; x += step) {
    const y = base + amp * (0.55 * Math.sin(x * 0.45 + ph[0]) + 0.3 * Math.sin(x * 1.1 + ph[1]) + 0.15 * Math.sin(x * 2.3 + ph[2]));
    c.lineTo(cam.x(x), cam.y(y));
  }
  c.lineTo(cam.x(18), cam.y(-6));
  c.closePath();
  c.fill();
}

function spikes(c, cam, x0, x1, yb, yt, n, seed) {
  const r = rng(seed);
  c.beginPath();
  c.moveTo(cam.x(x0), cam.y(yb));
  const w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const tip = yt - r() * (yt - yb) * 0.35;
    c.lineTo(cam.x(x0 + (i + 0.5) * w + (r() - 0.5) * w * 0.3), cam.y(tip));
    c.lineTo(cam.x(x0 + (i + 1) * w), cam.y(yb + (yt - yb) * 0.18));
  }
  c.lineTo(cam.x(x1), cam.y(yb));
  c.closePath();
  c.fill();
}

function stripes(c, x, y, w, h, gap, width) {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.lineWidth = width;
  c.beginPath();
  for (let s = -h; s < w + h; s += gap) {
    c.moveTo(x + s, y + h);
    c.lineTo(x + s + h, y);
  }
  c.stroke();
  c.restore();
}

function leaf(c, x, y, size, rot) {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.beginPath();
  c.moveTo(-size, 0);
  c.quadraticCurveTo(0, -size * 0.75, size, 0);
  c.quadraticCurveTo(0, size * 0.75, -size, 0);
  c.fill();
  c.restore();
}

function leafVein(c, x, y, size, rot, lw) {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.lineWidth = lw;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(-size * 0.7, 0);
  c.lineTo(size * 0.75, 0);
  c.stroke();
  c.restore();
}

// Swift.  (cx, cy) centre in px, r radius in px.
function snail(press, cx, cy, r, { angle = 0, pose = 'roll' } = {}) {
  const head = {
    roll: [1.05, 0.5],
    dash: [1.08, 0.6],
    air: [1.0, 0.36],
    bonk: [0.7, 0.7],
    hold: [1.16, 0.46],
  }[pose];
  const hx = cx + head[0] * r;
  const hy = cy + head[1] * r;
  const stalks = {
    roll: [[0.16, -1.25], [-0.16, -1.12]],
    dash: [[-0.55, -0.98], [-0.82, -0.78]],
    air: [[0.32, -1.38], [-0.24, -1.36]],
    bonk: [[0.62, -0.35], [0.36, -0.12]],
    hold: [[0.22, -1.18], [-0.1, -1.1]],
  }[pose].map(([dx, dy]) => [hx + dx * r, hy + dy * r]);

  // body (behind the shell's front edge): sage = teal + yellow tints
  const bodyPath = (c) => {
    c.beginPath();
    c.ellipse(hx, hy, 0.4 * r, 0.3 * r, -0.35, 0, Math.PI * 2);
    if (pose !== 'air') {
      c.moveTo(cx + 1.2 * r, cy + 0.9 * r);
      c.ellipse(cx + 0.25 * r, cy + 0.9 * r, 0.95 * r, 0.16 * r, 0, 0, Math.PI * 2);
    }
  };
  if (pose !== 'bonk') {
    press.tint('teal', 0.42, (c) => {
      bodyPath(c);
      c.fill();
    });
    press.tint('yellow', 0.5, (c) => {
      bodyPath(c);
      c.fill();
    });
    press.solid('navy', (c) => {
      c.lineWidth = Math.max(1.4, 0.06 * r);
      c.beginPath();
      c.ellipse(hx, hy, 0.4 * r, 0.3 * r, -0.35, -Math.PI * 0.9, Math.PI * 0.6);
      c.stroke();
      // a small smile
      c.beginPath();
      c.arc(hx + 0.16 * r, hy + 0.02 * r, 0.12 * r, 0.2, Math.PI * 0.8);
      c.stroke();
    });
  }
  // eyestalks
  press.solid('navy', (c) => {
    c.lineWidth = Math.max(1.6, 0.075 * r);
    c.lineCap = 'round';
    for (const [tx, ty] of stalks) {
      c.beginPath();
      c.moveTo(hx - 0.05 * r, hy - 0.2 * r);
      c.quadraticCurveTo((hx + tx) / 2 + 0.12 * r, (hy + ty) / 2, tx, ty);
      c.stroke();
    }
  });
  // eyes
  for (const [i, [tx, ty]] of stalks.entries()) {
    const er = (i === 0 ? 0.19 : 0.16) * r;
    press.knock('teal', (c) => {
      c.beginPath();
      c.arc(tx, ty, er, 0, Math.PI * 2);
      c.fill();
    });
    press.solid('navy', (c) => {
      c.lineWidth = Math.max(1.3, 0.055 * r);
      c.beginPath();
      c.arc(tx, ty, er, 0, Math.PI * 2);
      c.stroke();
      if (pose === 'dash') {
        c.beginPath();
        c.moveTo(tx - er * 0.7, ty);
        c.lineTo(tx + er * 0.7, ty - er * 0.15);
        c.lineWidth = Math.max(1.5, 0.07 * r);
        c.stroke();
      } else if (pose === 'bonk') {
        c.lineWidth = Math.max(1.2, 0.05 * r);
        c.beginPath();
        c.moveTo(tx - er * 0.5, ty - er * 0.5);
        c.lineTo(tx + er * 0.5, ty + er * 0.5);
        c.moveTo(tx + er * 0.5, ty - er * 0.5);
        c.lineTo(tx - er * 0.5, ty + er * 0.5);
        c.stroke();
      } else {
        const look = pose === 'air' ? [0.25, -0.35] : [0.4, 0.05];
        c.beginPath();
        c.arc(tx + look[0] * er, ty + look[1] * er, er * 0.5, 0, Math.PI * 2);
        c.fill();
      }
    });
  }
  // shell: yellow disc, green shading crescent, federal-blue spiral and rim
  press.solid('yellow', (c) => {
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.fill();
  });
  press.tint('teal', 0.5, (c) => {
    c.save();
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.clip();
    c.beginPath();
    c.rect(cx - 2 * r, cy - 2 * r, 4 * r, 4 * r);
    c.arc(cx - 0.18 * r, cy - 0.2 * r, r * 0.98, 0, Math.PI * 2, true);
    c.fill('evenodd');
    c.restore();
  });
  press.knock('teal', (c) => {
    c.beginPath();
    c.ellipse(cx - 0.42 * r, cy - 0.5 * r, 0.2 * r, 0.11 * r, -0.6, 0, Math.PI * 2);
    c.fill();
  });
  press.knock('yellow', (c) => {
    c.beginPath();
    c.ellipse(cx - 0.42 * r, cy - 0.5 * r, 0.2 * r, 0.11 * r, -0.6, 0, Math.PI * 2);
    c.fill();
  });
  press.solid('navy', (c) => {
    c.lineWidth = Math.max(1.6, 0.07 * r);
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.stroke();
    c.lineWidth = Math.max(1.6, 0.085 * r);
    c.lineCap = 'round';
    c.beginPath();
    const turns = 2.2;
    for (let k = 0; k <= 80; k++) {
      const t = k / 80;
      const th = angle + t * turns * Math.PI * 2;
      const rr = r * (0.06 + 0.76 * t);
      const x = cx + rr * Math.cos(th);
      const y = cy + rr * Math.sin(th);
      if (k) c.lineTo(x, y);
      else c.moveTo(x, y);
    }
    c.stroke();
  });
}

function strokeSeg(c, cam, a, b, w) {
  c.lineWidth = w;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(cam.x(a[0]), cam.y(a[1]));
  c.lineTo(cam.x(b[0]), cam.y(b[1]));
  c.stroke();
}

// Player ink: solid while fresh, then breaks up into the halftone screen as it melts.
function inkStroke(press, cam, st, w) {
  for (let i = 1; i < st.pts.length; i++) {
    const age = (st.age[i - 1] + st.age[i]) / 2;
    if (age < 0.5) {
      press.solid('orange', (c) => strokeSeg(c, cam, st.pts[i - 1], st.pts[i], w));
    } else {
      const t = Math.max(0.08, 1 - ((age - 0.5) / 0.5) * 0.95);
      press.tint('orange', t, (c) => strokeSeg(c, cam, st.pts[i - 1], st.pts[i], w * (0.75 + 0.25 * t)));
    }
  }
}

export async function renderScene(ctx, cam, S, dpr) {
  const { W, H, s } = cam;
  const press = new Press(W, H, dpr, 11);
  const X = cam.x;
  const Y = cam.y;

  // sky: a warm wash toward the horizon, a big sun, clouds
  press.tint('yellow', 1, (c) => {
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(0,0,0,0.0)');
    g.addColorStop(0.75, 'rgba(0,0,0,0.26)');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
  });
  press.solid('yellow', (c) => {
    c.beginPath();
    c.arc(X(3.4), Y(4.55), 0.95 * s, 0, Math.PI * 2);
    c.fill();
  });
  press.tint('teal', 0.15, (c) => {
    blob(c, [[X(3.9), Y(4.2), 30], [X(4.4), Y(4.35), 40], [X(5.0), Y(4.2), 28], [X(4.5), Y(4.1), 34]]);
    blob(c, [[X(12.2), Y(4.0), 34], [X(12.8), Y(4.15), 44], [X(13.5), Y(4.0), 32], [X(12.9), Y(3.9), 36]]);
    blob(c, [[X(8.2), Y(5.3), 20], [X(8.6), Y(5.4), 26], [X(9.0), Y(5.3), 18]]);
  });
  // far hills, then a fence line and sunflowers across the allotments
  press.tint('teal', 0.3, (c) => hills(c, cam, 1.9, 0.6, 3));
  press.tint('yellow', 0.3, (c) => hills(c, cam, 1.9, 0.6, 3));
  press.tint('teal', 0.52, (c) => hills(c, cam, 1.0, 0.35, 8, 0.2));
  press.tint('navy', 0.4, (c) => {
    for (let x = -1; x < 18; x += 0.9) c.fillRect(X(x), Y(1.75), 0.06 * s, 0.75 * s);
    c.fillRect(0, Y(1.55), W, 0.05 * s);
    c.fillRect(0, Y(1.35), W, 0.05 * s);
  });
  for (const [fx, fh] of [[1.2, 2.6], [1.9, 2.25], [10.6, 2.8], [11.3, 2.45], [16.2, 2.7]]) {
    press.tint('teal', 0.75, (c) => {
      c.fillRect(X(fx) - 0.03 * s, Y(fh), 0.06 * s, (fh - 0.5) * s);
      leaf(c, X(fx) + 0.16 * s, Y(fh - 0.8), 0.16 * s, -0.5);
      leaf(c, X(fx) - 0.16 * s, Y(fh - 1.2), 0.14 * s, 0.5);
    });
    press.solid('yellow', (c) => {
      c.beginPath();
      for (let k = 0; k < 14; k++) {
        const th = (k / 14) * Math.PI * 2;
        c.moveTo(X(fx), Y(fh));
        c.arc(X(fx), Y(fh), 0.27 * s, th, th + 0.25);
      }
      c.fill();
    });
    press.solid('navy', (c) => {
      c.beginPath();
      c.arc(X(fx), Y(fh), 0.11 * s, 0, Math.PI * 2);
      c.fill();
    });
  }

  // pit depth
  press.tint('navy', 1, (c) => {
    const g = c.createLinearGradient(0, Y(0), 0, Y(-2.4));
    g.addColorStop(0, 'rgba(0,0,0,0.05)');
    g.addColorStop(1, 'rgba(0,0,0,0.5)');
    c.fillStyle = g;
    c.fillRect(X(S.pit.x0), Y(0.1), (S.pit.x1 - S.pit.x0) * s, H);
  });

  // ground: teal solid, a green grass band (yellow over teal), soil darkening with depth
  for (const poly of S.terrain) {
    const top = surface(poly);
    press.tint('teal', 0.55, (c) => {
      tracePoly(c, cam, poly.pts);
      c.fill();
    });
    press.solid('teal', (c) => {
      tracePoly(c, cam, poly.pts);
      c.clip();
      c.lineWidth = 0.34 * s;
      c.lineJoin = 'round';
      tracePath(c, cam, top);
      c.stroke();
    });
    press.solid('yellow', (c) => {
      tracePoly(c, cam, poly.pts);
      c.clip();
      c.lineWidth = 0.34 * s;
      c.lineJoin = 'round';
      tracePath(c, cam, top);
      c.stroke();
      // tufts
      const r = rng(5);
      for (let i = 1; i < top.length; i++) {
        const [ax, ay] = top[i - 1];
        const [bx, by] = top[i];
        if (Math.abs(bx - ax) < 0.2) continue;
        for (let x = ax + 0.15; x < bx - 0.1; x += 0.35 + r() * 0.3) {
          const y = ay + ((by - ay) * (x - ax)) / (bx - ax);
          c.beginPath();
          c.moveTo(X(x - 0.05), Y(y));
          c.lineTo(X(x + 0.02), Y(y + 0.1 + r() * 0.08));
          c.lineTo(X(x + 0.07), Y(y));
          c.fill();
        }
      }
    });
    press.solid('teal', (c) => {
      const r = rng(5);
      for (let i = 1; i < top.length; i++) {
        const [ax, ay] = top[i - 1];
        const [bx, by] = top[i];
        if (Math.abs(bx - ax) < 0.2) continue;
        for (let x = ax + 0.15; x < bx - 0.1; x += 0.35 + r() * 0.3) {
          const y = ay + ((by - ay) * (x - ax)) / (bx - ax);
          const hgt = 0.1 + r() * 0.08;
          c.beginPath();
          c.moveTo(X(x - 0.05), Y(y));
          c.lineTo(X(x + 0.02), Y(y + hgt));
          c.lineTo(X(x + 0.07), Y(y));
          c.fill();
        }
      }
    });
    press.tint('navy', 1, (c) => {
      tracePoly(c, cam, poly.pts);
      c.clip();
      const g = c.createLinearGradient(0, Y(0.2), 0, Y(-3.2));
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.3, 'rgba(0,0,0,0.08)');
      g.addColorStop(1, 'rgba(0,0,0,0.4)');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
    });
    // pebbles knocked out of the soil
    const r = rng(poly.pts.length * 7);
    const xs = poly.pts.map((p) => p[0]);
    const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
    press.knock('teal', (c) => {
      for (let i = 0; i < (x1 - x0) * 2.2; i++) {
        const x = x0 + 0.2 + r() * (x1 - x0 - 0.4);
        const y = -0.7 - r() * 2.3;
        c.beginPath();
        c.ellipse(X(x), Y(y), (0.04 + r() * 0.07) * s, (0.03 + r() * 0.04) * s, r() * 3, 0, Math.PI * 2);
        c.fill();
      }
    });
  }

  // thorns in the pit: the darkest ink, jagged, with knocked-out warning stripes
  for (const h of S.hazards) {
    const [x0, y0, x1, y1] = h.box;
    press.solid('navy', (c) => {
      spikes(c, cam, x0 - 0.02, x1 + 0.02, y0 - 0.4, y1, 9, 21);
      c.fillRect(X(x0), Y(y0), (x1 - x0) * s, 0.5 * s);
    });
    press.knock('navy', (c) => stripes(c, X(x0), Y(y0 + 0.05), (x1 - x0) * s, 0.22 * s, 14, 4));
  }

  // checkpoint pennant (reached: flying)
  {
    const { x, y } = S.checkpoint;
    press.solid('navy', (c) => {
      c.fillRect(X(x) - 1.5, Y(y + 1.15), 3, 1.15 * s);
      c.beginPath();
      c.ellipse(X(x), Y(y), 0.16 * s, 0.05 * s, 0, 0, Math.PI * 2);
      c.fill();
    });
    press.solid('yellow', (c) => {
      c.beginPath();
      c.moveTo(X(x) + 1.5, Y(y + 1.15));
      c.quadraticCurveTo(X(x + 0.3), Y(y + 1.2), X(x + 0.55), Y(y + 1.0));
      c.quadraticCurveTo(X(x + 0.3), Y(y + 0.92), X(x) + 1.5, Y(y + 0.82));
      c.fill();
    });
    press.tint('teal', 0.45, (c) => {
      c.beginPath();
      c.moveTo(X(x) + 1.5, Y(y + 1.15));
      c.quadraticCurveTo(X(x + 0.3), Y(y + 1.2), X(x + 0.55), Y(y + 1.0));
      c.lineTo(X(x) + 1.5, Y(y + 1.02));
      c.fill();
    });
  }

  // goal: a round burrow door in a little mound
  {
    const [gx0, gy0, gx1] = S.goal;
    const gx = (gx0 + gx1) / 2;
    press.solid('teal', (c) => {
      c.beginPath();
      c.ellipse(X(gx), Y(gy0), 1.05 * s, 1.35 * s, 0, Math.PI, 0);
      c.fill();
    });
    press.solid('yellow', (c) => {
      c.beginPath();
      c.ellipse(X(gx), Y(gy0), 1.05 * s, 1.35 * s, 0, Math.PI, 0);
      c.lineWidth = 0.28 * s;
      c.stroke();
      c.beginPath();
      c.arc(X(gx), Y(gy0 + 0.5), 0.5 * s, Math.PI, 0);
      c.lineTo(X(gx + 0.5), Y(gy0));
      c.lineTo(X(gx - 0.5), Y(gy0));
      c.closePath();
      c.fill();
    });
    press.solid('navy', (c) => {
      c.beginPath();
      c.arc(X(gx), Y(gy0 + 0.5), 0.38 * s, Math.PI, 0);
      c.lineTo(X(gx + 0.38), Y(gy0));
      c.lineTo(X(gx - 0.38), Y(gy0));
      c.closePath();
      c.fill();
      // house number plate
      c.fillRect(X(gx + 0.62), Y(gy0 + 1.0), 0.32 * s, 0.24 * s);
    });
    press.knock('navy', (c) => {
      c.font = `${0.2 * s}px ${FONT}`;
      c.textAlign = 'center';
      c.fillText('7', X(gx + 0.78), Y(gy0 + 0.81));
    });
    press.tint('yellow', 0.55, (c) => {
      c.beginPath();
      c.arc(X(gx), Y(gy0 + 0.5), 0.38 * s, Math.PI, 0);
      c.lineTo(X(gx + 0.38), Y(gy0));
      c.lineTo(X(gx - 0.38), Y(gy0));
      c.closePath();
      c.fill();
    });
  }

  // hanging hazard: a burr on a thread, with its drop line dotted in
  {
    const { x, y, anchor } = S.faller;
    const R = 0.3 * s;
    press.tint('navy', 0.5, (c) => {
      c.setLineDash([3, 7]);
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(X(x), Y(y) + R + 6);
      c.lineTo(X(x), Y(0.9));
      c.stroke();
    });
    press.solid('navy', (c) => {
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(X(x), Y(anchor + 1));
      c.lineTo(X(x), Y(y) - R);
      c.stroke();
      c.beginPath();
      for (let k = 0; k < 14; k++) {
        const th = (k / 14) * Math.PI * 2;
        const th2 = th + Math.PI / 14;
        c.lineTo(X(x) + Math.cos(th) * R * 1.32, Y(y) + Math.sin(th) * R * 1.32);
        c.lineTo(X(x) + Math.cos(th2) * R * 0.9, Y(y) + Math.sin(th2) * R * 0.9);
      }
      c.closePath();
      c.fill();
    });
    press.knock('navy', (c) => {
      c.save();
      c.beginPath();
      c.arc(X(x), Y(y), R * 0.7, 0, Math.PI * 2);
      c.clip();
      stripes(c, X(x) - R, Y(y) - R, 2 * R, 2 * R, 9, 3);
      c.restore();
    });
  }

  // collectibles: green leaves (yellow + teal), a ghost where one was taken
  for (const p of S.pickups) {
    const rot = -0.5 + Math.sin(p.x * 3) * 0.3;
    if (p.got) {
      press.tint('teal', 0.35, (c) => leaf(c, X(p.x), Y(p.y), 0.15 * s, rot));
      continue;
    }
    press.solid('teal', (c) => leaf(c, X(p.x), Y(p.y), 0.17 * s, rot));
    press.solid('yellow', (c) => leaf(c, X(p.x), Y(p.y), 0.17 * s, rot));
    press.knock('teal', (c) => leafVein(c, X(p.x), Y(p.y), 0.17 * s, rot, 2));
    press.solid('navy', (c) => {
      c.lineWidth = 1.6;
      c.lineCap = 'round';
      for (let k = 0; k < 4; k++) {
        const th = k * (Math.PI / 2) + 0.4;
        c.beginPath();
        c.moveTo(X(p.x) + Math.cos(th) * 0.26 * s, Y(p.y) + Math.sin(th) * 0.26 * s);
        c.lineTo(X(p.x) + Math.cos(th) * 0.34 * s, Y(p.y) + Math.sin(th) * 0.34 * s);
        c.stroke();
      }
    });
  }

  // player ink
  press.tint('orange', 0.12, (c) => {
    const r = rng(4);
    for (let i = 0; i < 9; i++) {
      const t = r();
      const [a, b] = S.melted;
      c.beginPath();
      c.arc(X(a[0] + (b[0] - a[0]) * t), Y(a[1] + (b[1] - a[1]) * t) + (r() - 0.5) * 4, 2 + r() * 3, 0, Math.PI * 2);
      c.fill();
    }
  });
  // the player's ink prints pure: every other plate is knocked out beneath it
  for (const ink of ['teal', 'navy', 'yellow']) {
    press.knock(ink, (c) => {
      for (const st of S.strokes) {
        for (let i = 1; i < st.pts.length; i++) strokeSeg(c, cam, st.pts[i - 1], st.pts[i], 0.1 * s);
      }
    });
  }
  for (const st of S.strokes) inkStroke(press, cam, st, 0.12 * s);
  // wet sheen on the fresh stroke
  press.knock('orange', (c) => {
    const st = S.strokes[1];
    c.lineWidth = 1.5;
    c.lineCap = 'round';
    c.beginPath();
    st.pts.slice(0, -1).forEach(([x, y], i) => (i ? c.lineTo(X(x) - 1, Y(y) - 2.2) : c.moveTo(X(x) + 4, Y(y) - 2.2)));
    c.stroke();
  });
  // pen tip
  press.solid('navy', (c) => {
    const [px, py] = S.pen;
    c.lineWidth = 2;
    c.beginPath();
    c.arc(X(px), Y(py), 0.16 * s, 0, Math.PI * 2);
    c.stroke();
    c.beginPath();
    c.arc(X(px), Y(py), 2.5, 0, Math.PI * 2);
    c.fill();
  });

  // hero, dashing: speed lines and a dust puff in the back inks
  {
    const h = S.hero;
    press.tint('navy', 0.55, (c) => {
      c.lineCap = 'round';
      for (const [dy, len, lw] of [[-0.12, 1.3, 4], [0.02, 1.7, 5], [0.16, 1.0, 3.5]]) {
        c.lineWidth = lw;
        c.beginPath();
        c.moveTo(X(h.x - 0.35), Y(h.y + dy));
        c.lineTo(X(h.x - 0.35 - len), Y(h.y + dy));
        c.stroke();
      }
    });
    press.tint('teal', 0.4, (c) => blob(c, [[X(h.x - 0.55), Y(h.y - 0.17), 9], [X(h.x - 0.8), Y(h.y - 0.12), 12], [X(h.x - 1.1), Y(h.y - 0.15), 7]]));
    for (const ink of ['teal', 'navy']) {
      press.knock(ink, (c) => {
        c.beginPath();
        c.arc(X(h.x), Y(h.y), 0.25 * s - 1, 0, Math.PI * 2);
        c.fill();
      });
    }
    snail(press, X(h.x), Y(h.y), 0.25 * s, { angle: h.angle, pose: 'dash' });
  }

  // HUD
  press.solid('navy', (c) => {
    c.font = `800 13px ${FONT}`;
    c.fillText('INK', 24, 34);
    c.lineWidth = 2;
    roundRect(c, 58, 22, 190, 16, 8);
    c.stroke();
    c.font = `800 26px ${FONT}`;
    c.textAlign = 'right';
    c.fillText(S.hud.time, W - 24, 42);
    c.font = `800 13px ${FONT}`;
    c.fillText(`PAR ${S.hud.par}`, W - 24, 62);
    c.fillText(`${S.hud.pickups[0]} / ${S.hud.pickups[1]}`, W - 24, 86);
    c.textAlign = 'left';
    c.font = `800 10px ${FONT}`;
    c.fillText('DASH', 268, 58);
    c.lineWidth = 2;
    c.beginPath();
    c.arc(282, 30, 13, 0, Math.PI * 2);
    c.stroke();
  });
  press.tint('orange', 0.25, (c) => {
    roundRect(c, 58, 22, 190, 16, 8);
    c.fill();
  });
  press.solid('orange', (c) => {
    roundRect(c, 58, 22, 190 * S.hud.ink, 16, 8);
    c.fill();
  });
  press.solid('teal', (c) => {
    c.beginPath();
    c.moveTo(282, 30);
    c.arc(282, 30, 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * S.hud.dash);
    c.fill();
  });
  press.solid('teal', (c) => leaf(c, W - 82, 81, 9, -0.5));
  press.solid('yellow', (c) => leaf(c, W - 82, 81, 9, -0.5));

  press.print(ctx);
}

function roundRect(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

// ---- hero sheet -----------------------------------------------------------------------

export async function renderSheet(ctx, W, H, dpr) {
  const press = new Press(W, H, dpr, 29);
  const ground = 250;
  const poses = [
    ['roll', 'rolls on its own', 0.4],
    ['dash', 'dash', -2.1],
    ['air', 'airborne', 1.3],
    ['bonk', 'bonk!', 2.2],
    ['hold', 'back at the flag', 0],
  ];
  const r = 52;
  poses.forEach(([pose, label, angle], i) => {
    const cx = 92 + i * 150;
    const cy = pose === 'air' ? ground - r - 40 : ground - r;
    press.tint('teal', 0.35, (c) => c.fillRect(cx - 70, ground, 140, 3));
    if (pose === 'air') press.tint('navy', 0.25, (c) => {
      c.beginPath();
      c.ellipse(cx, ground + 2, r * 0.7, 5, 0, 0, Math.PI * 2);
      c.fill();
    });
    if (pose === 'dash') press.tint('navy', 0.5, (c) => {
      c.lineCap = 'round';
      for (const [dy, len] of [[-14, 46], [2, 62], [18, 38]]) {
        c.lineWidth = 4;
        c.beginPath();
        c.moveTo(cx - r - 6, cy + dy);
        c.lineTo(cx - r - 6 - len, cy + dy);
        c.stroke();
      }
    });
    snail(press, cx, cy, r, { angle, pose });
    press.solid('navy', (c) => {
      c.font = `800 13px ${FONT}`;
      c.textAlign = 'center';
      c.fillText(label.toUpperCase(), cx, ground + 32);
    });
  });
  press.solid('navy', (c) => {
    c.font = `800 22px ${FONT}`;
    c.fillText('Swift', 24, 40);
    c.font = `600 13px ${FONT}`;
    c.fillText('a garden snail with places to be. The shell is the ball; the spiral shows the spin.', 24, 62);
    c.fillText('Eyestalks stay upright, sweep back on a dash and go limp on a bonk.', 24, 80);
  });

  // key: ink ageing, hazards, collectible, checkpoint
  const kx = 800;
  press.solid('navy', (c) => {
    c.font = `800 13px ${FONT}`;
    c.fillText('YOUR INK, FRESH TO MELTING', kx, 112);
    c.fillText('HAZARD', kx, 202);
    c.fillText('LEAF', kx + 190, 202);
    c.fillText('CHECKPOINT', kx + 310, 202);
  });
  const cam = { x: (x) => x, y: (y) => y };
  const n = 10;
  for (let i = 0; i < n; i++) {
    const age = i / (n - 1);
    const a = [kx + i * 42, 140];
    const b = [kx + (i + 1) * 42, 140];
    inkStroke(press, cam, { pts: [a, b], age: [age, age] }, 10);
  }
  press.solid('navy', (c) => {
    spikes(c, cam, kx, kx + 140, 300, 236, 7, 3);
    c.fillRect(kx, 280, 140, 20);
  });
  press.knock('navy', (c) => stripes(c, kx, 282, 140, 14, 12, 3.5));
  press.solid('teal', (c) => leaf(c, kx + 215, 265, 22, -0.5));
  press.solid('yellow', (c) => leaf(c, kx + 215, 265, 22, -0.5));
  press.knock('teal', (c) => leafVein(c, kx + 215, 265, 22, -0.5, 2.5));
  press.solid('navy', (c) => c.fillRect(kx + 330, 220, 3, 80));
  press.solid('yellow', (c) => {
    c.beginPath();
    c.moveTo(kx + 333, 220);
    c.quadraticCurveTo(kx + 355, 218, kx + 375, 232);
    c.quadraticCurveTo(kx + 355, 238, kx + 333, 246);
    c.fill();
  });
  press.print(ctx);
}
