// Level editor (dev mode): places terrain, thorns, burrs, seeds, checkpoints, the start,
// the goal and the designer's guides; checks the level as you go; playtests it in the real
// renderer at a key press, records the run, and saves it as the level's solution.
//
// The level is edited as plain JSON (the format in docs/LEVELS.md), so what is saved is
// exactly what was drawn.  Saving goes through tools/serve.mjs, which validates levels
// and replays solutions before it writes them.

import { P } from '../../engine/params.js';
import { compileLevel, validateLevel, killYOf } from '../level.js';
import { Run, replay } from '../run.js';
import { Camera } from '../camera.js';
import { Input } from '../input.js';
import { Loop } from '../loop.js';
import { SceneRenderer } from '../render/scene.js';
import { BACKDROPS } from '../render/backdrops/index.js';
import { pilot } from '../pilot.js';
import { formatLevel } from '../../tools/format.mjs';

const R = P.BALL_RADIUS;
const $ = (id) => document.getElementById(id);
const canvas = $('view');
const ctx = canvas.getContext('2d');
const cam = new Camera();
const scene = new SceneRenderer(canvas);

const TOOLS = [
  ['select', 'Select', 'V', 'Click to select, drag to move; drag a body to move all of it. Double-click an edge to add a vertex.'],
  ['surface', 'Ground', 'S', 'Click the top edge of a ground body, left to right. Enter or double-click to finish; Backspace undoes a point.'],
  ['block', 'Block', 'B', 'Click the corners of a closed shape (ledge, ceiling, wall). Enter to finish.'],
  ['start', 'Start', 'T', 'Click a point on the ground: the ball spawns just above it.'],
  ['goal', 'Goal', 'G', 'Drag the goal box (or click for a standard one).'],
  ['checkpoint', 'Checkpoint', 'C', 'Click a point on the ground. Passing its x makes it the respawn point.'],
  ['seed', 'Seed', 'K', 'Click where a seed hangs. Reward bold lines.'],
  ['thorns', 'Thorns', 'H', 'Drag a box, usually across the bottom of a pit (or click for a standard one). O turns a selected bed: up, right, down, left.'],
  ['burr', 'Burr', 'F', 'Click where the burr hangs, then click the x that triggers its drop.'],
  ['wind', 'Wind', 'A', 'Drag the box where the wind blows (or click for a standard one). O turns a selected wind; set force and gust in the selection box.'],
  ['switch', 'Switch', 'X', 'Drag the box the hero, a burr or ink presses (or click for a plate on the ground). Set hold (seconds it stays on) in the selection box.'],
  ['door', 'Door', 'D', 'Drag the door box (or click for a standard gate). It is worked by the selected switch, or the last one placed; edit switches and closes in the selection box.'],
  ['guide', 'Guide', 'L', 'Click the stroke a player should draw; Enter to finish. Edit at / dash / show in the selection box.'],
];
const TOOL_KEYS = Object.fromEntries(TOOLS.map(([id, , k]) => [`Key${k}`, id]));
const COL = {
  bg: '#F7F1E3', grid: 'rgba(28,24,20,0.07)', grid5: 'rgba(28,24,20,0.16)', body: 'rgba(28,24,20,0.82)', edge: '#1C1814',
  sel: '#E08A1E', hover: '#3F7FBF', thorns: '#B0306A', goal: '#2F7D4F', cp: '#2F5E9E', seed: '#8A6D1E',
  burr: '#5C3F8F', wind: '#2F7F86', switch: '#9A5A12', door: '#6B4A2B', guide: '#E0442A', kill: '#B0306A', draft: '#3F7FBF', trace: '#2F5E9E',
};

// ---- state ----------------------------------------------------------------------------

let L = null; // the level, as JSON
let savedText = ''; // last loaded or saved JSON, for the unsaved mark
let fileId = null; // id of the file it came from
let undoStack = [];
let redoStack = [];
let tool = 'select';
let sel = null; // {kind, i, part}
let hover = null;
let draft = null;
let drag = null;
let panning = null;
let spaceDown = false;
let snapOn = true;
let preview = false;
let traceOn = false;
let trace = null;
let compiled = null;
let problems = [];
let solution = null; // the saved solution for fileId, if any
let mouse = [0, 0];
let mouseScreen = [0, 0];
let mode = 'edit';
let needDraw = true;
const SNAP = 0.05;

const rnd = (v) => Math.round(v * 1000) / 1000;
const clone = (o) => JSON.parse(JSON.stringify(o));
const dirty = () => JSON.stringify(L) !== savedText;

function toast(msg, ms = 2200) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toast.h);
  toast.h = setTimeout(() => t.classList.remove('on'), ms);
}

// ---- level life cycle -----------------------------------------------------------------

function template(id = 'new-level') {
  return {
    format: 1,
    id,
    name: 'Untitled',
    par: 20,
    backdrop: 'starry-night',
    start: [1, 0.4],
    goal: [17.2, 0, 18, 1.05],
    terrain: [
      { surface: [[0, 0.4], [8, 0], [19, 0]] },
      { pts: [[-0.6, -9], [-0.6, 3.5], [0, 3.5], [0, -9]] },
      { pts: [[19, -9], [19, 3.5], [19.6, 3.5], [19.6, -9]] },
    ],
    checkpoints: [],
    pickups: [],
    hazards: [],
    fallers: [],
    guides: [],
  };
}

function setLevel(level, id, { text = null } = {}) {
  L = level;
  fileId = id;
  savedText = text ?? JSON.stringify(level);
  undoStack = [];
  redoStack = [];
  sel = null;
  draft = null;
  solution = null;
  if (id) {
    fetch(`solutions/${id}.json`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => {
        solution = s;
        checkSolution();
      })
      .catch(() => {});
    localStorage.setItem('editor:last', id);
    history.replaceState(null, '', `?level=${id}`);
  }
  afterChange({ preview: true });
  fit();
}

async function openLevel(id) {
  if (L && dirty() && !confirm('Discard unsaved changes?')) return;
  const r = await fetch(`levels/${id}.json`, { cache: 'no-store' });
  if (!r.ok) return toast(`could not open ${id}`);
  const level = await r.json();
  const text = JSON.stringify(level);
  const draftText = localStorage.getItem(`editor:draft:${id}`);
  if (draftText && draftText !== text) {
    setLevel(JSON.parse(draftText), id, { text });
    toast('Restored your unsaved changes (Undo is empty; reopen after clearing to discard)');
  } else setLevel(level, id);
}

async function listLevels() {
  let ids = [];
  try {
    const r = await fetch('levels/', { cache: 'no-store' });
    if (r.ok && (r.headers.get('content-type') || '').includes('json')) ids = await r.json();
  } catch {}
  if (!ids.length) {
    try {
      const idx = await (await fetch('levels/index.json')).json();
      ids = [...idx.worlds.flatMap((w) => w.levels), ...(idx.bonus || [])];
    } catch {}
  }
  const s = $('open-list');
  s.innerHTML = '<option value="">Open…</option>' + ids.map((id) => `<option>${id}</option>`).join('');
}

async function save() {
  const problemsNow = validateLevel(L);
  if (problemsNow.length) return toast(`Not saved:\n${problemsNow.slice(0, 4).join('\n')}`, 4000);
  let r;
  try {
    r = await fetch(`levels/${L.id}.json`, { method: 'PUT', body: JSON.stringify(L) });
  } catch {
    return toast('No dev server: run `npm run serve`, or use Download');
  }
  const msg = await r.text();
  if (!r.ok) return toast(r.status === 501 ? 'This server cannot save: run `npm run serve`' : `Not saved:\n${msg}`, 4000);
  savedText = JSON.stringify(L);
  if (fileId !== L.id) {
    fileId = L.id;
    history.replaceState(null, '', `?level=${L.id}`);
    listLevels();
  }
  localStorage.removeItem(`editor:draft:${L.id}`);
  toast(`Saved levels/${L.id}.json`);
  updatePanel();
  return true;
}

