// Entry point.  For now: load one level (?level=<id>, default "blank") and play it in the
// plain developer view.

import { compileLevel } from './level.js';
import { loadLevelFile } from './levels.js';
import { Run } from './run.js';
import { Camera } from './camera.js';
import { Input } from './input.js';
import { Loop } from './loop.js';
import { drawDev } from './devview.js';

async function boot() {
  const canvas = document.getElementById('view');
  const ctx = canvas.getContext('2d');
  const cam = new Camera();
  const params = new URLSearchParams(location.search);
  const id = params.get('level') || 'blank';
  const level = compileLevel(await loadLevelFile(id));
  let run = new Run(level);
  let snap = true;

  const resize = () => {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cam.resize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener('resize', resize);
  resize();
  new Input(canvas, cam, {
    penDown: (x, y) => run.input(['d', x, y]),
    penMove: (x, y) => run.input(['m', x, y]),
    penUp: () => run.input(['u']),
    action: (name) => {
      if (name === 'dash') run.input(['dash']);
      if (name === 'restart') {
        run = new Run(level);
        snap = true;
      }
      if (name === 'pause') loop.paused = !loop.paused;
    },
  });

  const loop = new Loop({
    step: () => {
      run.step();
      if (run.events.some((e) => e.type === 'respawn')) snap = true;
      run.events.length = 0;
    },
    // The camera is render-only, so it follows the interpolated ball at display rate.
    draw: (alpha, dt) => {
      const w = run.world;
      const x = w.prevBall.x + (w.ball.x - w.prevBall.x) * alpha;
      const y = w.prevBall.y + (w.ball.y - w.prevBall.y) * alpha;
      cam.follow(x, y, w.ball.vx, level.bounds, dt, snap);
      snap = false;
      drawDev(ctx, cam, w, alpha);
    },
  });
  loop.start();
  document.documentElement.dataset.ready = '1';
}

boot().catch((e) => {
  document.body.insertAdjacentHTML('beforeend', `<pre id="boot-error">${String(e && e.stack || e)}</pre>`);
  throw e;
});
