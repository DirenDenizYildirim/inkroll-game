// DOM for the menus and the HUD.  Screens are built on demand into #ui; the canvas keeps
// running underneath (the title screen plays a level in the background).

import { renderPlate } from '../render/backdrops/index.js';
import { KEY, PAPER, makeCanvas, polygon } from '../render/print.js';

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return el;
}

export const fmtTime = (t) => (t === null || t === undefined ? '—' : t < 60 ? `${t.toFixed(2)} s` : `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`);

// A seal: the three marks a level can earn, carved like a stamp.
export function seal(kind, on, title) {
  const glyph = { done: '✓', seeds: '❦', par: '⧗' }[kind];
  return h('span', { class: `seal seal-${kind}${on ? ' on' : ''}`, title }, glyph);
}

// ---- painting thumbnails ------------------------------------------------------------------

const thumbs = new Map();

// The painting with the level's ground printed over it, as on the gallery wall.
export function thumbnail(entry, level, w = 320, h = 180) {
  const key = `${entry.id}:${w}x${h}`;
  if (thumbs.has(key)) return thumbs.get(key);
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  const plate = renderPlate(level.backdrop, w, h, dpr, { horizon: 0.64, wash: 0.25 });
  const c = makeCanvas(Math.round(w * dpr), Math.round(h * dpr));
  const g = c.getContext('2d');
  g.drawImage(plate, 0, 0, c.width, c.height);
  const b = level.bounds;
  const s = (w / (b.x1 - b.x0 + 1)) * dpr;
  const ground = level.checkpoints[0].y;
  g.setTransform(s, 0, 0, -s, (-b.x0 + 0.5) * s, h * dpr * 0.68 + ground * s);
  g.fillStyle = KEY;
  for (const body of level.bodies) {
    polygon(g, body.pts);
    g.fill();
  }
  // the goal, a paper dot so the eye finds the end
  const [x0, y0, x1, y1] = level.goal;
  g.fillStyle = PAPER;
  g.beginPath();
  g.arc((x0 + x1) / 2, y0 + 0.6, 0.45, 0, Math.PI * 2);
  g.fill();
  thumbs.set(key, c);
  return c;
}

export function canvasEl(c, cls) {
  c.className = cls || '';
  return c;
}

// ---- key names --------------------------------------------------------------------------

export function keyName(code) {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return { Space: 'Space', Escape: 'Esc', ShiftLeft: 'Shift', ShiftRight: 'R Shift', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Enter: 'Enter', ControlLeft: 'Ctrl' }[code] || code;
}
