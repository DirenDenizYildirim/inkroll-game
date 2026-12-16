// World 1 backdrops (rain, evening and night paintings).  See vangogh.js for the conventions.
//
// Each painting has its own pair of inks, printed in order: a dark one first (always a
// mid-dark blue, never black, so the key-black playfield stays in front after the wash),
// then a warm one over it.  A shape in the dark ink that must sit in front of the warm ink
// is "knocked out": inked on the dark block and carved from the warm one.

import { gouge, taper, polygon, streamlines, rng } from '../print.js';
import { hillLine } from './vangogh.js';

// Ink a shape on `front` and cut the same shape out of `back`, so `front` shows over it.
// fn is called twice, so it must not draw random numbers itself.
function knock(P, front, back, fn) {
  P.ink(front, fn);
  P.carve(back, fn);
}

function fillPts(c, pts) {
  polygon(c, pts);
  c.fill();
}

// Many gouge marks (each [x0, y0, x1, y1, w], as print.js's gouge) cut in one path, so a
// few thousand of them cost one fill instead of thousands.
function gouges(c, list) {
  c.beginPath();
  for (const [x0, y0, x1, y1, w] of list) {
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const nx = (-(y1 - y0) / len) * w;
    const ny = ((x1 - x0) / len) * w;
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    c.moveTo(x0, y0);
    c.quadraticCurveTo(mx + nx, my + ny, x1, y1);
    c.quadraticCurveTo(mx - nx, my - ny, x0, y0);
  }
  c.fill();
}

// Horizontal gouges across [x0, x1] at height y; `w` is the cut's width, `gap` the mean
// space between cuts along the row.
function rowCuts(c, r, x0, x1, y, w, len, gap, wob = 2) {
  let x = x0 - r() * len;
  while (x < x1) {
    const l = len * (0.5 + r());
    gouge(c, x, y + (r() - 0.5) * wob, x + l, y + (r() - 0.5) * wob, w * (0.75 + r() * 0.5));
    x += l + gap * (0.3 + r() * 1.4);
  }
}

// ---- Bridge in the Rain (after Hiroshige), 1887 ------------------------------------------

// A walker on the bridge, built from a few parts in design units (feet at (0, 0), head top
// at about (0, -100)).  Dark parts are the figure, light parts the umbrella or the straw
// cape and hat, cuts the ribs and straw carved into the light parts.
// kind: 'umbrella' | 'mino' (straw cape and hat) | 'pair' (two under one umbrella).
function walkerParts({ kind, stride }) {
  const dark = [];
  const light = [];
  const cuts = [];
  const body = (du) => {
    dark.push(['line', 8, [[du + 1, -34], [du + 3 + stride * 9, -17], [du + 2 + stride * 19, -1]]]);
    dark.push(['line', 8, [[du - 3, -34], [du - 6 - stride * 4, -17], [du - 4 - stride * 14, -2]]]);
    dark.push(['poly', 0, [[du - 12, -29], [du - 9, -62], [du - 3, -71], [du + 8, -70], [du + 13, -58], [du + 16, -29], [du + 2, -25]]]);
    dark.push(['circle', 8.5, [[du + 4, -78]]]);
  };
  if (kind === 'mino') {
    body(0);
    const hem = [];
    for (let i = 0; i <= 8; i++) hem.push([22 - i * 5.5, -24 - (i % 2) * 7]);
    light.push(['poly', 0, [[-2, -76], [10, -73], [23, -44], ...hem, [-23, -42], [-11, -70]]]);
    light.push(['poly', 0, [[-27, -81], [3, -100], [31, -81], [3, -86]]]);
    for (let i = -3; i <= 3; i++) cuts.push([i * 3 + 2, -70, i * 6.2, -32, 2.6]);
    cuts.push([-17, -84, 21, -84, 2.4]);
  } else {
    const pair = kind === 'pair';
    const cu = pair ? -8 : 0; // umbrella pole
    const rad = pair ? 40 : 32;
    body(0);
    if (pair) body(-19);
    dark.push(['line', 3, [[cu, -60], [cu + 2, -100]]]);
    const dome = [];
    for (let i = 0; i <= 14; i++) {
      const a = Math.PI * (i / 14);
      dome.push([cu + 2 + Math.cos(a) * rad, -96 - Math.sin(a) * rad * 0.45]);
    }
    for (let i = 6; i >= 0; i--) dome.push([cu + 2 - rad + (2 * rad * i) / 6, -96 + (i % 2 ? 4 : 0)]);
    light.push(['poly', 0, dome]);
    for (const a of [0.2, 0.4, 0.6, 0.8]) cuts.push([cu + 2, -108, cu + 2 + Math.cos(Math.PI * a) * rad * 0.95, -96, 2.6]);
  }
  return { dark, light, cuts };
}

// Draw a walker {x, y, h, dir, lean, parts} at feet (x, y), h tall, facing dir (+1 right).
// part: 'dark' | 'light' (fill), 'halo' (everything, grown by `halo` design units), 'cuts'.
function walker(c, { x, y, h, dir, lean, parts }, part, halo = 0) {
  const s = h / 100;
  const T = (u, v) => [x + dir * (u - lean * v) * s, y + v * s];
  if (part === 'cuts') {
    for (const [u0, v0, u1, v1, w] of parts.cuts) gouge(c, ...T(u0, v0), ...T(u1, v1), w * s);
    return;
  }
  const list = part === 'halo' ? [...parts.dark, ...parts.light] : parts[part];
  c.lineCap = c.lineJoin = 'round';
  for (const [type, w, pts] of list) {
    if (type === 'circle') {
      c.beginPath();
      c.arc(...T(...pts[0]), (w + halo) * s, 0, Math.PI * 2);
      c.fill();
      continue;
    }
    c.beginPath();
    pts.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](...T(p[0], p[1])));
    if (type === 'poly') {
      c.closePath();
      c.fill();
    }
    if (type === 'line' || halo) {
      c.lineWidth = (w + 2 * halo) * s;
      c.stroke();
    }
  }
}

// Print a walker: a paper halo cut round it, the figure dark, umbrella or straw warm.
function printWalker(P, D, Y, w) {
  const all = (c) => walker(c, w, 'halo', 4);
  P.carve(D, all);
  P.carve(Y, all);
  P.ink(D, (c) => walker(c, w, 'dark'));
  P.ink(Y, (c) => walker(c, w, 'light'));
  P.carve(Y, (c) => walker(c, w, 'cuts'));
}

