// Entry point.  For now: load one level (?level=<id>) and play it with the woodcut renderer.
// ?pilot=1 lets the guide pilot play; ?at=<seconds> fast-forwards (for screenshots).

import { compileLevel } from './level.js';
import { loadLevelFile } from './levels.js';
import { Run } from './run.js';
import { Camera } from './camera.js';
import { Input } from './input.js';
import { Loop } from './loop.js';
import { SceneRenderer } from './render/scene.js';
import { pilot } from './pilot.js';

async function boot() {
  const canvas = document.getElementById('view');
  const cam = new Camera();
  const params = new URLSearchParams(location.search);
  const id = params.get('level') || 'blank';
  const level = compileLevel(await loadLevelFile(id));
  if (params.get('bg')) level.backdrop = params.get('bg'); // dev: try a painting behind any level
  const scene = new SceneRenderer(canvas);
  scene.setLevel(level);
  let run = new Run(level);
  // ?pilot=1: feed the pilot's recorded inputs back frame by frame
  const tape = params.get('pilot') ? pilot(level).inputs : null;
  const player = () => {
    let k = 0;
    return (r) => {
      while (k < tape.length && tape[k][0] === r.frame) r.input(tape[k++].slice(1));
    };
  };
  let auto = tape ? player() : null;
  let snap = true;
  const pen = { x: 0, y: 0, down: false, dry: false };

  const resize = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    scene.resize(window.innerWidth, window.innerHeight, dpr);
    cam.resize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener('resize', resize);
  resize();
  new Input(canvas, cam, {
    penDown: (x, y) => { run.input(['d', x, y]); Object.assign(pen, { x, y, down: true }); },
    penMove: (x, y) => { run.input(['m', x, y]); Object.assign(pen, { x, y }); },
    penUp: () => { run.input(['u']); pen.down = false; },
    action: (name) => {
      if (name === 'dash') run.input(['dash']);
      if (name === 'restart') {
        run = new Run(level);
        auto = tape ? player() : null;
        scene.resetRun();
        snap = true;
      }
      if (name === 'pause') loop.paused = !loop.paused;
    },
  });

  const step = () => {
    if (auto) auto(run);
    run.step();
    for (const ev of run.events) {
      scene.onEvent(ev, run.world);
      if (ev.type === 'respawn') snap = true;
    }
    run.events.length = 0;
  };
  const at = Number(params.get('at') || 0);
  for (let f = 0; f < at * 60; f++) step();

  const loop = new Loop({
    step,
    // The camera is render-only, so it follows the interpolated ball at display rate.
    draw: (alpha, dt) => {
      const w = run.world;
      const x = w.prevBall.x + (w.ball.x - w.prevBall.x) * alpha;
      const y = w.prevBall.y + (w.ball.y - w.prevBall.y) * alpha;
      cam.follow(x, y, w.ball.vx, level.bounds, dt, snap);
      snap = false;
      pen.dry = w.ink < 0.05;
      const guides = level.guides.map((g, i) => i).filter((i) => level.guides[i].show === 'always');
      scene.draw(run, alpha, cam, { dt, pen, guides });
    },
  });
  if (params.get('still')) loop.paused = true;
  loop.start();
  window.__game = { run: () => run, cam, scene, loop, step };
  document.documentElement.dataset.ready = '1';
}

boot().catch((e) => {
  document.body.insertAdjacentHTML('beforeend', `<pre id="boot-error">${String(e && e.stack || e)}</pre>`);
  throw e;
});