function download() {
  const blob = new Blob([formatLevel(L)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${L.id}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Every edit goes through change(): an undo snapshot, then the edit, then the refresh.
function change(fn, opts) {
  undoStack.push(JSON.stringify(L));
  if (undoStack.length > 300) undoStack.shift();
  redoStack = [];
  fn();
  afterChange(opts);
}

function undo() {
  if (!undoStack.length) return;
  redoStack.push(JSON.stringify(L));
  L = JSON.parse(undoStack.pop());
  sel = null;
  afterChange({ preview: true });
}

function redo() {
  if (!redoStack.length) return;
  undoStack.push(JSON.stringify(L));
  L = JSON.parse(redoStack.pop());
  sel = null;
  afterChange({ preview: true });
}

let slowTimer = null;
function afterChange({ preview: rebuild = false } = {}) {
  problems = validateLevel(L);
  try {
    compiled = problems.length ? null : compileLevel(L);
  } catch (e) {
    compiled = null;
    problems.push(String(e.message || e));
  }
  if (fileId) {
    if (dirty()) localStorage.setItem(`editor:draft:${fileId}`, JSON.stringify(L));
    else localStorage.removeItem(`editor:draft:${fileId}`);
  }
  trace = null;
  updatePanel();
  needDraw = true;
  // the slower checks wait until the edit settles
  clearTimeout(slowTimer);
  slowTimer = setTimeout(() => {
    if (rebuild || preview) rebuildPreview();
    checkSolution();
    if (traceOn) computeTrace();
    needDraw = true;
  }, drag ? 400 : 150);
}

function rebuildPreview() {
  if (compiled) scene.setLevel(compiled);
}

function checkSolution() {
  const el = $('solution-state');
  if (!solution) {
    el.innerHTML = fileId ? `No solution saved for <b>${fileId}</b> yet. Playtest and save one, or solve from guides.` : '';
    return;
  }
  if (!compiled) {
    el.textContent = 'Solution: fix the problems to check it.';
    return;
  }
  const run = replay(compiled, solution.inputs);
  const ok = run.finished && run.frame === solution.frames;
  const t = (run.frame / 60).toFixed(2);
  el.innerHTML = ok
    ? `<span class="ok">Solution (${solution.source}) replays: ${t} s, ${run.falls} falls, ${run.pickupCount}/${L.pickups?.length || 0} seeds${run.time > L.par ? ' — <b class="bad">over par</b>' : ''}.</span>`
    : `<span class="bad">Solution (${solution.source}) no longer replays (${run.finished ? `finishes on frame ${run.frame}, recorded ${solution.frames}` : 'does not finish'}). Record a new one.</span>`;
}

function computeTrace() {
  if (!compiled) return;
  const pts = [];
  const falls = [];
  pilot(compiled, {
    maxFrames: 60 * 90,
    onFrame: (run) => {
      const b = run.world.ball;
      if (run.frame % 2 === 0) pts.push([b.x, b.y]);
      for (const ev of run.events) if (ev.type === 'death') falls.push([b.x, b.y]);
    },
  });
  trace = { pts, falls };
  needDraw = true;
}

// ---- geometry helpers -----------------------------------------------------------------

function snapV(v) {
  return snapOn && !altDown ? Math.round(v / SNAP) * SNAP : Math.round(v * 100) / 100;
}

let altDown = false;
// Snap a point: to another vertex nearby, else to the grid.
function snapPt(p, skip = null) {
  const tol = 7 / cam.scale;
  let best = null;
  let bd = tol;
  if (!altDown) {
    for (const h of handles()) {
      if (skip && h.kind === skip.kind && h.i === skip.i && h.part === skip.part) continue;
      if (h.kind !== 'terrain') continue;
      const d = Math.hypot(h.p[0] - p[0], h.p[1] - p[1]);
      if (d < bd) {
        bd = d;
        best = h.p;
      }
    }
  }
  return best ? [rnd(best[0]), rnd(best[1])] : [rnd(snapV(p[0])), rnd(snapV(p[1]))];
}

function guideAt(g) {
  return g.at ?? (g.pts ? g.pts[0][0] - 1.5 : 0);
}

function handles() {
  const out = [];
  L.terrain.forEach((t, i) => (t.surface || t.pts || []).forEach((p, v) => out.push({ kind: 'terrain', i, part: v, p })));
  out.push({ kind: 'start', p: L.start });
  out.push({ kind: 'goal', part: 0, p: [L.goal[0], L.goal[1]] }, { kind: 'goal', part: 1, p: [L.goal[2], L.goal[3]] });
  (L.checkpoints || []).forEach((c, i) => out.push({ kind: 'checkpoints', i, p: [c.x, c.y] }));
  (L.pickups || []).forEach((c, i) => out.push({ kind: 'pickups', i, p: [c.x, c.y] }));
  (L.hazards || []).forEach((h, i) => out.push({ kind: 'hazards', i, part: 0, p: [h.box[0], h.box[1]] }, { kind: 'hazards', i, part: 1, p: [h.box[2], h.box[3]] }));
  (L.fallers || []).forEach((f, i) => out.push({ kind: 'fallers', i, part: 'spawn', p: [f.x, f.y] }, { kind: 'fallers', i, part: 'trigger', p: [f.trigger, f.y - 1] }));
  (L.winds || []).forEach((w, i) => out.push({ kind: 'winds', i, part: 0, p: [w.box[0], w.box[1]] }, { kind: 'winds', i, part: 1, p: [w.box[2], w.box[3]] }));
  for (const kind of ['switches', 'doors']) (L[kind] || []).forEach((w, i) => out.push({ kind, i, part: 0, p: [w.box[0], w.box[1]] }, { kind, i, part: 1, p: [w.box[2], w.box[3]] }));
  (L.guides || []).forEach((g, i) => {
    (g.pts || []).forEach((p, v) => out.push({ kind: 'guides', i, part: v, p }));
    out.push({ kind: 'guides', i, part: 'at', p: [guideAt(g), (g.pts ? g.pts[0][1] : 0) + 1.2] });
  });
  return out;
}

function pointInPoly(p, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function distSeg(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy || 1e-12;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  const q = [a[0] + dx * t, a[1] + dy * t];
  return [Math.hypot(p[0] - q[0], p[1] - q[1]), q, t];
}

const inBox = (p, b) => p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3];

function bottomOf() {
  try {
    return killYOf(L) - 3;
  } catch {
    return -10;
  }
}

function outline(t) {
  if (t.pts) return t.pts;
  const s = t.surface || [];
  if (s.length < 2) return s;
  const b = bottomOf();
  return [...s, [s[s.length - 1][0], b], [s[0][0], b]];
}

// What is under the pointer: a handle first, then a whole object.
function pick(p) {
  const tol = 7 / cam.scale;
  let best = null;
  let bd = tol;
  for (const h of handles()) {
    const d = Math.hypot(h.p[0] - p[0], h.p[1] - p[1]);
    if (d < bd) {
      bd = d;
      best = h;
    }
  }
  if (best) return { kind: best.kind, i: best.i, part: best.part };
  for (const [i, g] of (L.guides || []).entries()) {
    const pts = g.pts || [];
    for (let k = 1; k < pts.length; k++) if (distSeg(p, pts[k - 1], pts[k])[0] < tol) return { kind: 'guides', i, part: null };
  }
  for (const [i, f] of (L.fallers || []).entries()) if (Math.hypot(f.x - p[0], f.y - p[1]) < P.FALLER_RADIUS) return { kind: 'fallers', i, part: 'spawn' };
  if (inBox(p, L.goal)) return { kind: 'goal', part: 'body' };
  for (const [i, h] of (L.hazards || []).entries()) if (inBox(p, h.box)) return { kind: 'hazards', i, part: 'body' };
  for (const [i, w] of (L.switches || []).entries()) if (inBox(p, w.box)) return { kind: 'switches', i, part: 'body' };
  for (const [i, d] of (L.doors || []).entries()) if (inBox(p, d.box)) return { kind: 'doors', i, part: 'body' };
  for (const [i, w] of (L.winds || []).entries()) if (inBox(p, w.box)) return { kind: 'winds', i, part: 'body' };
  for (let i = L.terrain.length - 1; i >= 0; i--) {
    const o = outline(L.terrain[i]);
    if (o.length >= 3 && pointInPoly(p, o)) return { kind: 'terrain', i, part: null };
  }
  return null;
}

const same = (a, b) => a && b && a.kind === b.kind && a.i === b.i && a.part === b.part;
const sameItem = (a, b) => a && b && a.kind === b.kind && a.i === b.i;

function itemOf(s) {
  if (!s) return null;
  if (s.kind === 'start') return L.start;
  if (s.kind === 'goal') return L.goal;
  return (L[s.kind] || [])[s.i];
}

// Move the selected thing so that its grabbed point lands at p (dx, dy for whole bodies).
function moveTo(s, orig, p, d) {
  const sh = (q) => [rnd(q[0] + d[0]), rnd(q[1] + d[1])];
  if (s.kind === 'terrain') {
    const t = L.terrain[s.i];
    const key = t.surface ? 'surface' : 'pts';
    if (s.part === null) t[key] = orig[key].map(sh);
    else t[key][s.part] = p;
  } else if (s.kind === 'start') L.start = p;
  else if (s.kind === 'goal' || s.kind === 'hazards' || s.kind === 'winds' || s.kind === 'switches' || s.kind === 'doors') {
    const box = s.kind === 'goal' ? orig : orig.box;
    let nb;
    if (s.part === 'body') nb = [...sh([box[0], box[1]]), ...sh([box[2], box[3]])];
    else if (s.part === 0) nb = [p[0], p[1], box[2], box[3]];
    else nb = [box[0], box[1], p[0], p[1]];
    if (s.kind === 'goal') L.goal = nb;
    else L[s.kind][s.i].box = nb;
  } else if (s.kind === 'checkpoints') {
    const c = L.checkpoints[s.i];
    c.x = p[0];
    c.y = p[1];
    if (orig.at !== undefined) c.at = rnd(orig.at + d[0]);
  } else if (s.kind === 'pickups') {
    L.pickups[s.i].x = p[0];
    L.pickups[s.i].y = p[1];
  } else if (s.kind === 'fallers') {
    const f = L.fallers[s.i];
    if (s.part === 'trigger') f.trigger = p[0];
    else {
      f.x = p[0];
      f.y = p[1];
    }
  } else if (s.kind === 'guides') {
    const g = L.guides[s.i];
    if (s.part === 'at') g.at = p[0];
    else if (s.part === null) {
      if (g.pts) g.pts = orig.pts.map(sh);
      if (orig.at !== undefined) g.at = rnd(orig.at + d[0]);
    } else g.pts[s.part] = p;
  }
}

function handlePoint(s) {
  const h = handles().find((x) => same(x, s));
  return h ? h.p : null;
}

// Boxes are kept with x0 < x1 and y0 < y1.
function normaliseBoxes() {
  const n = (b) => [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])];
  L.goal = n(L.goal);
  for (const h of L.hazards || []) h.box = n(h.box);
  for (const w of L.winds || []) w.box = n(w.box);
  for (const w of L.switches || []) w.box = n(w.box);
  for (const d of L.doors || []) d.box = n(d.box);
}

function removeSelection() {
  if (!sel) return;
  const s = sel;
  if (s.kind === 'start' || s.kind === 'goal') return toast('The start and the goal cannot be removed');
  change(() => {
    if (s.kind === 'terrain' && s.part !== null) {
      const t = L.terrain[s.i];
      const arr = t.surface || t.pts;
      if (arr.length > (t.surface ? 2 : 3)) arr.splice(s.part, 1);
      else L.terrain.splice(s.i, 1);
    } else if (s.kind === 'guides' && typeof s.part === 'number') {
      const g = L.guides[s.i];
      if (g.pts.length > 2) g.pts.splice(s.part, 1);
      else L.guides.splice(s.i, 1);
    } else if (s.kind === 'switches') {
      // the doors it worked forget it, and later switches move down one
      L.switches.splice(s.i, 1);
      for (const d of L.doors || []) d.switches = d.switches.filter((k) => k !== s.i).map((k) => (k > s.i ? k - 1 : k));
    } else L[s.kind].splice(s.i, 1);
  }, { preview: true });
  sel = null;
  updatePanel();
}

function duplicateSelection() {
  if (!sel || sel.kind === 'start' || sel.kind === 'goal') return;
  const s = sel;
  change(() => {
    const item = clone(L[s.kind][s.i]);
    const sh = (q) => [rnd(q[0] + 1), q[1]];
    if (item.surface) item.surface = item.surface.map(sh);
    if (item.pts) item.pts = item.pts.map(sh);
    if (item.box) item.box = [item.box[0] + 1, item.box[1], item.box[2] + 1, item.box[3]];
    if (item.x !== undefined) item.x = rnd(item.x + 1);
    if (item.trigger !== undefined) item.trigger = rnd(item.trigger + 1);
    if (item.at !== undefined) item.at = rnd(item.at + 1);
    L[s.kind].push(item);
    sel = { kind: s.kind, i: L[s.kind].length - 1, part: null };
  }, { preview: true });
}

// Double-click on an edge: add a vertex there.
function insertVertex(p) {
  const tol = 7 / cam.scale;
  for (const [i, t] of L.terrain.entries()) {
    const arr = t.surface || t.pts;
    const n = arr.length;
    const edges = t.surface ? n - 1 : n;
    for (let k = 0; k < edges; k++) {
      const a = arr[k];
      const b = arr[(k + 1) % n];
      const [d, q] = distSeg(p, a, b);
      if (d < tol) {
        change(() => arr.splice(k + 1, 0, snapPt(q)), { preview: true });
        sel = { kind: 'terrain', i, part: k + 1 };
        updatePanel();
        return true;
      }
    }
  }
  for (const [i, g] of (L.guides || []).entries()) {
    const pts = g.pts || [];
    for (let k = 1; k < pts.length; k++) {
      const [d, q] = distSeg(p, pts[k - 1], pts[k]);
      if (d < tol) {
        change(() => pts.splice(k, 0, snapPt(q)));
        sel = { kind: 'guides', i, part: k };
        updatePanel();
        return true;
      }
    }
  }
  return false;
}

// ---- tools ----------------------------------------------------------------------------

function setTool(id) {
  if (draft && tool !== id) finishDraft();
  tool = id;
  draft = null;
  for (const b of $('tools').children) b.classList.toggle('on', b.dataset.tool === id);
  $('tool-hint').textContent = TOOLS.find((t) => t[0] === id)[3];
  needDraw = true;
}

function finishDraft() {
  if (!draft) return;
  const d = draft;
  draft = null;
  if (d.kind === 'surface' && d.pts.length >= 2) {
    change(() => L.terrain.push({ surface: d.pts }), { preview: true });
    sel = { kind: 'terrain', i: L.terrain.length - 1, part: null };
  } else if (d.kind === 'block' && d.pts.length >= 3) {
    change(() => L.terrain.push({ pts: d.pts }), { preview: true });
    sel = { kind: 'terrain', i: L.terrain.length - 1, part: null };
  } else if (d.kind === 'guide' && d.pts.length >= 2) {
    change(() => (L.guides = L.guides || []).push({ pts: d.pts }));
    sel = { kind: 'guides', i: L.guides.length - 1, part: null };
  }
  updatePanel();
  needDraw = true;
}

function placeClick(p) {
  const q = snapPt(p);
  if (tool === 'surface' || tool === 'block' || tool === 'guide') {
    if (!draft) draft = { kind: tool, pts: [] };
    const last = draft.pts[draft.pts.length - 1];
    if (!last || last[0] !== q[0] || last[1] !== q[1]) draft.pts.push(q);
  } else if (tool === 'start') {
    change(() => (L.start = q));
    sel = { kind: 'start' };
  } else if (tool === 'checkpoint') {
    change(() => (L.checkpoints = L.checkpoints || []).push({ x: q[0], y: q[1] }));
    sel = { kind: 'checkpoints', i: L.checkpoints.length - 1 };
  } else if (tool === 'seed') {
    change(() => (L.pickups = L.pickups || []).push({ x: q[0], y: q[1] }));
    sel = { kind: 'pickups', i: L.pickups.length - 1 };
  } else if (tool === 'burr') {
    if (!draft) draft = { kind: 'burr', spawn: q };
    else {
      const s = draft.spawn;
      draft = null;
      change(() => (L.fallers = L.fallers || []).push({ trigger: q[0], x: s[0], y: s[1] }));
      sel = { kind: 'fallers', i: L.fallers.length - 1, part: 'spawn' };
    }
  }
  updatePanel();
  needDraw = true;
}

// ---- pointer --------------------------------------------------------------------------

function worldOf(e) {
  const r = canvas.getBoundingClientRect();
  mouseScreen = [e.clientX - r.left, e.clientY - r.top];
  return cam.toWorld(...mouseScreen);
}

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
  if (mode !== 'edit') return;
  const p = worldOf(e);
  altDown = e.altKey;
  canvas.setPointerCapture(e.pointerId);
  if (e.button === 1 || e.button === 2 || (e.button === 0 && spaceDown)) {
    panning = { sx: e.clientX, sy: e.clientY, x: cam.x, y: cam.y };
    return;
  }
  if (e.button !== 0) return;
  if (tool === 'goal' || tool === 'thorns' || tool === 'wind' || tool === 'switch' || tool === 'door') {
    if (tool === 'door' && !(L.switches || []).length) return toast('Place a switch first: a door is worked by one');
    draft = { kind: 'box', for: tool, a: snapPt(p), b: snapPt(p) };
    return;
  }
  if (tool !== 'select') return placeClick(p);
  const s = pick(p);
  sel = s;
  if (s) {
    const item = itemOf(s);
    drag = { sel: s, start: p, orig: clone(item), grab: handlePoint(s), moved: false, snapshot: JSON.stringify(L) };
  }
  updatePanel();
  needDraw = true;
});