function bridgeInRain(P, W, H, { horizon = 0.62 } = {}) {
  const D = 'prussian';
  const Y = 'ochre';
  const r = rng(1887);
  const hz = H * horizon;
  const sw = Math.max(1.5, H * 0.0045);
  const along = (f, x0 = -20, x1 = W + 20, off = 0) => {
    const pts = [];
    for (let x = x0; x <= x1; x += 10) pts.push([x, f(x) + off]);
    return pts;
  };
  const strokePts = (c, pts) => {
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.stroke();
  };

  // the bridge: a long asymmetric arc, low at the left, its crown right of centre
  const u0 = 0.58;
  const yc = H * 0.34;
  const yl = H * (horizon - 0.03);
  const yr = H * 0.45;
  const deck = (x) => {
    const u = x / W;
    return u < u0 ? yc + (yl - yc) * ((u0 - u) / (u0 + 0.05)) ** 2 : yc + (yr - yc) * ((u - u0) / (1.05 - u0)) ** 2;
  };
  const deckW = H * 0.05; // the deck's walking surface, seen from above
  const railH = H * 0.042;
  const fasciaH = H * 0.016;
  const cloud = hillLine(W, H, 0.115, 0.03, 17); // lower edge of the dark cloud bank
  const bank = hillLine(W, H, 0.232, 0.004, 11); // far waterline
  const trees = hillLine(W, H, 0.198, 0.008, 13);

  // sky: a dark cloud bank, then fine cuts widening toward the far bank (a bokashi)
  P.ink(D, (c) => c.fillRect(0, 0, W, H));
  P.carve(D, (c) => {
    const gap = H * 0.0085;
    for (let y = H * 0.07; y < H * 0.24; y += gap) {
      let x = -r() * 200;
      while (x < W) {
        const l = W * (0.08 + r() * 0.22);
        const yy = y + (r() - 0.5) * 2;
        const t = Math.max(0, Math.min(1, (yy - cloud(x + l / 2)) / (trees(x) - cloud(x + l / 2) - H * 0.01)));
        if (t > 0) gouge(c, x, yy, x + l, yy + (r() - 0.5) * 3, gap * (0.1 + 1.0 * t ** 1.2));
        else if (r() < 0.25) gouge(c, x, yy, x + l * 0.5, yy, sw * 0.35); // a few streaks in the cloud
        x += l + W * 0.004 + r() * W * 0.01;
      }
    }
  });

  // the far bank (Atake): a low strip of trees and roofs
  const crest = [];
  for (let x = -30; x < W + 30; ) {
    const w = W * (0.01 + r() * 0.022);
    const tall = r() < 0.2 ? H * (0.006 + r() * 0.014) : 0;
    const base = trees(x);
    if (r() < 0.2) {
      // a roof: a low ridge with upturned eaves
      crest.push([x, base + H * 0.01], [x + w * 0.12, base - H * 0.003], [x + w * 0.88, base - H * 0.003], [x + w, base + H * 0.01]);
    } else {
      for (let i = 0; i <= 6; i++) {
        const a = Math.PI * (i / 6);
        crest.push([x + w * (1 - Math.cos(a)) * 0.5, base - Math.sin(a) * (H * 0.007 + tall) - (r() - 0.5) * H * 0.003]);
      }
    }
    x += w * (0.75 + r() * 0.25);
  }
  P.ink(D, (c) => fillPts(c, [...crest, [W + 30, bank(W) + H * 0.004], [-30, bank(0) + H * 0.004]]));
  P.carve(D, (c) => {
    // rain-softened trunks and a clean waterline
    for (let i = 0; i < 220; i++) {
      const x = r() * W;
      const y = trees(x) + r() * H * 0.022;
      gouge(c, x, y, x - H * 0.002, y + H * (0.006 + r() * 0.01), sw * 0.3);
    }
    c.lineWidth = sw * 0.5;
    strokePts(c, along(bank, -20, W + 20, H * 0.007));
  });

  // the river: long flat cuts, paler near the far bank, darker toward us
  P.carve(D, (c) => {
    for (let y = H * 0.25, gap = H * 0.008; y < hz + H * 0.05; y += gap, gap *= 1.045) {
      const t = Math.min(1, (y - H * 0.25) / (hz - H * 0.25));
      rowCuts(c, r, 0, W, y, gap * (0.6 - 0.42 * t), W * (0.05 + 0.04 * t), W * (0.006 + 0.07 * t), 2);
    }
  });

  // the raftsman, poling his logs downstream
  {
    const x = 0.12 * W;
    const y = H * 0.335;
    const L = W * 0.075;
    const raft = [[x - L / 2, y], [x + L / 2, y - H * 0.01], [x + L / 2 + H * 0.006, y + H * 0.006], [x - L / 2 + H * 0.006, y + H * 0.016]];
    const pole = [x - L * 0.26, y + H * 0.04, x + L * 0.34, y - H * 0.085];
    const man = { x: x - L * 0.08, y: y - H * 0.001, h: H * 0.07, dir: 1, lean: 0.18, parts: walkerParts({ kind: 'mino', stride: 0.3 }) };
    P.carve(D, (c) => {
      c.lineWidth = sw * 1.2;
      c.lineJoin = 'round';
      polygon(c, raft);
      c.stroke();
      c.beginPath();
      c.moveTo(pole[0], pole[1]);
      c.lineTo(pole[2], pole[3]);
      c.stroke();
      // ripples spreading from the raft
      for (let k = 1; k <= 3; k++) gouge(c, x - L * (0.6 + k * 0.15), y + H * (0.008 + k * 0.007), x + L * (0.3 + k * 0.1), y + H * (0.008 + k * 0.007), sw * 0.6);
    });
    P.ink(Y, (c) => fillPts(c, raft));
    P.carve(Y, (c) => {
      for (let k = 1; k < 3; k++) gouge(c, x - L / 2 + H * 0.002 * k, y + H * 0.0055 * k, x + L / 2 + H * 0.002 * k, y - H * 0.01 + H * 0.0055 * k, sw * 0.3);
    });
    knock(P, D, Y, (c) => {
      c.lineWidth = sw * 0.55;
      c.beginPath();
      c.moveTo(pole[0], pole[1]);
      c.lineTo(pole[2], pole[3]);
      c.stroke();
    });
    printWalker(P, D, Y, man);
  }

  // piers: bents of posts with a tie beam, standing dark in the water under the deck
  for (let x = W * 0.03; x < W; x += W * (0.06 + r() * 0.035)) {
    const top = deck(x) + deckW + fasciaH - 2;
    const bot = hz + H * 0.1;
    const n = 2 + Math.floor(r() * 2.5);
    const posts = [];
    for (let k = 0; k < n; k++) posts.push(x + (k - (n - 1) / 2) * H * 0.022 + (r() - 0.5) * H * 0.005);
    const pw = H * 0.011;
    const tie = top + (bot - top) * (0.1 + r() * 0.06);
    P.carve(D, (c) => {
      // a white line down the shadow side of each post, as the cutter leaves it
      for (const px of posts) c.fillRect(px + pw / 2, top + H * 0.01, Math.max(1.5, H * 0.0025), bot - top);
    });
    P.ink(D, (c) => {
      for (const px of posts) c.fillRect(px - pw / 2, top, pw, bot - top);
      c.fillRect(posts[0] - pw, tie, posts[n - 1] - posts[0] + 2 * pw, H * 0.009);
    });
    P.ink(Y, (c) => {
      for (const px of posts) c.fillRect(px - pw / 2, top + H * 0.006, pw * 0.42, (bot - top) * 0.6);
      c.fillRect(posts[0] - pw, tie, posts[n - 1] - posts[0] + 2 * pw, H * 0.003);
    });
    P.carve(Y, (c) => {
      // the lit side breaks up toward the water
      for (const px of posts) {
        for (let y = top + (bot - top) * 0.3; y < top + (bot - top) * 0.6; y += H * 0.012) gouge(c, px - pw / 2, y, px - pw / 2 + pw * 0.42, y + H * 0.004, H * 0.004);
      }
    });
    P.carve(D, (c) => {
      // the water ringing the posts
      for (const px of posts) gouge(c, px - pw * 1.4, top + (bot - top) * 0.62, px + pw * 1.4, top + (bot - top) * 0.62, sw * 0.5);
    });
  }

  // the deck: the fascia beam in shadow, the planked walking surface over it
  P.ink(D, (c) => fillPts(c, [...along(deck, -20, W + 20, deckW), ...along(deck, -20, W + 20, deckW + fasciaH).reverse()]));
  P.ink(Y, (c) => {
    fillPts(c, [...along(deck), ...along(deck, -20, W + 20, deckW).reverse()]);
    // beam ends along the fascia
    for (let x = 0; x < W; x += W * 0.022) c.fillRect(x, deck(x) + deckW + fasciaH * 0.25, H * 0.006, fasciaH * 0.5);
  });
  P.carve(Y, (c) => {
    // planks, laid across the bridge, and the near curb
    for (let x = -10; x < W + 10; x += H * 0.009) {
      const y = deck(x);
      gouge(c, x + H * 0.002, y + H * 0.004, x - H * 0.004, y + deckW - H * 0.003, sw * 0.32);
    }
    c.lineWidth = sw * 0.5;
    strokePts(c, along(deck, -20, W + 20, deckW - H * 0.006));
  });

  // the far railing: posts, a top rail and a mid rail
  P.carve(D, (c) => {
    c.lineWidth = sw * 0.8;
    strokePts(c, along(deck, -20, W + 20, -railH - H * 0.005));
  });
  P.ink(Y, (c) => {
    c.lineWidth = H * 0.0065;
    strokePts(c, along(deck, -20, W + 20, -railH));
    c.lineWidth = H * 0.004;
    strokePts(c, along(deck, -20, W + 20, -railH * 0.45));
    let k = 0;
    for (let x = W * 0.01; x < W; x += W * 0.014, k++) {
      const y = deck(x);
      const main = k % 6 === 0;
      const pw = main ? H * 0.008 : H * 0.0042;
      const up = main ? H * 0.008 : 0;
      c.fillRect(x - pw / 2, y - railH - up, pw, railH + H * 0.004 + up);
      if (main) {
        // giboshi: the onion cap on a main post
        c.beginPath();
        c.arc(x, y - railH - H * 0.012, H * 0.0065, 0, Math.PI * 2);
        c.fill();
      }
    }
  });

  // hurrying walkers in both directions, in front of the railing
  const plan = [
    [0.22, 'umbrella', 1], [0.29, 'mino', -1], [0.335, 'mino', -1], [0.45, 'pair', 1], [0.6, 'umbrella', -1],
    [0.7, 'mino', 1], [0.76, 'umbrella', 1], [0.88, 'pair', -1],
  ];
  for (const [u, kind, dir] of plan) {
    const x = (u + (r() - 0.5) * 0.02) * W;
    const parts = walkerParts({ kind, stride: 0.8 + r() * 0.4 });
    printWalker(P, D, Y, { x, y: deck(x) + deckW * 0.72, h: H * (0.09 + r() * 0.012), dir, lean: 0.14 + r() * 0.1, parts });
  }

  // the rain: long fine cuts through both blocks, in two slants as Hiroshige drew it
  const rain = (slant, step, w, len) => {
    const cuts = [];
    for (let x = -H * 0.3; x < W + H * 0.2; x += step * (0.5 + r())) {
      for (let y = -r() * H * 0.3; y < hz + H * 0.08; ) {
        const l = H * len * (0.4 + r());
        const x0 = x + slant * y;
        cuts.push([x0, y, x0 + slant * l, y + l, w * (0.7 + r() * 0.6)]);
        y += l + H * (0.04 + r() * 0.2);
      }
    }
    const fn = (c) => gouges(c, cuts);
    P.carve(D, fn);
    P.carve(Y, fn);
  };
  rain(-0.2, H * 0.011, Math.max(1.1, H * 0.0017), 0.22);
  rain(-0.08, H * 0.032, Math.max(0.9, H * 0.0012), 0.14);

  // a hint of Van Gogh's painted border: side cartouches of lettering-like marks
  const fw = W * 0.024;
  for (const fx of [0, W - fw]) {
    P.carve(D, (c) => c.fillRect(fx, 0, fw, H));
    P.ink(Y, (c) => c.fillRect(fx, 0, fw, H));
    const inset = fw * 0.14;
    for (const [py0, py1] of [[H * 0.08, H * 0.37], [H * 0.42, H * 0.56]]) {
      P.carve(Y, (c) => c.fillRect(fx + inset, py0, fw - 2 * inset, py1 - py0));
      const cell = (fw - 2 * inset) * 0.72;
      const cx = fx + fw / 2;
      const marks = [];
      for (let y = py0 + cell * 0.8; y < py1 - cell * 0.5; y += cell * 1.2) {
        const n = 3 + Math.floor(r() * 3);
        for (let i = 0; i < n; i++) {
          const a = r() < 0.45 ? 0 : r() < 0.5 ? Math.PI / 2 : ((r() < 0.5 ? 1 : -1) * Math.PI) / 4;
          const l = cell * (0.3 + r() * 0.5);
          const mx = cx + (r() - 0.5) * cell * 0.55;
          const my = y + (r() - 0.5) * cell * 0.55;
          marks.push([mx - (Math.cos(a) * l) / 2, my - (Math.sin(a) * l) / 2, mx + (Math.cos(a) * l) / 2, my + (Math.sin(a) * l) / 2]);
        }
      }
      P.ink(D, (c) => {
        for (const [ax, ay, bx, by] of marks) gouge(c, ax, ay, bx, by, Math.max(1.8, H * 0.0042));
      });
    }
  }
}

