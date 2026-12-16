// Presentation board for one art direction: a header, the shared mock-up scene, and the
// hero sheet.  The chrome is deliberately neutral so it does not favour any direction.
//   art/board.html?d=garden|lantern|woodcut

import { camera, SCENE } from './scene.js';

const W = 1280;
const HEAD = 96;
const SCENE_H = 720;
const SHEET_H = 360;

async function main() {
  const key = new URLSearchParams(location.search).get('d') || 'garden';
  const mod = await import(`./${key}.js`);
  const dpr = window.devicePixelRatio || 1;
  const canvas = document.getElementById('board');
  const H = HEAD + SCENE_H + SHEET_H;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  // header
  ctx.fillStyle = '#fafafa';
  ctx.fillRect(0, 0, W, HEAD);
  ctx.fillStyle = '#222';
  ctx.font = '600 26px system-ui, sans-serif';
  ctx.fillText(`${mod.meta.letter}  ${mod.meta.title}`, 24, 36);
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = '#555';
  wrap(ctx, mod.meta.pitch, 24, 60, 640, 20);
  let sx = W - 24;
  for (const [name, hex] of [...mod.meta.palette].reverse()) {
    ctx.font = '11px system-ui, sans-serif';
    const tw = Math.max(54, ctx.measureText(name).width + 8);
    sx -= tw;
    ctx.fillStyle = hex;
    ctx.fillRect(sx, 14, tw - 8, 30);
    ctx.strokeStyle = 'rgba(0,0,0,0.15)';
    ctx.strokeRect(sx + 0.5, 14.5, tw - 9, 29);
    ctx.fillStyle = '#444';
    ctx.fillText(name, sx, 60);
  }
  ctx.fillStyle = '#888';
  ctx.font = '11px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('mock-up: one frozen moment of play, 14 m of level', W - 24, 84);
  ctx.textAlign = 'left';

  // scene
  const scene = document.createElement('canvas');
  scene.width = W * dpr;
  scene.height = SCENE_H * dpr;
  const sctx = scene.getContext('2d');
  sctx.scale(dpr, dpr);
  await mod.renderScene(sctx, camera(W, SCENE_H), SCENE, dpr);
  ctx.drawImage(scene, 0, HEAD, W, SCENE_H);

  // hero sheet
  const sheet = document.createElement('canvas');
  sheet.width = W * dpr;
  sheet.height = SHEET_H * dpr;
  const hctx = sheet.getContext('2d');
  hctx.scale(dpr, dpr);
  await mod.renderSheet(hctx, W, SHEET_H, dpr);
  ctx.drawImage(sheet, 0, HEAD + SCENE_H, W, SHEET_H);

  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.fillRect(0, HEAD + SCENE_H, W, 1);
  document.documentElement.dataset.ready = '1';
}

function wrap(ctx, text, x, y, maxW, lh) {
  let line = '';
  for (const word of text.split(' ')) {
    const t = line ? `${line} ${word}` : word;
    if (ctx.measureText(t).width > maxW && line) {
      ctx.fillText(line, x, y);
      line = word;
      y += lh;
    } else line = t;
  }
  ctx.fillText(line, x, y);
}

main().catch((e) => {
  document.body.insertAdjacentHTML('beforeend', `<pre style="color:#a00">${e.stack || e}</pre>`);
  throw e;
});