canvas.addEventListener('pointermove', (e) => {
  if (mode !== 'edit') return;
  const p = worldOf(e);
  mouse = p;
  altDown = e.altKey;
  if (panning) {
    cam.x = panning.x - (e.clientX - panning.sx) / cam.scale;
    cam.y = panning.y + (e.clientY - panning.sy) / cam.scale;
    needDraw = true;
    return;
  }
  if (draft && draft.kind === 'box') draft.b = snapPt(p);
  else if (drag) {
    const d = [p[0] - drag.start[0], p[1] - drag.start[1]];
    if (!drag.moved && Math.hypot(d[0], d[1]) * cam.scale < 3) return;
    if (!drag.moved) {
      undoStack.push(drag.snapshot);
      redoStack = [];
      drag.moved = true;
    }
    const target = drag.grab ? snapPt([drag.grab[0] + d[0], drag.grab[1] + d[1]], drag.sel) : null;
    const dd = [snapV(d[0]), snapV(d[1])];
    moveTo(drag.sel, drag.orig, target, dd);
    afterChange();
  } else {
    const h = tool === 'select' ? pick(p) : null;
    if (!same(h, hover)) hover = h;
  }
  needDraw = true;
});

canvas.addEventListener('pointerup', (e) => {
  if (mode !== 'edit') return;
  if (panning) {
    panning = null;
    saveView();
    return;
  }
  if (draft && draft.kind === 'box') {
    const { a, b } = draft;
    const tiny = Math.abs(a[0] - b[0]) < 0.1 || Math.abs(a[1] - b[1]) < 0.1;
    const std = { goal: [0.8, 1.05], thorns: [1, 0.5], wind: [4, 3], switch: [1, 0.12], door: [0.35, 2.2] }[draft.for];
    const box = tiny ? [a[0], a[1], rnd(a[0] + std[0]), rnd(a[1] + std[1])] : [a[0], a[1], b[0], b[1]];
    const kind = draft.for;
    draft = null;
    const by = sel && sel.kind === 'switches' ? sel.i : (L.switches || []).length - 1;
    change(() => {
      if (kind === 'goal') L.goal = box;
      else if (kind === 'wind') (L.winds = L.winds || []).push({ box, force: [3, 0] });
      else if (kind === 'switch') (L.switches = L.switches || []).push({ box });
      else if (kind === 'door') (L.doors = L.doors || []).push({ box, switches: [by] });
      else (L.hazards = L.hazards || []).push({ box });
      normaliseBoxes();
    }, { preview: true });
    const list = { goal: null, wind: 'winds', switch: 'switches', door: 'doors', thorns: 'hazards' }[kind];
    sel = list ? { kind: list, i: L[list].length - 1, part: 'body' } : { kind: 'goal', part: 'body' };
    updatePanel();
    return;
  }
  if (drag) {
    if (drag.moved) {
      normaliseBoxes();
      afterChange({ preview: true });
    }
    drag = null;
  }
});