// ---- Café Terrace at Night, 1888 ---------------------------------------------------------

// A flower of a star: a warm core and two rings of petals cut from the dark around it.
function rosette(P, D, Y, x, y, rad, r) {
  const rings = [];
  for (const [k0, k1, n0] of [[1.45, 2.3, 8], [2.55, 3.4, 13]]) {
    const n = n0 + Math.floor(r() * 3);
    const ph = r() * Math.PI;
    for (let i = 0; i < n; i++) {
      const a = ph + (i / n) * Math.PI * 2;
      rings.push([a, rad * (k0 + r() * 0.15), rad * (k1 + r() * 0.3), rad * (k0 < 2 ? 0.55 : 0.4)]);
    }
  }
  P.carve(D, (c) => {
    c.beginPath();
    c.arc(x, y, rad * 1.22, 0, Math.PI * 2);
    c.fill();
    for (const [a, r0, r1, w] of rings) gouge(c, x + Math.cos(a) * r0, y + Math.sin(a) * r0, x + Math.cos(a) * r1, y + Math.sin(a) * r1, w);
  });
  P.ink(Y, (c) => {
    c.beginPath();
    c.arc(x, y, rad, 0, Math.PI * 2);
    c.fill();
    for (const [a, r0, r1, w] of rings) if (r0 < rad * 2) gouge(c, x + Math.cos(a) * r0, y + Math.sin(a) * r0, x + Math.cos(a) * (r0 + r1) * 0.5, y + Math.sin(a) * (r0 + r1) * 0.5, w * 0.7);
  });
  P.carve(Y, (c) => {
    c.beginPath();
    c.arc(x - rad * 0.15, y - rad * 0.15, rad * 0.4, 0, Math.PI * 2);
    c.fill();
  });
}

