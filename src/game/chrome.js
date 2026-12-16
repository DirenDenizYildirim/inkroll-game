// The menus' printed look, made once at boot so the single-file build stays offline:
//
//  - an SVG filter, #carved, that roughens the edge of anything it is applied to, as a
//    block cut by hand prints a slightly uneven edge (index.html applies it to the
//    ::before layer that carries each button's and panel's block, never to text);
//  - a tile of wood grain for the key-black blocks: the same horizontal gouges that the
//    terrain is cut with (render/terrain.js), so a primary button is a small piece of
//    the same wood;
//  - a tapered red stroke, the player's ink, drawn under a button's label on hover.
//
// They are handed to the CSS as custom properties on :root.  No shadows: a press makes
// none, and the offset block shadow is a web idiom, not a print one (DECISIONS 29).

const KEY = '#1C1814';
const PAPER = '#EEE3CC';
const RED = '#E0442A';

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

// Key-black tile with paper-coloured gouges that wrap left to right.
function grainTile(doc, w = 256, h = 72) {
  const c = doc.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = KEY;
  g.fillRect(0, 0, w, h);
  const r = rng(29);
  g.fillStyle = PAPER;
  for (let i = 0; i < 34; i++) {
    const len = 14 + r() * 70;
    const x = r() * w;
    const y = 2 + r() * (h - 4);
    const t = 0.5 + r() * 1.6; // half thickness at the middle, px
    const bow = (r() - 0.5) * 2.4;
    g.globalAlpha = 0.25 + r() * 0.55;
    for (const dx of [0, -w]) {
      g.beginPath();
      g.moveTo(x + dx, y);
      g.quadraticCurveTo(x + dx + len / 2, y - t + bow, x + dx + len, y + bow * 0.5);
      g.quadraticCurveTo(x + dx + len / 2, y + t + bow, x + dx, y);
      g.fill();
    }
  }
  // a few chips, as the speckle on the ground
  for (let i = 0; i < 60; i++) {
    g.globalAlpha = 0.2 + r() * 0.4;
    g.fillRect(r() * w, r() * h, 1, 1);
  }
  g.globalAlpha = 1;
  return c.toDataURL('image/png');
}

// A brush stroke that swells and thins, as a line of ink does under the pen.
function strokeSvg(color) {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 24" preserveAspectRatio="none">` +
    `<path fill="${color}" d="M2 15 C30 9 70 7 120 8 C150 8.5 178 9 198 6 C182 13 150 15 118 15.5 C80 16 40 17 2 15 Z"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

export function installChrome(doc = document) {
  if (doc.getElementById('chrome-defs')) return;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = doc.createElementNS(ns, 'svg');
  svg.id = 'chrome-defs';
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.position = 'absolute';
  // Two strengths: blocks (buttons, HUD) and sheets (panels, labels), whose longer edges
  // carry a longer wave.
  svg.innerHTML =
    `<filter id="carved" x="-8%" y="-15%" width="116%" height="130%" color-interpolation-filters="sRGB">` +
    `<feTurbulence type="fractalNoise" baseFrequency="0.035 0.06" numOctaves="1" seed="7" result="n"/>` +
    `<feDisplacementMap in="SourceGraphic" in2="n" scale="3.2" xChannelSelector="R" yChannelSelector="G"/></filter>` +
    // for blocks with a texture inside (the grained key blocks): only the edge's alpha is
    // displaced and the block is cut by it, so the grain stays sharp and the edge is eaten
    `<filter id="carved-solid" x="-2%" y="-4%" width="104%" height="108%" color-interpolation-filters="sRGB">` +
    `<feTurbulence type="fractalNoise" baseFrequency="0.035 0.06" numOctaves="1" seed="5" result="n"/>` +
    `<feDisplacementMap in="SourceAlpha" in2="n" scale="4.4" xChannelSelector="R" yChannelSelector="G" result="m"/>` +
    `<feComposite in="SourceGraphic" in2="m" operator="in"/></filter>` +
    `<filter id="carved-sheet" x="-4%" y="-4%" width="108%" height="108%" color-interpolation-filters="sRGB">` +
    `<feTurbulence type="fractalNoise" baseFrequency="0.018 0.026" numOctaves="1" seed="11" result="n"/>` +
    `<feDisplacementMap in="SourceGraphic" in2="n" scale="4" xChannelSelector="R" yChannelSelector="G"/></filter>`;
  doc.body.prepend(svg);
  // The dashed focus ring shows only for keyboard users (the menus focus their first
  // button so the keyboard works at once; a ring on every screen would be noise).
  const win = doc.defaultView;
  win.addEventListener('keydown', (e) => {
    if (['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' '].includes(e.key)) doc.body.classList.add('keys');
  }, true);
  win.addEventListener('pointerdown', () => doc.body.classList.remove('keys'), true);
  const root = doc.documentElement.style;
  const grain = grainTile(doc);
  if (grain) root.setProperty('--grain-key', `url("${grain}")`);
  root.setProperty('--stroke-red', strokeSvg(RED));
  root.setProperty('--stroke-paper', strokeSvg(PAPER));
}