canvas.addEventListener('dblclick', (e) => {
  if (mode !== 'edit') return;
  const p = worldOf(e);
  if (draft && (draft.kind === 'surface' || draft.kind === 'block' || draft.kind === 'guide')) {
    finishDraft();
    return;
  }
  if (tool === 'select') insertVertex(p);
});

canvas.addEventListener('wheel', (e) => {
  if (mode !== 'edit') return;
  e.preventDefault();
  const before = worldOf(e);
  const k = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015));
  cam.scale = Math.max(6, Math.min(400, cam.scale * k));
  const after = cam.toWorld(...mouseScreen);
  cam.x += before[0] - after[0];
  cam.y += before[1] - after[1];
  saveView();
  needDraw = true;
}, { passive: false });

// ---- keyboard -------------------------------------------------------------------------

window.addEventListener('keydown', (e) => {
  if (mode !== 'edit') return;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.code === 'KeyS') {
    e.preventDefault();
    save();
    return;
  }
  if (typing) return;
  altDown = e.altKey;
  if (mod && e.code === 'KeyZ') {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
    return;
  }
  if (mod && e.code === 'KeyY') {
    e.preventDefault();
    redo();
    return;
  }
  if (mod && e.code === 'KeyD') {
    e.preventDefault();
    duplicateSelection();
    return;
  }
  if (mod) return;
  if (e.code === 'Space') {
    spaceDown = true;
    e.preventDefault();
    return;
  }
  if (e.code === 'Enter') return finishDraft();
  if (e.code === 'Escape') {
    if (draft) draft = null;
    else sel = null;
    updatePanel();
    needDraw = true;
    return;
  }
  if (e.code === 'Backspace' && draft && draft.pts) {
    draft.pts.pop();
    needDraw = true;
    return;
  }
  if (e.code === 'Delete' || e.code === 'Backspace') return removeSelection();
  if (e.code === 'KeyP') return startPlay({ fromMouse: e.shiftKey });
  if (e.code === 'KeyO' && sel && sel.kind === 'hazards') {
    const order = ['up', 'right', 'down', 'left'];
    return change(() => {
      const h = L.hazards[sel.i];
      const next = order[(order.indexOf(h.face || 'up') + 1) % 4];
      if (next === 'up') delete h.face;
      else h.face = next;
    }, { preview: true });
  }
  if (e.code === 'KeyO' && sel && sel.kind === 'winds') {
    // a quarter turn clockwise: right, down, left, up
    return change(() => {
      const w = L.winds[sel.i];
      w.force = [w.force[1], -w.force[0]].map((v) => rnd(v) + 0);
    }, { preview: true });
  }
  if (e.code === 'KeyN') return toggle('snap');
  if (e.code === 'KeyW') return toggle('preview');
  if (e.code === 'KeyY') return toggle('trace');
  if (e.code === 'Home') return fit();
  if (TOOL_KEYS[e.code]) setTool(TOOL_KEYS[e.code]);
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') spaceDown = false;
  altDown = e.altKey;
});