function cafeTerrace(P, W, H, { horizon = 0.62 } = {}) {
  const D = 'ultramarine';
  const Y = 'chrome';
  const r = rng(1888);
  const sw = Math.max(1.5, H * 0.0045);

  // A pinhole view down the street (metres; X across, Z into the picture, Yh up).
  const fx = 0.5 * W;
  const fy = 1.12 * H;
  const vx = 0.56 * W;
  const vy = H * Math.min(0.42, horizon - 0.18);
  const EYE = 1.5;
  const pr = (X, Yh, Z) => [vx + (X * fx) / Z, vy + ((EYE - Yh) * fy) / Z];
  const zs = (z0, z1, n = 24) => Array.from({ length: n + 1 }, (_, i) => z0 * (z1 / z0) ** (i / n));
  const wall = (X, y0, y1, z0, z1, n = 12) => [...zs(z0, z1, n).map((z) => pr(X, y0, z)), ...zs(z0, z1, n).reverse().map((z) => pr(X, y1, z))];
  const ground = (X0, X1, z0, z1, n = 12) => [...zs(z0, z1, n).map((z) => pr(X0, 0, z)), ...zs(z0, z1, n).reverse().map((z) => pr(X1, 0, z))];
  const rect = (X, y0, y1, a, b) => [pr(X, y0, a), pr(X, y1, a), pr(X, y1, b), pr(X, y0, b)];
  const run = (c, X, Yh, z0, z1, n = 8) => {
    c.beginPath();
    zs(z0, z1, n).forEach((z, i) => c[i ? 'lineTo' : 'moveTo'](...pr(X, Yh, z)));
    c.stroke();
  };
  // a window frame cut as four gouges, overshooting a little at the corners
  const frame = (c, q, w) => {
    for (let i = 0; i < 4; i++) {
      const [ax, ay] = q[i];
      const [bx, by] = q[(i + 1) % 4];
      gouge(c, ax - (bx - ax) * 0.06, ay - (by - ay) * 0.06, bx + (bx - ax) * 0.06, by + (by - ay) * 0.06, w);
    }
  };
  // broken courses of stone on a wall, cut as dashes that run toward the vanishing point
  const courses = (c, rr, X, z0, z1, y0, y1, step) => {
    for (let y = y0; y < y1; y += step) {
      for (let z = z0 * (1 + rr() * 0.1); z < z1; ) {
        const z2 = Math.min(z1, z * (1.05 + rr() * 0.12));
        gouge(c, ...pr(X, y, z), ...pr(X, y + (rr() - 0.5) * 0.04, z2), sw * (0.35 + rr() * 0.35));
        z = z2 * (1.03 + rr() * 0.1);
      }
    }
  };
  const LEFT = -6; // the café's wall
  const RIGHT = 6; // the houses opposite
  const CURB = -2.5; // the terrace's edge
  const AW_END = 12; // the awning's far end
  const FAR = 55; // the houses closing the street
  const left = [[1, 22, 4.7], [22, 34, 4.1], [34, FAR, 5.2]]; // [z0, z1, height]
  const right = [[1, 14, 7.6], [14, 23, 6.2], [23, 32, 7.0], [32, 44, 5.6], [44, FAR, 6.4]];
  const endH = 6.0;

  // where the sky stops, along x
  const roofAt = (x) => {
    let y = vy - ((endH - EYE) * fy) / FAR;
    const side = x < vx ? LEFT : RIGHT;
    const z = (side * fx) / (x - vx);
    if (z > 0 && z < FAR) {
      for (const [z0, z1, h] of side === LEFT ? left : right) if (z >= z0 && z < z1) y = vy - ((h - EYE) * fy) / z;
    }
    return y;
  };

  // night: the whole block; the sky carved in short dabs that ring the stars
  P.ink(D, (c) => c.fillRect(0, 0, W, H));
  const stars = [
    [0.36, 0.1, 0.8], [0.43, 0.23, 1.0], [0.505, 0.1, 1.2], [0.575, 0.21, 0.8], [0.645, 0.1, 1.0],
    [0.48, 0.33, 0.55], [0.29, 0.07, 0.7], [0.61, 0.31, 0.5], [0.72, 0.05, 0.65], [0.4, 0.36, 0.42],
  ]
    .map(([u, v, k]) => [u * W, v * H, k * H * 0.016])
    .filter(([x, y, k]) => y < roofAt(x) - k * 2.2);
  const sky = (x, y) => y < roofAt(x) - H * 0.014;
  P.carve(D, (c) => {
    const gap = H * 0.017;
    for (let y = gap * 0.4; y < vy; y += gap * 0.8) {
      for (let x = r() * gap; x < W; x += gap * (0.9 + r() * 0.7)) {
        const yy = y + (r() - 0.5) * gap * 0.6;
        if (!sky(x, yy)) continue;
        let near = 1e9;
        let a = (r() - 0.5) * 0.4;
        for (const [sx, sy, sr] of stars) {
          const d = Math.hypot(x - sx, yy - sy) / sr;
          if (d < near) {
            near = d;
            a = Math.atan2(yy - sy, x - sx) + Math.PI / 2 + (r() - 0.5) * 0.25;
          }
        }
        if (near < 3.6) continue;
        const ring = near < 5.4 && r() < 0.8;
        if (!ring) {
          a = (r() - 0.5) * 0.5;
          if (r() < 0.45) continue;
        }
        const l = gap * (ring ? 0.9 + r() * 0.5 : 0.6 + r() * 0.8);
        const w = sw * (ring ? 1.05 : 0.6 + 0.5 * (yy / vy));
        gouge(c, x - (Math.cos(a) * l) / 2, yy - (Math.sin(a) * l) / 2, x + (Math.cos(a) * l) / 2, yy + (Math.sin(a) * l) / 2, w);
      }
    }
    // a clean cut along the roofs
    c.lineWidth = sw * 0.8;
    c.beginPath();
    for (let x = 0; x <= W; x += 4) c.lineTo(x, roofAt(x) - H * 0.007);
    c.stroke();
  });
  for (const [x, y, k] of stars) rosette(P, D, Y, x, y, k, r);

  // the houses: cornices, shutters, a few lit windows and shop fronts
  for (const [X, list, seed] of [[RIGHT, right, 60], [LEFT, left.slice(1), 40]]) {
    const rr = rng(seed);
    for (const [z0, z1, h] of list) {
      const floors = Math.max(1, Math.round((h - 1) / 2.9));
      const lit = [];
      const shut = [];
      for (let fl = 0; fl < floors; fl++) {
        const y0 = fl ? 0.9 + fl * 2.9 : 0.15;
        const y1 = fl ? y0 + 1.5 : 2.3;
        for (let z = z0 + 0.5 + rr() * 0.4; z + 1.1 < z1; z += 1.9 + rr() * 0.9) {
          const win = [z, z + (fl ? 0.9 : 1.3), y0, y1];
          (rr() < (fl ? 0.22 : 0.5) ? lit : shut).push(win);
        }
      }
      P.carve(D, (c) => {
        courses(c, rr, X, z0, z1, 0.45, h - 0.5, 0.75);
        c.lineWidth = sw * 0.7;
        for (let fl = 1; fl < floors; fl++) run(c, X, fl * 2.9 + 0.35, z0, z1);
        run(c, X, h - 0.3, z0, z1);
        c.beginPath();
        c.moveTo(...pr(X, 0, z0));
        c.lineTo(...pr(X, h, z0));
        c.stroke();
        for (const [a, b, y0, y1] of shut) {
          // shutters: a frame cut in four strokes, and slats
          frame(c, rect(X, y0, y1, a, b), sw * 0.9);
          for (let k = 1; k < 5; k++) gouge(c, ...pr(X, y0 + ((y1 - y0) * k) / 5, a), ...pr(X, y0 + ((y1 - y0) * k) / 5, b), sw * 0.45);
        }
      });
      P.ink(Y, (c) => {
        for (const [a, b, y0, y1] of lit) fillPts(c, rect(X, y0, y1, a, b));
      });
      P.carve(Y, (c) => {
        c.lineWidth = sw * 0.45;
        for (const [a, b, y0, y1] of lit) {
          c.beginPath();
          c.moveTo(...pr(X, y0, (a + b) / 2));
          c.lineTo(...pr(X, y1, (a + b) / 2));
          c.moveTo(...pr(X, y0 + (y1 - y0) * 0.6, a));
          c.lineTo(...pr(X, y0 + (y1 - y0) * 0.6, b));
          c.stroke();
        }
      });
    }
  }
  P.ink(D, (c) => {
    // chimneys on the right-hand roofs
    for (const [z0, z1, h] of right) {
      for (const t of [0.3, 0.75]) {
        const z = z0 + (z1 - z0) * t;
        fillPts(c, rect(RIGHT + 0.8, h - 0.2, h + 0.9, z, z + 0.6));
      }
    }
  });
  // the houses closing the street, with a lit doorway
  P.carve(D, (c) => {
    c.lineWidth = sw * 0.45;
    for (let X = LEFT + 1.5; X < RIGHT - 1; X += 2.3) {
      const [x0, y0] = pr(X, 1.3, FAR);
      const [x1, y1] = pr(X + 0.8, 2.7, FAR);
      c.strokeRect(x0, y1, x1 - x0, y0 - y1);
    }
  });
  P.ink(Y, (c) => {
    const [x0, y0] = pr(0.4, 0, FAR);
    const [x1, y1] = pr(1.5, 2.4, FAR);
    c.fillRect(x0, y1, x1 - x0, y0 - y1);
  });

  // the street: cobbles cut as dabs, receding; those nearest the terrace catch its light
  const cobbles = [];
  for (let z = 4, k = 0; z < FAR; z *= 1.05, k++) {
    const s = fx / z;
    const dz = (fy / z) * EYE * 0.05;
    for (let X = CURB + 0.15 + (k % 2) * 0.14; X < RIGHT - 0.1; X += 0.28 + r() * 0.12) {
      if (r() < 0.08 + (z / FAR) ** 0.7 * 0.75) continue;
      const [x, y] = pr(X + (r() - 0.5) * 0.08, 0, z);
      const w = 0.25 * s * (0.6 + r() * 0.45) * (1 - (z / FAR) * 0.35);
      if (w < 1.6) continue;
      const lit = r() < Math.max(0, 1 - (X - CURB) / 3.5) * Math.max(0, 1.15 - z / 22) * 1.5;
      cobbles.push([x, y + (r() - 0.5) * dz * 0.4, w, Math.max(1.2, dz * (0.55 + r() * 0.35)), (r() - 0.5) * 0.12, lit]);
    }
  }
  const dab = (c, [x, y, w, h, a]) => gouge(c, x - (w / 2) * Math.cos(a), y - (w / 2) * Math.sin(a), x + (w / 2) * Math.cos(a), y + (w / 2) * Math.sin(a), h);
  P.carve(D, (c) => {
    for (const cb of cobbles) dab(c, cb);
    c.lineWidth = sw * 0.7;
    c.beginPath();
    c.moveTo(...pr(CURB, 0, 3));
    c.lineTo(...pr(CURB, 0, FAR));
    c.stroke();
  });
  P.ink(Y, (c) => {
    for (const cb of cobbles) if (cb[5]) dab(c, [cb[0], cb[1], cb[2] * 1.05, cb[3] * 1.15, cb[4]]);
  });

  // the terrace: the café wall under the awning, lit but hatched down, and the floor
  P.ink(Y, (c) => {
    fillPts(c, wall(LEFT, 0, 3.2, 1, AW_END + 1.2));
    fillPts(c, ground(LEFT, CURB, 1, AW_END + 1.5));
  });
  P.carve(Y, (c) => {
    // hatching that thickens toward the awning's shadow
    for (let y = 0.2; y < 3.2; y += 0.12) {
      const t = Math.max(0, (y - 1.2) / 1.6);
      c.lineWidth = Math.max(0.8, sw * (0.25 + 1.2 * t * t));
      run(c, LEFT, y, 1, AW_END + 1.2, 10);
    }
    // floor boards toward the vanishing point
    for (let X = LEFT + 0.45; X < CURB; X += 0.45) gouge(c, ...pr(X, 0, 2.5), ...pr(X, 0, AW_END + 1.5), sw * 0.4);
  });
  // doors and windows in the café wall: dark frames round a lit interior
  const openings = [[2.4, 3.8, 0.8, 2.45], [4.9, 6.1, 0.9, 2.45], [7.2, 8.0, 0, 2.55], [9.0, 10.0, 0.9, 2.45], [11.0, 11.6, 0, 2.55]];
  knock(P, D, Y, (c) => {
    for (const [a, b, y0, y1] of openings) fillPts(c, rect(LEFT, y0, y1, a, b));
  });
  P.ink(Y, (c) => {
    for (const [a, b, y0, y1] of openings) {
      const m = (b - a) * 0.16;
      fillPts(c, rect(LEFT, y0 + 0.25, y1 - 0.22, a + m, b - m));
    }
  });
  P.carve(Y, (c) => {
    c.lineWidth = sw * 0.5;
    for (const [a, b, y0, y1] of openings) {
      c.beginPath();
      c.moveTo(...pr(LEFT, y0 + 0.25, (a + b) / 2));
      c.lineTo(...pr(LEFT, y1 - 0.22, (a + b) / 2));
      c.stroke();
    }
  });

  // tables, chairs and the people at them, and passers-by in the street, back to front
  const things = [];
  for (const z of [4.4, 5.6, 6.9, 8.3, 9.8, 11.4, 13]) {
    for (const X of [-5.2, -4.1, -3.05]) {
      if (r() < 0.15) continue;
      const zz = z + (r() - 0.5) * 0.5;
      const XX = X + (r() - 0.5) * 0.25;
      things.push(['table', XX, zz]);
      if (r() < 0.55) things.push(['sitter', XX + (r() < 0.5 ? -0.42 : 0.42), zz + 0.15, r() < 0.5]);
      else things.push(['chair', XX + (r() < 0.5 ? -0.42 : 0.42), zz + 0.1]);
    }
  }
  things.push(['walker', -4.6, 7.4, false, true]);
  things.push(['walker', 0.4, 13, true], ['walker', 0.85, 13.3, false], ['walker', 3.1, 19, true], ['walker', -1.2, 27, false]);
  things.sort((p, q) => q[2] - p[2]);
  for (const [kind, X, z, hat, apron] of things) {
    const s = fx / z;
    if (kind === 'table') {
      const [x, yTop] = pr(X, 0.74, z);
      const rx = 0.32 * s;
      const ry = rx * 0.3;
      knock(P, D, Y, (c) => {
        c.fillRect(x - rx * 0.07, yTop, rx * 0.14, 0.7 * s);
        c.fillRect(x - rx * 0.4, yTop + 0.66 * s, rx * 0.8, 0.05 * s);
        c.beginPath();
        c.ellipse(x, yTop, rx * 1.08, ry * 1.5, 0, 0, Math.PI * 2);
        c.fill();
      });
      const top = (c) => {
        c.beginPath();
        c.ellipse(x, yTop - ry * 0.2, rx * 0.92, ry, 0, 0, Math.PI * 2);
        c.fill();
      };
      P.carve(D, top);
      P.carve(Y, top);
    } else if (kind === 'chair') {
      knock(P, D, Y, (c) => {
        c.lineWidth = Math.max(1.2, 0.04 * s);
        c.beginPath();
        for (const dx of [-0.17, 0.17]) {
          c.moveTo(...pr(X + dx, 0, z));
          c.lineTo(...pr(X + dx, 0.82, z));
        }
        c.moveTo(...pr(X - 0.2, 0.46, z));
        c.lineTo(...pr(X + 0.2, 0.46, z));
        c.stroke();
        c.beginPath();
        c.ellipse(...pr(X, 0.82, z), 0.17 * s, 0.06 * s, 0, Math.PI, Math.PI * 2);
        c.stroke();
      });
    } else {
      // a figure: seated at a table, or walking (with a long white apron for the waiter)
      const walk = kind === 'walker';
      const foot = walk ? 0 : 0.42;
      const head = walk ? 1.68 : 1.28;
      const skirt = walk && !hat && !apron;
      const fig = (c, g = 0) => {
        const hem = skirt ? 0.3 : walk ? 0.17 : 0.2;
        c.beginPath();
        const low = walk && !skirt ? 0.62 : foot;
        c.moveTo(...pr(X - hem - g, low - g, z));
        c.lineTo(...pr(X - 0.2 - g, head - 0.5, z));
        c.lineTo(...pr(X - 0.12 - g, head - 0.24 + g, z));
        c.lineTo(...pr(X + 0.12 + g, head - 0.24 + g, z));
        c.lineTo(...pr(X + 0.2 + g, head - 0.5, z));
        c.lineTo(...pr(X + hem + g, low - g, z));
        c.closePath();
        c.fill();
        c.beginPath();
        c.arc(...pr(X, head - 0.11, z), (0.1 + g) * s, 0, Math.PI * 2);
        c.fill();
        if (hat) {
          c.beginPath();
          c.ellipse(...pr(X, head - 0.02, z), (0.17 + g) * s, (0.03 + g) * s, 0, 0, Math.PI * 2);
          c.fill();
          c.fillRect(...pr(X - 0.09 - g, head + 0.1 + g, z), (0.18 + 2 * g) * s, (0.12 + g) * s);
        }
        if (walk && !skirt) {
          // legs in step
          c.lineWidth = (0.09 + 2 * g) * s;
          c.beginPath();
          c.moveTo(...pr(X - 0.05, 0.8, z));
          c.lineTo(...pr(X - 0.16, 0, z));
          c.moveTo(...pr(X + 0.05, 0.8, z));
          c.lineTo(...pr(X + 0.14, 0, z));
          c.stroke();
        }
      };
      if (walk) {
        // a paper halo against the dark street
        P.carve(D, (c) => fig(c, 0.025));
      }
      knock(P, D, Y, (c) => fig(c));
      if (apron) P.carve(D, (c) => fillPts(c, rect(X, 0.15, 1.05, z, z).map(([px, py], i) => [px + (i < 2 ? -1 : 1) * 0.13 * s, py])));
    }
  }

  // the awning: the café's dark upper storey, then the lit valance with its scalloped hem
  const FR = [-3.5, 2.62]; // the awning's outer edge
  const VB = 2.2; // the valance's lower edge
  const z0 = 1.2;
  P.ink(D, (c) => fillPts(c, wall(LEFT, 2.6, left[0][2], 1, left[0][1])));
  P.carve(D, (c) => {
    courses(c, r, LEFT, 1, left[0][1], 3.3, left[0][2] - 0.2, 0.4);
    // shuttered windows upstairs
    for (let z = 1.6; z < left[0][1] - 1; z *= 1.32) frame(c, rect(LEFT, 3.45, 4.5, z, z * 1.1), sw * 1.1);
  });
  const scallop = zs(z0, AW_END, 96).map((z) => [...pr(FR[0], VB, z), z]);
  const valance = (c, grow = 0) => {
    c.beginPath();
    zs(z0, AW_END, 30).forEach((z, i) => c[i ? 'lineTo' : 'moveTo'](...pr(FR[0], FR[1] + grow, z)));
    for (let i = scallop.length - 1; i >= 2; i -= 2) {
      const [x, y, z] = scallop[i - 1];
      c.quadraticCurveTo(x, y + ((0.2 + grow) * fy) / z, scallop[i - 2][0], scallop[i - 2][1] + (grow * fy) / z);
    }
    c.closePath();
    c.fill();
  };
  // its shadow on the wall below, then the valance itself and the end of the awning
  P.carve(Y, (c) => fillPts(c, [...zs(z0, AW_END).map((z) => pr(FR[0], VB, z)), ...zs(z0, AW_END).reverse().map((z) => pr(LEFT, 2.35, z))]));
  P.ink(D, (c) => valance(c, 0.07));
  P.ink(Y, (c) => {
    valance(c);
    fillPts(c, [pr(LEFT, 3.2, AW_END), pr(...FR, AW_END), pr(FR[0], VB, AW_END), pr(LEFT, 2.7, AW_END)]);
  });
  P.carve(Y, (c) => {
    // seams and folds, cut to the paper so the awning shines
    for (let z = z0 + 0.25; z < AW_END; z *= 1.075) gouge(c, ...pr(FR[0], FR[1] - 0.05, z), ...pr(FR[0], VB + 0.1, z), sw * 0.35);
  });
  P.carve(D, (c) => {
    for (let z = z0 + 0.25; z < AW_END; z *= 1.075) gouge(c, ...pr(FR[0], FR[1] - 0.05, z), ...pr(FR[0], VB + 0.1, z), sw * 0.35);
  });

  // the lamp hanging at the awning's edge, and its light
  {
    const LX = -3.7;
    const LZ = 6.5;
    const s = fx / LZ;
    const [lx, ly] = pr(LX, 2.05, LZ);
    const rays = [];
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2 + r() * 0.1;
      rays.push([a, 0.3 * s * (1 + r() * 0.3), (0.6 + r() * 0.7 + (i % 2) * 0.3) * s]);
    }
    const cut = (c) => {
      for (const [a, r0, r1] of rays) gouge(c, lx + Math.cos(a) * r0, ly + Math.sin(a) * r0, lx + Math.cos(a) * r1, ly + Math.sin(a) * r1, sw * 0.8);
    };
    P.carve(D, cut);
    P.carve(Y, cut);
    knock(P, D, Y, (c) => {
      c.lineWidth = Math.max(1.2, 0.03 * s);
      c.beginPath();
      c.moveTo(...pr(LX, 2.55, LZ));
      c.lineTo(...pr(LX, 2.3, LZ));
      c.stroke();
      fillPts(c, [pr(LX - 0.15, 2.28, LZ), pr(LX + 0.15, 2.28, LZ), pr(LX + 0.05, 2.36, LZ), pr(LX - 0.05, 2.36, LZ)]);
      fillPts(c, [pr(LX - 0.12, 1.83, LZ), pr(LX + 0.12, 1.83, LZ), pr(LX + 0.03, 1.77, LZ), pr(LX - 0.03, 1.77, LZ)]);
      c.lineWidth = Math.max(1, 0.025 * s);
      polygon(c, [pr(LX - 0.15, 2.27, LZ), pr(LX + 0.15, 2.27, LZ), pr(LX + 0.11, 1.84, LZ), pr(LX - 0.11, 1.84, LZ)]);
      c.stroke();
    });
    P.ink(Y, (c) => fillPts(c, [pr(LX - 0.12, 2.23, LZ), pr(LX + 0.12, 2.23, LZ), pr(LX + 0.09, 1.87, LZ), pr(LX - 0.09, 1.87, LZ)]));
    P.carve(Y, (c) => fillPts(c, [pr(LX - 0.05, 2.17, LZ), pr(LX + 0.05, 2.17, LZ), pr(LX + 0.035, 1.93, LZ), pr(LX - 0.035, 1.93, LZ)]));
  }
}

