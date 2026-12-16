// World 1 backdrops (rain, evening and night paintings).  See vangogh.js for the conventions.
//
// Each painting has its own pair of inks, printed in order: a dark one first (always a
// mid-dark blue, never black, so the key-black playfield stays in front after the wash),
// then a warm one over it.  A shape in the dark ink that must sit in front of the warm ink
// is "knocked out": inked on the dark block and carved from the warm one.

import { gouge, taper, handCut, polygon, streamlines, rng } from '../print.js';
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
// w = {x, y, h, kind, dir, lean, stride}; kind: 'umbrella' | 'mino' | 'pair' (two, one umbrella).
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
    P.ink(D, (c) => {
      for (const px of posts) c.fillRect(px - pw / 2, top, pw, bot - top);
      c.fillRect(posts[0] - pw, tie, posts[n - 1] - posts[0] + 2 * pw, H * 0.009);
    });
    P.ink(Y, (c) => {
      for (const px of posts) gouge(c, px - pw * 0.25, top + H * 0.012, px - pw * 0.25, top + (bot - top) * 0.45, pw * 0.3);
      c.fillRect(posts[0] - pw, tie, posts[n - 1] - posts[0] + 2 * pw, H * 0.003);
    });
    P.carve(D, (c) => {
      // the water ringing the posts
      for (const px of posts) gouge(c, px - pw * 1.3, top + (bot - top) * 0.55, px + pw * 1.3, top + (bot - top) * 0.55, sw * 0.5);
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

  // hurrying walkers in both directions, knocked out of the ochre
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
        cuts.push([x + slant * y, y, l, w * (0.7 + r() * 0.6)]);
        y += l + H * (0.04 + r() * 0.2);
      }
    }
    const fn = (c) => {
      for (const [cx, cy, l, cw] of cuts) gouge(c, cx, cy, cx + slant * l, cy + l, cw);
    };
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

export const VAN_GOGH_NIGHT = {
  'bridge-in-rain': {
    title: 'Bridge in the Rain (after Hiroshige)',
    artist: 'Vincent van Gogh',
    year: 1887,
    note: 'Painted in Paris in 1887, a copy of a woodblock print by Utagawa Hiroshige.',
    inks: [
      ['prussian', '#2B5A70'],
      ['ochre', '#D4A444'],
    ],
    draw: bridgeInRain,
  },
};