function toggle(what) {
  if (what === 'snap') snapOn = !snapOn;
  if (what === 'preview') {
    preview = !preview;
    if (preview) rebuildPreview();
  }
  if (what === 'trace') {
    traceOn = !traceOn;
    if (traceOn) computeTrace();
  }
  $('snap').classList.toggle('on', snapOn);
  $('preview').classList.toggle('on', preview);
  $('trace').classList.toggle('on', traceOn);
  needDraw = true;
}

// ---- view -----------------------------------------------------------------------------

function resize() {
  const r = canvas.parentElement.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const keep = cam.scale;
  scene.resize(r.width, r.height, dpr);
  cam.resize(r.width, r.height);
  if (mode === 'edit') cam.scale = keep;
  needDraw = true;
}

function fit() {
  const xs = [];
  const ys = [];
  for (const h of handles()) {
    xs.push(h.p[0]);
    ys.push(h.p[1]);
  }
  if (!xs.length) return;
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys.filter((y) => y > -8));
  const y1 = Math.max(...ys);
  cam.x = (x0 + x1) / 2;
  cam.y = (y0 + y1) / 2;
  cam.scale = Math.max(6, Math.min(120, Math.min((cam.w - 60) / (x1 - x0 + 2), (cam.h - 60) / (y1 - y0 + 3))));
  saveView();
  needDraw = true;
}

function saveView() {
  if (fileId) localStorage.setItem(`editor:view:${fileId}`, JSON.stringify({ x: cam.x, y: cam.y, scale: cam.scale }));
}

// ---- drawing --------------------------------------------------------------------------