// ---- Starry Night Over the Rhône, 1888 ----------------------------------------------------

// The seven stars of the Big Dipper, from their right ascension and declination (gnomonic
// projection, east to the left, turned 16 degrees), scaled so the width is 1.  The third
// value is a size: Megrez is the faint one.
const DIPPER = [
  [0.987, 0, 1.0], // Dubhe
  [1, 0.211, 0.95], // Merak
  [0.701, 0.292, 0.9], // Phecda
  [0.612, 0.141, 0.62], // Megrez
  [0.405, 0.116, 1.0], // Alioth
  [0.239, 0.082, 0.95], // Mizar
  [0, 0.199, 0.95], // Alkaid
];

// A star as Van Gogh put it over the Rhône: a warm core in a ring of warm and paper rays.
function sparkle(P, D, Y, x, y, rad, r) {
  const n = 12;
  const ph = r() * Math.PI;
  const rays = [];
  for (let i = 0; i < n * 2; i++) rays.push([ph + (i / (n * 2)) * Math.PI * 2, 0.8 + r() * 0.5]);
  P.carve(D, (c) => {
    c.beginPath();
    c.arc(x, y, rad * 1.45, 0, Math.PI * 2);
    c.fill();
    for (const [a, k] of rays) gouge(c, x + Math.cos(a) * rad * 1.3, y + Math.sin(a) * rad * 1.3, x + Math.cos(a) * rad * (2.3 + 1.2 * k), y + Math.sin(a) * rad * (2.3 + 1.2 * k), rad * 0.38);
    c.lineWidth = Math.max(1.2, rad * 0.16);
    c.beginPath();
    c.arc(x, y, rad * 4.3, 0, Math.PI * 2);
    c.stroke();
  });
  P.ink(Y, (c) => {
    c.beginPath();
    c.arc(x, y, rad, 0, Math.PI * 2);
    c.fill();
    rays.forEach(([a, k], i) => {
      if (i % 2) gouge(c, x + Math.cos(a) * rad * 1.15, y + Math.sin(a) * rad * 1.15, x + Math.cos(a) * rad * (1.8 + 0.9 * k), y + Math.sin(a) * rad * (1.8 + 0.9 * k), rad * 0.45);
    });
  });
  P.carve(Y, (c) => {
    c.beginPath();
    c.arc(x, y, rad * 0.42, 0, Math.PI * 2);
    c.fill();
  });
}

