// Record a solution for a level by letting the guide pilot play it (src/pilot.js), then
// check that the recording replays to the same finish.  Writes solutions/<id>.json.
//
//   node tools/solve.mjs <id> [<id> ...]      (or --all)
//   node tools/solve.mjs --dry <id>           report only, write nothing

import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { compactSolution } from './format.mjs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileLevel } from '../src/level.js';
import { pilot } from '../src/pilot.js';
import { replay } from '../src/run.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const dry = args.includes('--dry');
let ids = args.filter((a) => !a.startsWith('--'));
if (args.includes('--all')) ids = readdirSync(join(ROOT, 'levels')).filter((f) => f.endsWith('.json') && f !== 'index.json').map((f) => f.slice(0, -5));

let bad = 0;
for (const id of ids) {
  const L = JSON.parse(readFileSync(join(ROOT, 'levels', `${id}.json`), 'utf8'));
  const level = compileLevel(L);
  const run = pilot(level);
  const w = run.world;
  const line = `${id}: ${run.finished ? 'won' : 'NOT WON'} in ${run.time.toFixed(2)} s (par ${L.par}), falls ${run.falls}, pickups ${run.pickupCount}/${level.pickups.length}, ball at x=${w.ball.x.toFixed(2)} y=${w.ball.y.toFixed(2)}`;
  console.log(line);
  if (!run.finished) {
    bad++;
    continue;
  }
  const check = replay(level, run.inputs);
  if (!check.finished || check.frame !== run.frame) {
    console.log(`  replay mismatch: ${check.frame} vs ${run.frame}`);
    bad++;
    continue;
  }
  if (!dry) {
    const out = {
      level: id,
      source: 'pilot',
      frames: run.frame,
      time: Math.round(run.time * 1000) / 1000,
      falls: run.falls,
      pickups: run.pickupCount,
      inputs: run.inputs,
    };
    const path = join(ROOT, 'solutions', `${id}.json`);
    const keep = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
    if (keep && keep.source === 'recorded' && !args.includes('--force')) {
      console.log('  kept the hand-recorded solution (use --force to replace)');
    } else {
      writeFileSync(path, compactSolution(out));
    }
  }
}
process.exit(bad ? 1 : 0);