function draw() {
  const { w, h, dpr } = scene;
  const s = cam.scale;
  if (preview && compiled) {
    scene.draw(null, 0, cam, { dt: 0 });
  } else {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = COL.bg;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.setTransform(s * dpr, 0, 0, -s * dpr, (w / 2 - cam.x * s) * dpr, (h / 2 + cam.y * s) * dpr);
  const px = 1 / s;
  const [vx0, vy1] = cam.toWorld(0, 0);
  const [vx1, vy0] = cam.toWorld(w, h);

  // grid
  if (!preview) {
    const step = s > 40 ? 1 : s > 12 ? 5 : 10;
    ctx.lineWidth = px;
    for (let x = Math.floor(vx0 / step) * step; x <= vx1; x += step) {
      ctx.strokeStyle = x % 5 === 0 ? COL.grid5 : COL.grid;
      line([x, vy0], [x, vy1]);
    }
    for (let y = Math.floor(vy0 / step) * step; y <= vy1; y += step) {
      ctx.strokeStyle = y % 5 === 0 ? COL.grid5 : COL.grid;
      line([vx0, y], [vx1, y]);
    }
  }

  // kill height
  try {
    const ky = killYOf(L);
    ctx.strokeStyle = COL.kill;
    ctx.lineWidth = px;
    ctx.setLineDash([8 * px, 6 * px]);
    line([vx0, ky], [vx1, ky]);
    ctx.setLineDash([]);
    label([vx0, ky], 'fall line', COL.kill, 4, -4);
  } catch {}

  // terrain
  L.terrain.forEach((t, i) => {
    const o = outline(t);
    if (o.length < 2) return;
    const isSel = sel && sel.kind === 'terrain' && sel.i === i;
    const isHover = hover && hover.kind === 'terrain' && hover.i === i;
    if (o.length >= 3) {
      poly(o);
      if (!preview) {
        ctx.fillStyle = COL.body;
        ctx.fill();
      }
    }
    ctx.strokeStyle = isSel ? COL.sel : isHover ? COL.hover : preview ? 'rgba(224,138,30,0.6)' : COL.edge;
    ctx.lineWidth = (isSel ? 2.5 : 1.2) * px;
    if (o.length >= 3) {
      poly(o);
      ctx.stroke();
    }
    // the rolling surface in a lighter line
    if (t.surface && !preview) {
      ctx.strokeStyle = isSel ? COL.sel : '#9C8B6E';
      ctx.lineWidth = 2 * px;
      polyline(t.surface);
    }
  });

  // thorns
  (L.hazards || []).forEach((hz, i) => {
    const [x0, y0, x1, y1] = hz.box;
    const on = sel && sel.kind === 'hazards' && sel.i === i;
    ctx.fillStyle = 'rgba(176,48,106,0.25)';
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, x1 - x0, y1 - y0);
    ctx.clip();
    ctx.strokeStyle = COL.thorns;
    ctx.lineWidth = 1.5 * px;
    for (let x = x0 - (y1 - y0); x < x1; x += 0.15) line([x, y0], [x + (y1 - y0), y1]);
    ctx.restore();
    ctx.strokeStyle = on ? COL.sel : COL.thorns;
    ctx.lineWidth = (on ? 2.5 : 1.5) * px;
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    // the side the points face, as a heavier edge
    const f = hz.face || 'up';
    ctx.lineWidth = 4 * px;
    if (f === 'up') line([x0, y1], [x1, y1]);
    else if (f === 'down') line([x0, y0], [x1, y0]);
    else if (f === 'left') line([x0, y0], [x0, y1]);
    else line([x1, y0], [x1, y1]);
  });

  // winds: the box, arrows along the force, and the gust timing
  (L.winds || []).forEach((w, i) => {
    const [x0, y0, x1, y1] = w.box;
    const on = sel && sel.kind === 'winds' && sel.i === i;
    ctx.fillStyle = 'rgba(47,127,134,0.10)';
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.strokeStyle = on ? COL.sel : COL.wind;
    ctx.lineWidth = (on ? 2.5 : 1.5) * px;
    if (w.gust) ctx.setLineDash([6 * px, 4 * px]);
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    ctx.setLineDash([]);
    const f = Math.hypot(w.force[0], w.force[1]) || 1;
    const ux = w.force[0] / f;
    const uy = w.force[1] / f;
    const len = Math.min(0.9, 0.25 + f * 0.06);
    ctx.lineWidth = 1.5 * px;
    for (let x = x0 + 0.6; x < x1 - 0.3; x += 1.2) {
      for (let y = y0 + 0.6; y < y1 - 0.3; y += 1.2) {
        const tip = [x + ux * len, y + uy * len];
        line([x - ux * len, y - uy * len], tip);
        line(tip, [tip[0] - ux * 0.18 - uy * 0.12, tip[1] - uy * 0.18 + ux * 0.12]);
        line(tip, [tip[0] - ux * 0.18 + uy * 0.12, tip[1] - uy * 0.18 - ux * 0.12]);
      }
    }
    const g = w.gust;
    label([x0, y1], `wind ${f.toFixed(1)}${g ? ` · gust ${g.on}/${g.period} s${g.phase ? ` +${g.phase}` : ''}` : ''}`, COL.wind, 2, -4);
  });

  // switches and doors, with a dashed line from each door to the switches that work it
  (L.doors || []).forEach((d, i) => {
    const [x0, y0, x1, y1] = d.box;
    const on = sel && sel.kind === 'doors' && sel.i === i;
    ctx.fillStyle = d.closes ? 'rgba(107,74,43,0.12)' : 'rgba(107,74,43,0.45)';
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.strokeStyle = on ? COL.sel : COL.door;
    ctx.lineWidth = (on ? 2.5 : 1.5) * px;
    if (d.closes) ctx.setLineDash([5 * px, 3 * px]);
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    ctx.setLineDash([3 * px, 4 * px]);
    ctx.lineWidth = 1 * px;
    for (const k of d.switches || []) {
      const w = (L.switches || [])[k];
      if (w) line([(x0 + x1) / 2, (y0 + y1) / 2], [(w.box[0] + w.box[2]) / 2, (w.box[1] + w.box[3]) / 2]);
    }
    ctx.setLineDash([]);
    label([x0, y1], `door ${i} ← ${(d.switches || []).join(', ')}${d.closes ? ' · closes' : ''}`, COL.door, 2, -4);
  });
  (L.switches || []).forEach((w, i) => {
    const [x0, y0, x1, y1] = w.box;
    const on = sel && sel.kind === 'switches' && sel.i === i;
    ctx.fillStyle = 'rgba(154,90,18,0.25)';
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.strokeStyle = on ? COL.sel : COL.switch;
    ctx.lineWidth = (on ? 2.5 : 1.5) * px;
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    label([x0, y1], `switch ${i}${w.hold ? ` · hold ${w.hold} s` : ''}`, COL.switch, 2, -4);
  });

  // goal
  {
    const [x0, y0, x1, y1] = L.goal;
    const on = sel && sel.kind === 'goal';
    ctx.fillStyle = 'rgba(47,125,79,0.18)';
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.strokeStyle = on ? COL.sel : COL.goal;
    ctx.lineWidth = (on ? 2.5 : 1.5) * px;
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    label([x0, y1], 'goal', COL.goal, 0, -4);
  }

  // checkpoints and their activation lines
  (L.checkpoints || []).forEach((c, i) => {
    const on = sel && sel.kind === 'checkpoints' && sel.i === i;
    ctx.strokeStyle = on ? COL.sel : COL.cp;
    ctx.lineWidth = 2 * px;
    line([c.x, c.y], [c.x, c.y + 1.3]);
    ctx.fillStyle = on ? COL.sel : COL.cp;
    poly([[c.x, c.y + 1.3], [c.x + 0.45, c.y + 1.12], [c.x, c.y + 0.94]]);
    ctx.fill();
    if (c.at !== undefined && c.at !== c.x) {
      ctx.setLineDash([4 * px, 4 * px]);
      ctx.lineWidth = px;
      line([c.at, c.y - 1], [c.at, c.y + 2]);
      ctx.setLineDash([]);
    }
    label([c.x, c.y + 1.3], `cp ${i + 1}`, COL.cp, 4, -2);
  });

  // start
  {
    const [x, y] = L.start;
    const on = sel && sel.kind === 'start';
    ctx.strokeStyle = on ? COL.sel : COL.goal;
    ctx.lineWidth = 2 * px;
    circle(x, y + R, R);
    ctx.stroke();
    label([x, y + 2 * R], 'start', COL.goal, -12, -4);
  }

  // seeds, with their pick-up reach
  (L.pickups || []).forEach((g, i) => {
    const on = sel && sel.kind === 'pickups' && sel.i === i;
    ctx.fillStyle = on ? COL.sel : COL.seed;
    circle(g.x, g.y, 0.12);
    ctx.fill();
    ctx.strokeStyle = on ? COL.sel : 'rgba(138,109,30,0.45)';
    ctx.lineWidth = px;
    ctx.setLineDash([3 * px, 3 * px]);
    circle(g.x, g.y, R + 0.2);
    ctx.stroke();
    ctx.setLineDash([]);
  });

  // burrs: hanging point, trigger line, where they land
  (L.fallers || []).forEach((f, i) => {
    const on = sel && sel.kind === 'fallers' && sel.i === i;
    ctx.strokeStyle = on ? COL.sel : COL.burr;
    ctx.fillStyle = on ? COL.sel : COL.burr;
    ctx.lineWidth = 2 * px;
    circle(f.x, f.y, P.FALLER_RADIUS);
    ctx.stroke();
    ctx.lineWidth = px;
    ctx.setLineDash([5 * px, 4 * px]);
    line([f.trigger, f.y - 2.5], [f.trigger, f.y + 0.5]);
    const gy = compiled ? groundBelow(compiled, f.x, f.y) : null;
    if (gy !== null) line([f.x, f.y - P.FALLER_RADIUS], [f.x, gy]);
    ctx.setLineDash([]);
    diamond(f.trigger, f.y - 1, 5 * px);
    label([f.trigger, f.y + 0.5], 'drop', COL.burr, 3, -3);
  });

  // guides
  (L.guides || []).forEach((g, i) => {
    const on = sel && sel.kind === 'guides' && sel.i === i;
    const col = on ? COL.sel : COL.guide;
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    if (g.pts) {
      ctx.lineWidth = 3 * px;
      ctx.setLineDash(g.show === 'always' ? [] : [6 * px, 4 * px]);
      polyline(g.pts);
      ctx.setLineDash([]);
      for (const p of g.pts) {
        circle(p[0], p[1], 3 * px);
        ctx.fill();
      }
    }
    const at = guideAt(g);
    const y = (g.pts ? g.pts[0][1] : 0) + 1.2;
    ctx.lineWidth = px;
    ctx.setLineDash([2 * px, 3 * px]);
    line([at, y - 1.6], [at, y + 0.3]);
    ctx.setLineDash([]);
    diamond(at, y, 5 * px);
    label([at, y + 0.3], `guide ${i + 1}${g.dash ? ' +dash' : ''}${g.show && g.show !== 'falls' ? ` (${g.show})` : ''}`, col, 3, -3);
  });

  // pilot trace
  if (traceOn && trace) {
    ctx.fillStyle = COL.trace;
    for (const [x, y] of trace.pts) ctx.fillRect(x - px, y - px, 2 * px, 2 * px);
    ctx.strokeStyle = COL.kill;
    ctx.lineWidth = 2 * px;
    for (const [x, y] of trace.falls) {
      line([x - 0.2, y - 0.2], [x + 0.2, y + 0.2]);
      line([x - 0.2, y + 0.2], [x + 0.2, y - 0.2]);
    }
  }

  // handles
  const hs = handles();
  for (const hd of hs) {
    const on = sel && sameItem(hd, sel);
    const hv = same(hd, hover);
    if (hd.kind === 'terrain' && !on && !hv && !(sel && sel.kind === 'terrain' && sel.i === hd.i) && s < 30) continue;
    const r = (same(hd, sel) ? 5 : hv ? 5 : 3.5) * px;
    ctx.fillStyle = same(hd, sel) ? COL.sel : hv ? COL.hover : '#FFFBF2';
    ctx.strokeStyle = COL.edge;
    ctx.lineWidth = px;
    ctx.fillRect(hd.p[0] - r, hd.p[1] - r, 2 * r, 2 * r);
    ctx.strokeRect(hd.p[0] - r, hd.p[1] - r, 2 * r, 2 * r);
  }

  // what is being placed
  if (draft) {
    ctx.strokeStyle = COL.draft;
    ctx.fillStyle = COL.draft;
    ctx.lineWidth = 2 * px;
    if (draft.pts) {
      const pts = [...draft.pts, snapPt(mouse)];
      if (draft.kind === 'block') {
        poly(pts);
        ctx.stroke();
      } else polyline(pts);
      for (const p of draft.pts) {
        circle(p[0], p[1], 3 * px);
        ctx.fill();
      }
    } else if (draft.kind === 'box') {
      const { a, b } = draft;
      ctx.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
    } else if (draft.kind === 'burr') {
      circle(draft.spawn[0], draft.spawn[1], P.FALLER_RADIUS);
      ctx.stroke();
      ctx.setLineDash([5 * px, 4 * px]);
      const m = snapPt(mouse);
      line([m[0], draft.spawn[1] - 2.5], [m[0], draft.spawn[1] + 0.5]);
      ctx.setLineDash([]);
    }
  }

  // the in-game view at the mouse, while Q is held
  if (frameOn) {
    const vh = 8;
    const vw = (vh * 16) / 9;
    ctx.strokeStyle = 'rgba(63,127,191,0.7)';
    ctx.lineWidth = 1.5 * px;
    ctx.strokeRect(mouse[0] - vw / 2, mouse[1] - vh / 2, vw, vh);
  }

  // status line
  const sp = snapPt(mouse);
  $('status').textContent =
    `x ${sp[0].toFixed(2)}  y ${sp[1].toFixed(2)}   ${Math.round(s)} px/m   ${TOOLS.find((t) => t[0] === tool)[1]}` +
    `${snapOn ? '   snap' : ''}${dirty() ? '   ● unsaved' : ''}`;
}