// A rowing boat drawn up at the shore: x, y is the middle of its keel, len its length,
// dir which way the bow points, hull 'warm' (painted) or 'pale' (cut to the paper).
function boat(P, D, Y, x, y, len, dir, hull, seed) {
  const r = rng(seed);
  const h = len * 0.26;
  const T = (u, v) => [x + dir * (u - 0.5) * len, y - v * h];
  const sheer = [];
  const keel = [];
  for (let i = 0; i <= 16; i++) {
    const u = i / 16;
    sheer.push(T(u, 1.0 + 0.75 * (1 - u) ** 3 + 0.35 * u ** 4 - 0.12 * Math.sin(Math.PI * u)));
    keel.push(T(u, 1.62 * Math.max(0, 1 - u / 0.3) ** 2.2 + 0.45 * Math.max(0, (u - 0.84) / 0.16) ** 1.5));
  }
  const inner = sheer.map(([px, py], i) => [px + dir * len * 0.012, py + h * (0.18 + 0.2 * Math.sin((Math.PI * i) / 16))]);
  const outline = [...sheer, ...keel.reverse()];
  P.carve(D, (c) => {
    c.lineWidth = Math.max(2, h * 0.14);
    c.lineJoin = 'round';
    polygon(c, outline);
    c.stroke();
  });
  P.ink(D, (c) => fillPts(c, outline));
  if (hull === 'warm') {
    P.ink(Y, (c) => fillPts(c, outline));
    P.carve(Y, (c) => {
      // planking, and the shadow under the gunwale
      for (const v of [0.3, 0.55]) {
        const pts = [];
        for (let i = 2; i <= 15; i++) pts.push(T(i / 16, v + 0.35 * Math.max(0, 1 - i / 16 / 0.22)));
        taper(c, pts, h * 0.09);
      }
      const band = [];
      for (let i = 1; i <= 15; i++) band.push([sheer[i][0], sheer[i][1] + h * 0.1]);
      taper(c, band, h * 0.13);
    });
  } else {
    P.carve(D, (c) => {
      for (const v of [0.28, 0.5, 0.72]) {
        const pts = [];
        for (let i = 2; i <= 15; i++) pts.push(T(i / 16, v + 0.3 * Math.max(0, 1 - i / 16 / 0.22)));
        taper(c, pts, h * 0.16);
      }
    });
  }
  // the inside of the far side, seen over the near gunwale; thwarts across it
  P.carve(D, (c) => fillPts(c, [...sheer.slice(2, 15), ...inner.slice(2, 15).reverse()]));
  P.carve(Y, (c) => fillPts(c, [...sheer.slice(2, 15), ...inner.slice(2, 15).reverse()]));
  P.ink(D, (c) => {
    c.lineWidth = Math.max(1.2, h * 0.1);
    for (const u of [0.35, 0.62]) {
      const i = Math.round(u * 16);
      c.beginPath();
      c.moveTo(...sheer[i]);
      c.lineTo(inner[i][0], inner[i][1] + h * 0.05);
      c.stroke();
    }
    // the stem post at the bow
    c.lineWidth = Math.max(1.5, h * 0.12);
    c.beginPath();
    c.moveTo(...T(0.02, 1.4));
    c.lineTo(...T(-0.01, 1.95 + r() * 0.15));
    c.stroke();
  });
}

