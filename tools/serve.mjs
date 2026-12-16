// Dev server: serves the repo and lets the editor save.  Listens on localhost only.
//
//   node tools/serve.mjs [port]        (npm run serve; default 8000)
//
// GET  any file under the repo (directory listings for levels/ as JSON: GET /levels/)
// PUT  /levels/<id>.json       a level; validated before it is written
// PUT  /levels/index.json      the campaign index
// PUT  /solutions/<id>.json    a recorded solution; replayed before it is written

import { createServer } from 'node:http';
import { readFile, writeFile, readdir, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateLevel, compileLevel } from '../src/level.js';
import { replay } from '../src/run.js';
import { compactSolution, formatLevel } from './format.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const port = Number(process.argv[2] || process.env.PORT || 8000);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.md': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};
const ID = /^[a-z0-9][a-z0-9-]*$/;

const send = (res, code, body, type = 'text/plain; charset=utf-8') => {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
};

async function readBody(req) {
  const chunks = [];
  let n = 0;
  for await (const c of req) {
    n += c.length;
    if (n > 4e6) throw new Error('body too large');
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function put(path, req, res) {
  const m = path.match(/^\/(levels|solutions)\/([^/]+)\.json$/);
  if (!m || !(ID.test(m[2]))) return send(res, 403, 'only levels/<id>.json and solutions/<id>.json can be written');
  let data;
  try {
    data = JSON.parse(await readBody(req));
  } catch (e) {
    return send(res, 400, `bad JSON: ${e.message}`);
  }
  const [, dir, id] = m;
  if (dir === 'levels' && id === 'index') {
    if (!Array.isArray(data.worlds)) return send(res, 400, 'index needs "worlds"');
  } else if (dir === 'levels') {
    const problems = validateLevel(data);
    if (data.id !== id) problems.push(`id "${data.id}" does not match the file name`);
    if (problems.length) return send(res, 400, problems.join('\n'));
  } else {
    let level;
    try {
      level = JSON.parse(await readFile(join(root, 'levels', `${id}.json`), 'utf8'));
    } catch {
      return send(res, 400, `save the level ${id} first`);
    }
    const run = replay(compileLevel(level), data.inputs || []);
    if (!run.finished || run.frame !== data.frames) return send(res, 400, `the recording does not replay to a finish (frame ${run.frame}, recorded ${data.frames})`);
  }
  await writeFile(join(root, dir, `${id}.json`), dir === 'solutions' ? compactSolution(data) : formatLevel(data));
  send(res, 200, 'saved');
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const path = decodeURIComponent(url.pathname);
    if (req.method === 'PUT') return await put(path, req, res);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'method not allowed');
    const file = normalize(join(root, path));
    if (!file.startsWith(root) || file.split(sep).includes('.git')) return send(res, 403, 'forbidden');
    let st;
    try {
      st = await stat(file);
    } catch {
      return send(res, 404, 'not found');
    }
    if (st.isDirectory()) {
      if (path.replace(/\/$/, '') === '/levels') {
        const names = (await readdir(file)).filter((f) => f.endsWith('.json') && f !== 'index.json').map((f) => f.slice(0, -5));
        return send(res, 200, JSON.stringify(names.sort()), TYPES['.json']);
      }
      try {
        return send(res, 200, await readFile(join(file, 'index.html')), TYPES['.html']);
      } catch {
        return send(res, 404, 'not found');
      }
    }
    send(res, 200, await readFile(file), TYPES[extname(file)] || 'application/octet-stream');
  } catch (e) {
    send(res, 500, String(e && e.stack || e));
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`inkroll-game dev server: http://localhost:${port}/  (editor: /editor.html)`);
});