let frameOn = false;
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyQ' && mode === 'edit' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) {
    frameOn = true;
    needDraw = true;
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyQ') {
    frameOn = false;
    needDraw = true;
  }
});

function line(a, b) {
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
}
function polyline(pts) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  ctx.stroke();
}
function poly(pts) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  ctx.closePath();
}
function circle(x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
}
function diamond(x, y, r) {
  poly([[x, y + r], [x + r, y], [x, y - r], [x - r, y]]);
  ctx.fill();
}
function label(p, text, colour, dx = 0, dy = 0) {
  const [sx, sy] = cam.toScreen(p[0], p[1]);
  ctx.save();
  ctx.setTransform(scene.dpr, 0, 0, scene.dpr, 0, 0);
  ctx.font = '11px ui-sans-serif, system-ui, sans-serif';
  ctx.fillStyle = colour;
  ctx.fillText(text, sx + dx, sy + dy);
  ctx.restore();
}

function groundBelow(level, x, y) {
  let best = null;
  for (const [ax, ay, bx, by] of level.segments) {
    if (Math.abs(bx - ax) < 1e-9 || x < Math.min(ax, bx) || x > Math.max(ax, bx)) continue;
    const yy = ay + ((by - ay) * (x - ax)) / (bx - ax);
    if (yy < y && (best === null || yy > best)) best = yy;
  }
  return best;
}

// ---- panel ----------------------------------------------------------------------------

const FIELDS = ['id', 'name', 'par', 'backdrop', 'inkMax', 'inkRefill', 'inkLife', 'killY'];

function updatePanel() {
  if (!L) return;
  for (const f of FIELDS) {
    const el = $(`f-${f}`);
    if (document.activeElement === el) continue;
    const v = ['inkMax', 'inkRefill', 'inkLife'].includes(f) ? L.params?.[f] : L[f];
    el.value = v ?? '';
  }
  const pl = $('problems');
  pl.innerHTML = problems.map((p) => `<li>${p.replace(/</g, '&lt;')}</li>`).join('');
  const item = itemOf(sel);
  const ta = $('sel-json');
  if (document.activeElement !== ta) {
    ta.disabled = !item;
    ta.value = item ? formatLevel(item).trim() : '';
  }
  $('sel-name').textContent = sel ? `${sel.kind}${sel.i !== undefined ? ` [${sel.i}]` : ''}${typeof sel.part === 'number' ? `, vertex ${sel.part}` : sel.part ? `, ${sel.part}` : ''}` : 'Nothing selected.';
  document.title = `${dirty() ? '● ' : ''}${L.id} — level editor`;
  needDraw = true;
}

function bindFields() {
  for (const f of FIELDS) {
    const el = $(`f-${f}`);
    el.addEventListener('change', () => {
      const raw = el.value.trim();
      change(() => {
        if (['inkMax', 'inkRefill', 'inkLife'].includes(f)) {
          L.params = L.params || {};
          if (raw === '') delete L.params[f];
          else L.params[f] = Number(raw);
          if (!Object.keys(L.params).length) delete L.params;
        } else if (f === 'par' || f === 'killY') {
          if (raw === '' && f === 'killY') delete L.killY;
          else L[f] = Number(raw);
        } else if (f === 'backdrop') {
          if (raw) L.backdrop = raw;
          else delete L.backdrop;
        } else L[f] = raw;
      }, { preview: f === 'backdrop' || f === 'killY' });
    });
  }
  $('f-backdrop').innerHTML = '<option value="">(plain sky)</option>' + Object.entries(BACKDROPS).map(([k, b]) => `<option value="${k}">${b.title}</option>`).join('');

  const tools = $('tools');
  for (const [id, name, key] of TOOLS) {
    const b = document.createElement('button');
    b.dataset.tool = id;
    b.innerHTML = `${name}<kbd>${key}</kbd>`;
    b.onclick = () => setTool(id);
    tools.append(b);
  }
  $('new').onclick = () => {
    if (dirty() && !confirm('Discard unsaved changes?')) return;
    const id = prompt('New level id (lower-case, digits, dashes):', 'new-level');
    if (!id) return;
    setLevel(template(id), null, { text: '' });
  };
  $('open-list').onchange = (e) => {
    if (e.target.value) openLevel(e.target.value);
    e.target.value = '';
  };
  $('save').onclick = save;
  $('download').onclick = download;
  $('undo').onclick = undo;
  $('redo').onclick = redo;
  $('snap').onclick = () => toggle('snap');
  $('preview').onclick = () => toggle('preview');
  $('trace').onclick = () => toggle('trace');
  $('fit').onclick = fit;
  $('sel-apply').onclick = applyJson;
  $('sel-json').addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.code === 'Enter') applyJson();
  });
  $('sel-delete').onclick = removeSelection;
  $('sel-dup').onclick = duplicateSelection;
  $('playtest').onclick = () => startPlay({});
  $('playhere').onclick = () => toast('Point at a spot on the level and press Shift+P');
  $('watch-pilot').onclick = () => startPlay({ pilot: true });
  $('solve').onclick = solveFromGuides;
  $('p-back').onclick = stopPlay;
  $('p-restart').onclick = () => newRun();
  $('p-save').onclick = saveSolution;
}