function rhoneStarry(P, W, H, { horizon = 0.62 } = {}) {
  const D = 'cobalt';
  const Y = 'naples';
  const r = rng(1888 * 2);
  const hz = H * horizon;
  const sw = Math.max(1.5, H * 0.0048);
  const near = Math.min(horizon - 0.07, 0.54);
  const bank = (x) => H * (0.375 - 0.014 * (x / W)) + H * 0.004 * Math.sin((x / W) * 9 + 1); // far waterline
  const shore = (x) => H * near - H * 0.025 * (x / W) + H * 0.006 * Math.sin((x / W) * 13); // near waterline

  // the sky: short strokes laid in a calm flow, the zenith darker than the horizon
  P.ink(D, (c) => c.fillRect(0, 0, W, H));
  const span = W * 0.31;
  const stars = DIPPER.map(([u, v, k]) => [W * 0.345 + u * span, H * 0.08 + v * span, k * H * 0.0105]);
  const field = (x, y) => [1, 0.35 * Math.sin((x / W) * Math.PI * 6 + (y / H) * 11) + 0.15 * Math.sin((x / W) * 29 - (y / H) * 7)];
  const clear = stars.map(([x, y, k]) => [x, y, k * 4.9]);
  const top = (x) => bank(x) - H * 0.075; // under the roofs
  const inSky = (x, y) => x > -20 && x < W + 20 && y > 0 && y < top(x) && clear.every(([sx, sy, sr]) => (x - sx) ** 2 + (y - sy) ** 2 > sr * sr);
  const seeds = [];
  const gap = H * 0.015;
  for (let y = gap / 2, row = 0; y < bank(0); y += gap, row++) {
    for (let x = (row % 2) * gap; x < W; x += gap * 2.1) seeds.push([x + r() * gap, y + r() * gap * 0.6]);
  }
  const lines = streamlines(field, inSky, seeds, { step: H * 0.008, maxSteps: 4, minLen: 3 });
  P.carve(D, (c) => {
    for (const pts of lines) {
      const t = Math.min(1, pts[0][1] / top(pts[0][0]));
      taper(c, pts, sw * (0.35 + 1.05 * t ** 1.6) * (0.75 + r() * 0.5));
    }
  });
  for (const [x, y, k] of stars) sparkle(P, D, Y, x, y, k, r);

  // the town on the far bank: roofs, a church and a few towers
  const town = [];
  for (let x = -20; x < W + 20; ) {
    const w = W * (0.014 + r() * 0.03);
    const b = bank(x) - H * 0.006;
    const t = r();
    const roof = b - H * (0.022 + r() * 0.035);
    const free = stars.every(([sx]) => Math.abs(sx - x - w * 0.4) > W * 0.03);
    if (t < 0.07 && free) {
      // a tower with a pointed cap
      const tw = W * (0.007 + r() * 0.004);
      const tt = b - H * (0.085 + r() * 0.03);
      const tx = x + w * 0.3;
      town.push([x, roof], [tx, roof], [tx, tt + H * 0.022], [tx + tw / 2, tt], [tx + tw, tt + H * 0.022], [tx + tw, roof], [x + w, roof]);
    } else if (t < 0.12 && free) {
      // a square bell tower
      const tw = W * 0.01;
      const tt = b - H * (0.07 + r() * 0.02);
      const tx = x + w * 0.4;
      town.push([x, roof], [tx, roof], [tx, tt], [tx + tw * 0.3, tt], [tx + tw * 0.3, tt - H * 0.006], [tx + tw * 0.7, tt - H * 0.006], [tx + tw * 0.7, tt], [tx + tw, tt], [tx + tw, roof], [x + w, roof]);
    } else if (t < 0.6) {
      town.push([x, roof + H * 0.008], [x + w / 2, roof - H * 0.01], [x + w, roof + H * 0.008]);
    } else {
      town.push([x, roof], [x + w * 0.15, roof], [x + w * 0.15, roof - H * 0.008], [x + w * 0.22, roof - H * 0.008], [x + w * 0.22, roof], [x + w, roof]);
    }
    x += w;
  }
  const townPts = [...town, [W + 20, bank(W) + H * 0.01], [-20, bank(0) + H * 0.01]];
  P.carve(D, (c) => {
    // the sky glows a little round the roofs
    c.lineWidth = sw * 1.6;
    polygon(c, townPts);
    c.stroke();
  });
  P.ink(D, (c) => fillPts(c, townPts));
  P.carve(D, (c) => {
    // the quay wall, and vertical cuts down the house fronts
    c.lineWidth = sw * 0.55;
    c.beginPath();
    for (let x = -10; x <= W + 10; x += 12) c.lineTo(x, bank(x) - H * 0.005);
    c.stroke();
    for (let i = 0; i < 160; i++) {
      const x = r() * W;
      const y = bank(x) - H * (0.012 + r() * 0.02);
      gouge(c, x, y, x, y + H * 0.008, sw * 0.3);
    }
  });
  P.ink(Y, (c) => {
    // lit windows
    for (let i = 0; i < 80; i++) {
      const x = r() * W;
      const y = bank(x) - H * (0.014 + r() * 0.022);
      c.fillRect(x, y, H * 0.0045, H * 0.0065);
    }
  });

  // the gas lamps along the far bank, in clusters, with their reflections down the water
  const lamps = [];
  for (let x = W * 0.02; x < W * 0.98; ) {
    const n = 1 + Math.floor(r() * 4);
    for (let i = 0; i < n && x < W * 0.98; i++, x += W * (0.012 + r() * 0.012)) lamps.push([x, bank(x) - H * (0.014 + r() * 0.006), 0.7 + r() * 0.45]);
    x += W * (0.025 + r() * 0.05);
  }
  const streaks = [];
  for (const [lx, , k] of lamps) {
    const len = (shore(lx) - bank(lx)) * (0.6 + r() * 0.35) * Math.min(1, 0.4 + k * 0.6);
    for (let y = bank(lx) + H * 0.008, i = 0; y < bank(lx) + len; y += H * (0.0045 + r() * 0.002), i++) {
      const t = (y - bank(lx)) / len;
      const w = H * 0.03 * k * (1 - t) ** 0.6 * (0.55 + r() * 0.7) + H * 0.004;
      const x = lx + Math.sin(i * 1.9) * H * 0.003 + (r() - 0.5) * H * 0.003;
      streaks.push([x, y, w, r() < 0.18 + t * 0.35]);
    }
  }
  // the river: dark, with long flat cuts that pale under the far bank
  P.carve(D, (c) => {
    for (let y = bank(0) + H * 0.012, g = H * 0.008; y < hz + H * 0.05; y += g, g *= 1.07) {
      const t = Math.min(1, (y - bank(0)) / (shore(0) - bank(0)));
      rowCuts(c, r, 0, W, y, g * (0.45 - 0.33 * t), W * (0.04 + 0.03 * t), W * (0.015 + 0.06 * t), 2);
    }
  });
  P.ink(D, (c) => {
    // darker water round each reflection, so the light reads
    for (const [x, y, w] of streaks) gouge(c, x - w * 0.85, y, x + w * 0.85, y, H * 0.008);
  });
  P.ink(Y, (c) => {
    for (const [x, y, w, gp] of streaks) if (!gp) gouge(c, x - w / 2, y, x + w / 2, y + (r() - 0.5) * 1.5, H * 0.006);
  });
  P.carve(D, (c) => {
    for (const [x, y, w, gp] of streaks) if (gp) gouge(c, x - w * 0.3, y, x + w * 0.3, y, H * 0.0045);
  });
  for (const [lx, ly, k] of lamps) {
    const rad = H * 0.0055 * k;
    P.carve(D, (c) => {
      c.beginPath();
      c.arc(lx, ly, rad * 2.0, 0, Math.PI * 2);
      c.fill();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.5;
        gouge(c, lx + Math.cos(a) * rad * 2.2, ly + Math.sin(a) * rad * 2.2, lx + Math.cos(a) * rad * 3.6, ly + Math.sin(a) * rad * 3.6, rad * 0.5);
      }
    });
    P.ink(Y, (c) => {
      c.beginPath();
      c.arc(lx, ly, rad * 1.45, 0, Math.PI * 2);
      c.fill();
    });
    P.carve(Y, (c) => {
      c.beginPath();
      c.arc(lx, ly, rad * 0.55, 0, Math.PI * 2);
      c.fill();
    });
  }

  // the near shore: a sandy bank in short diagonal cuts
  const shorePts = [];
  for (let x = -20; x <= W + 20; x += 12) shorePts.push([x, shore(x)]);
  P.ink(D, (c) => fillPts(c, [...shorePts, [W + 20, H], [-20, H]]));
  P.carve(D, (c) => {
    c.lineWidth = sw * 0.8;
    c.beginPath();
    shorePts.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](x, y));
    c.stroke();
    for (let i = 0; i < 900; i++) {
      const x = r() * W;
      const y = shore(x) + H * 0.012 + r() ** 1.5 * H * 0.12;
      const l = H * (0.012 + r() * 0.02);
      gouge(c, x, y, x + l, y - l * 0.35, sw * (0.4 + r() * 0.4));
    }
  });

  // boats moored at the near shore, bows to the water
  const boats = [[0.62, 0.105, -1, 'warm'], [0.7, 0.085, -1, 'pale'], [0.2, 0.08, 1, 'pale']];
  for (const [u, l, dir, hull] of boats) {
    const x = u * W;
    boat(P, D, Y, x, shore(x) + H * 0.012, W * l, dir, hull, Math.round(u * 100));
  }
  // their mooring ropes, slack to posts on the bank
  P.ink(D, (c) => {
    c.lineWidth = Math.max(1, H * 0.0018);
    for (const [u, l, dir] of boats) {
      const bx = u * W - (dir * W * l) / 2;
      const px = u * W + dir * W * l * 0.75;
      const py = shore(px) + H * 0.03;
      c.beginPath();
      c.moveTo(bx, shore(bx) - H * 0.01);
      c.quadraticCurveTo((bx + px) / 2, py + H * 0.005, px, py - H * 0.03);
      c.stroke();
      c.fillRect(px - H * 0.003, py - H * 0.04, H * 0.006, H * 0.05);
    }
  });
}

export const VAN_GOGH_NIGHT = {
  'bridge-in-rain': {
    title: 'Bridge in the Rain (after Hiroshige)',
    artist: 'Vincent van Gogh',
    year: 1887,
    note: 'Painted in Paris in 1887, after a woodblock print by Utagawa Hiroshige.',
    inks: [
      ['prussian', '#2B5A70'],
      ['ochre', '#D4A444'],
    ],
    draw: bridgeInRain,
  },
  'cafe-terrace': {
    title: 'Café Terrace at Night',
    artist: 'Vincent van Gogh',
    year: 1888,
    note: 'Painted in Arles in September 1888: the lit terrace of a café on the Place du Forum, under a starry sky.',
    inks: [
      ['ultramarine', '#2C3F8A'],
      ['chrome', '#EBAE3A'],
    ],
    draw: cafeTerrace,
  },
  'rhone-starry': {
    title: 'Starry Night Over the Rhône',
    artist: 'Vincent van Gogh',
    year: 1888,
    note: "Painted in Arles in September 1888: the Big Dipper over the Rhône, and the town's gas lamps reflected in the water.",
    inks: [
      ['cobalt', '#1F5080'],
      ['naples', '#E9BA48'],
    ],
    draw: rhoneStarry,
  },
};
