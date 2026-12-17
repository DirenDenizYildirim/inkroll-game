// Backdrops: the painting behind each level.  renderPlate() prints one at a given size
// onto paper and washes it back so the key-black playfield stays in front.

import { Press, makeCanvas, gouge, rng } from '../print.js';
import { VAN_GOGH } from './vangogh.js';
import { VAN_GOGH_DAY } from './vangogh-day.js';
import { VAN_GOGH_NIGHT } from './vangogh-night.js';
import { HOKUSAI_A } from './hokusai-a.js';
import { HOKUSAI_B } from './hokusai-b.js';
import { CEZANNE_A } from './cezanne-a.js';
import { CEZANNE_B } from './cezanne-b.js';
import { BRUEGEL_A } from './bruegel-a.js';
import { BRUEGEL_B } from './bruegel-b.js';
import { TURNER_A } from './turner-a.js';
import { TURNER_B } from './turner-b.js';
import { VERMEER_B } from './vermeer-b.js';
import { VERMEER_A } from './vermeer-a.js';
import { PRINTS_B } from './prints-b.js';
import { PRINTS_A } from './prints-a.js';

export const BACKDROPS = { ...VAN_GOGH, ...VAN_GOGH_DAY, ...VAN_GOGH_NIGHT, ...HOKUSAI_A, ...HOKUSAI_B, ...CEZANNE_A, ...CEZANNE_B, ...BRUEGEL_A, ...BRUEGEL_B, ...TURNER_A, ...TURNER_B, ...VERMEER_B, ...VERMEER_A, ...PRINTS_B, ...PRINTS_A };

// Paper wash over the painting: how far it is pushed back behind the playfield.
export const WASH = 0.42;

export function backdropInfo(key) {
  return BACKDROPS[key] || null;
}

// A plain carved sky for levels without a painting (and the editor).
function plainSky(P, W, H, { horizon = 0.6 } = {}) {
  const r = rng(2);
  P.ink('slate', (c) => {
    for (let y = 8; y < H * horizon; y += 9 + (y / H) * 16) {
      const w = Math.max(0.6, H * 0.004 * (1 - y / (H * horizon)));
      let x = -20 + r() * 40;
      while (x < W) {
        const len = 60 + r() * 180;
        gouge(c, x, y + (r() - 0.5) * 2, x + len, y + (r() - 0.5) * 2, w);
        x += len + 10 + r() * 50;
      }
    }
    for (let k = 1; k <= 4; k++) {
      c.lineWidth = Math.max(1, H * 0.0035 - k * 0.3);
      c.beginPath();
      c.arc(W * 0.22, H * 0.22, H * (0.03 + k * 0.03), 0, Math.PI * 2);
      c.stroke();
    }
  });
}

export function renderPlate(key, W, H, scale = 1, { horizon = 0.6, wash = WASH } = {}) {
  const bd = backdropInfo(key);
  const inks = bd ? bd.inks : [['slate', '#7E8E9B']];
  const P = new Press(W, H, { scale, seed: 5, inks });
  if (bd) bd.draw(P, W, H, { horizon });
  else plainSky(P, W, H, { horizon });
  const out = makeCanvas(Math.round(W * scale), Math.round(H * scale));
  const ctx = out.getContext('2d');
  ctx.scale(scale, scale);
  P.print(ctx);
  if (wash > 0) {
    ctx.fillStyle = `rgba(238,227,204,${wash})`;
    ctx.fillRect(0, 0, W, H);
  }
  return out;
}