function applyJson() {
  if (!sel) return;
  let v;
  try {
    v = JSON.parse($('sel-json').value);
  } catch (e) {
    return toast(`Not JSON: ${e.message}`);
  }
  const s = sel;
  change(() => {
    if (s.kind === 'start') L.start = v;
    else if (s.kind === 'goal') L.goal = v;
    else L[s.kind][s.i] = v;
  }, { preview: true });
  $('sel-json').blur();
  updatePanel();
}

async function solveFromGuides() {
  if (!compiled) return toast('Fix the problems first');
  const run = pilot(compiled);
  if (!run.finished) return toast(`The guides do not finish the level (ball stopped at x=${run.world.ball.x.toFixed(2)})`, 4000);
  await putSolution(run, 'pilot');
}

async function putSolution(run, source) {
  if (dirty() || fileId !== L.id) {
    if (!(await save())) return;
  }
  const sol = {
    level: L.id,
    source,
    frames: run.frame,
    time: Math.round(run.time * 1000) / 1000,
    falls: run.falls,
    pickups: run.pickupCount,
    inputs: run.inputs,
  };
  const r = await fetch(`solutions/${L.id}.json`, { method: 'PUT', body: JSON.stringify(sol) }).catch(() => null);
  if (!r || !r.ok) return toast(`Solution not saved: ${r ? await r.text() : 'no dev server'}`, 4000);
  solution = sol;
  checkSolution();
  toast(`Saved solutions/${L.id}.json: ${sol.time.toFixed(2)} s, ${sol.falls} falls, ${sol.pickups} seeds${sol.time > L.par ? ' (over par!)' : ''}`, 3500);
  return true;
}

// ---- playtest -------------------------------------------------------------------------

let playLevel = null;
let run = null;
let fromStart = true;
let tape = null;
let tapeAt = 0;
let snapCam = true;
let editView = null;
let resultShown = false;
const pen = { x: 0, y: 0, down: false, dry: false };

const input = new Input(canvas, cam, {
  penDown: (x, y) => {
    if (tape) return;
    run.input(['d', x, y]);
    Object.assign(pen, { x, y, down: true });
  },
  penMove: (x, y) => {
    if (tape) return;
    run.input(['m', x, y]);
    Object.assign(pen, { x, y });
  },
  penUp: () => {
    if (tape) return;
    run.input(['u']);
    pen.down = false;
  },
  action: (name) => {
    if (name === 'dash' && !tape) run.input(['dash']);
    if (name === 'restart') newRun();
    if (name === 'pause') stopPlay();
  },
});
input.enabled = false;

function newRun() {
  run = new Run(playLevel);
  scene.resetRun();
  snapCam = true;
  tapeAt = 0;
  resultShown = false;
  pen.down = false;
  $('p-result').innerHTML = '';
  $('p-save-row').style.display = 'none';
}

function startPlay({ fromMouse = false, pilot: usePilot = false }) {
  if (!compiled) return toast('Fix the problems first');
  fromStart = !fromMouse;
  if (fromMouse) {
    const L2 = clone(L);
    L2.start = snapPt(mouse);
    L2.checkpoints = (L2.checkpoints || []).filter((c) => (c.at ?? c.x) > L2.start[0]);
    playLevel = compileLevel(L2);
  } else playLevel = compiled;
  tape = usePilot ? pilot(compiled).inputs : null;
  mode = 'play';
  document.body.classList.add('playing');
  editView = { x: cam.x, y: cam.y, scale: cam.scale };
  cam.resize(cam.w, cam.h);
  scene.setLevel(playLevel);
  newRun();
  // after this key event is done, or the same P press would reach the game's keys
  setTimeout(() => (input.enabled = mode === 'play'), 0);
  loop.start();
}

function stopPlay() {
  if (mode !== 'play') return;
  loop.stop();
  input.release();
  input.enabled = false;
  mode = 'edit';
  document.body.classList.remove('playing');
  Object.assign(cam, editView);
  if (compiled) scene.setLevel(compiled);
  needDraw = true;
}

function playStep() {
  if (tape) while (tapeAt < tape.length && tape[tapeAt][0] === run.frame) run.input(tape[tapeAt++].slice(1));
  run.step();
  for (const ev of run.events) {
    scene.onEvent(ev, run.world);
    if (ev.type === 'respawn') snapCam = true;
  }
  run.events.length = 0;
}

function playDraw(alpha, dt) {
  const w = run.world;
  const x = w.prevBall.x + (w.ball.x - w.prevBall.x) * alpha;
  const y = w.prevBall.y + (w.ball.y - w.prevBall.y) * alpha;
  cam.follow(x, y, w.ball.vx, playLevel.bounds, dt, snapCam);
  snapCam = false;
  pen.dry = w.ink < 0.05;
  const guides = playLevel.guides.map((g, i) => i).filter((i) => {
    const g = playLevel.guides[i];
    return g.show === 'always' || (g.show === 'falls' && (run.fallsAt.get(w.cp) || 0) >= 2);
  });
  scene.draw(run, alpha, cam, { dt, pen, guides });
  $('p-time').textContent = `${run.time.toFixed(2)} s`;
  $('p-info').textContent = `ink ${w.ink.toFixed(1)} / ${w.inkMax}   falls ${run.falls}   seeds ${run.pickupCount}/${playLevel.pickups.length}   par ${playLevel.par} s`;
  if (run.finished && !resultShown) {
    resultShown = true;
    const over = run.time > playLevel.par;
    $('p-result').innerHTML = `<p><b>Finished</b> in ${run.time.toFixed(2)} s (${over ? '<span class="bad">over par</span>' : '<span class="ok">within par</span>'}), ${run.falls} falls, ${run.pickupCount}/${playLevel.pickups.length} seeds.</p>`;
    $('p-save-row').style.display = fromStart ? '' : 'none';
  }
}

function saveSolution() {
  if (!run || !run.finished || !fromStart) return;
  putSolution(run, tape ? 'pilot' : 'recorded');
}

const loop = new Loop({ step: () => playStep(), draw: (a, dt) => playDraw(a, dt) });

// ---- boot -----------------------------------------------------------------------------

function frame() {
  if (mode === 'edit' && needDraw && L) {
    needDraw = false;
    draw();
  }
  requestAnimationFrame(frame);
}

async function boot() {
  bindFields();
  setTool('select');
  toggle('snap');
  snapOn = true;
  $('snap').classList.add('on');
  window.addEventListener('resize', resize);
  resize();
  await listLevels();
  const q = new URLSearchParams(location.search);
  const id = q.get('level') || localStorage.getItem('editor:last');
  if (id) await openLevel(id).catch(() => setLevel(template(), null, { text: '' }));
  if (!L) setLevel(template(), null, { text: '' });
  const v = fileId && localStorage.getItem(`editor:view:${fileId}`);
  if (v) Object.assign(cam, JSON.parse(v));
  if (q.get('preview')) toggle('preview');
  if (q.get('trace')) toggle('trace');
  requestAnimationFrame(frame);
  window.__editor = { get L() { return L; }, get problems() { return problems; }, startPlay, stopPlay, get run() { return run; }, toggle, fit };
  document.documentElement.dataset.ready = '1';
}

window.addEventListener('beforeunload', (e) => {
  if (L && dirty()) e.preventDefault();
});

boot();
