// The public page. Visitors can only re-run the three sample cases that ship with this repo:
// no visitor text, link or code is ever accepted, and nothing here talks to Claude or GitHub.
import { chmodSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { networkInterfaces } from 'node:os';
import { randomBytes } from 'node:crypto';
import { readFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadCase, ROOT, SAMPLES, workingCopy } from './cases.js';
import { investigate } from './detective.js';
import { Limits } from './limits.js';
import { Runner } from './runner.js';

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.mp4': 'video/mp4' };
const HEADERS = {
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; media-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};
const KEEP_RUNS = 12;
const MAX_WAITING = 3;

async function solve(id, runDir, emit) {
  const c = await loadCase(id);
  const dir = await workingCopy(c, path.join(ROOT, 'work', 'public'));
  await investigate({
    dir, complaint: c.complaint, paths: c.paths, check: c.check, story: c.story, emit,
    runner: new Runner({ app: c.app, viewport: c.viewport, shotsDir: runDir, settleMs: c.settleMs, patienceMs: c.patienceMs, look: c.look }),
  });
}

export function makeServer({ limits, runsDir = path.join(ROOT, 'data', 'public-runs'), run = solve }) {
  const runs = new Map();
  let chain = Promise.resolve();
  let waiting = 0;

  const json = (res, code, body) => res.writeHead(code, { ...HEADERS, 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body));
  // Fly's proxy sets this header itself; without it (local use) fall back to the socket.
  const who = (req) => String(req.headers['fly-client-ip'] ?? req.socket.remoteAddress);

  function start(id) {
    const rid = randomBytes(8).toString('hex');
    const r = { events: [], listeners: new Set(), done: false };
    runs.set(rid, r);
    const emit = (e) => { const x = e.shot === undefined ? e : { ...e, shot: e.shot && `/shots/${rid}/${e.shot}` }; r.events.push(x); for (const l of r.listeners) l(x); };
    waiting++;
    chain = chain.then(async () => {
      waiting--;
      try { await run(id, path.join(runsDir, rid), emit); } catch (e) { console.error(`run ${rid} (${id}) failed:`, e.message); emit({ type: 'failed' }); }
      r.done = true;
      for (const l of r.listeners) l(null);
      for (const old of [...runs.keys()].slice(0, -KEEP_RUNS)) { if (runs.get(old).done) { runs.delete(old); await rm(path.join(runsDir, old), { recursive: true, force: true }); } }
    });
    return rid;
  }

  async function file(res, root, rel, cache) {
    const f = path.join(root, rel);
    if (!f.startsWith(root + path.sep) || !TYPES[path.extname(f)]) return json(res, 404, { error: 'not found' });
    const body = await readFile(f).catch(() => null);
    if (!body) return json(res, 404, { error: 'not found' });
    res.writeHead(200, { ...HEADERS, 'content-type': TYPES[path.extname(f)], 'cache-control': cache }).end(body);
  }

  return createServer(async (req, res) => {
    let url;
    try { url = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return json(res, 400, { error: 'bad address' }); }
    let m;
    if (req.method === 'POST' && (m = url.match(/^\/api\/solve\/([a-z-]+)$/))) {
      req.resume();
      if (!SAMPLES.includes(m[1])) return json(res, 404, { error: 'unknown case' });
      if (waiting >= MAX_WAITING) return json(res, 429, { error: 'busy' });
      if (!limits.take(who(req))) return json(res, 429, { error: 'limit' });
      return json(res, 202, { run: start(m[1]) });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'not allowed' });
    if (url === '/api/status') return json(res, 200, { live: true, left: limits.left(who(req)) });
    if ((m = url.match(/^\/api\/runs\/([0-9a-f]{16})$/))) {
      const r = runs.get(m[1]);
      if (!r) return json(res, 404, { error: 'unknown run' });
      res.writeHead(200, { ...HEADERS, 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
      const send = (e) => (e ? res.write(`data: ${JSON.stringify(e)}\n\n`) : res.end('event: end\ndata: {}\n\n'));
      r.events.forEach(send);
      if (r.done) return send(null);
      r.listeners.add(send);
      return req.on('close', () => r.listeners.delete(send));
    }
    if ((m = url.match(/^\/shots\/([0-9a-f]{16})\/([a-z0-9-]+\.jpg)$/))) return file(res, runsDir, `${m[1]}/${m[2]}`, 'private, max-age=600');
    return file(res, path.join(ROOT, 'public'), url === '/' ? 'index.html' : url, /^\/(fonts|replays)\//.test(url) ? 'public, max-age=3600' : 'no-cache');
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const runsDir = path.join(ROOT, 'data', 'public-runs');
  for (const old of await readdir(runsDir).catch(() => [])) await rm(path.join(runsDir, old), { recursive: true, force: true });
  const limits = new Limits({ file: path.join(ROOT, 'data', 'limits.json'), perDay: Number(process.env.WBI_PER_DAY ?? 60), perVisitor: Number(process.env.WBI_PER_VISITOR ?? 5) });
  const server = makeServer({ limits });
  const socket = process.env.WBI_SOCKET;
  if (socket) {
    await assertSealed();
    await rm(socket, { force: true });
    server.listen(socket, () => { chmodSync(socket, 0o666); console.log('Who Broke It? is sealed and listening'); });
  } else {
    const port = Number(process.env.PORT ?? 8080);
    server.listen(port, '0.0.0.0', () => console.log(`Who Broke It? on http://localhost:${port}`));
  }
}

/** In public, refuse to start unless this process really has no way out. */
async function assertSealed() {
  const ways = [];
  if (process.getuid() === 0) ways.push('running as root');
  if (existsSync('/.sprite/api.sock')) ways.push('the Sprite control socket is visible');
  const outside = Object.values(networkInterfaces()).flat().filter((i) => !i.internal);
  if (outside.length) ways.push('a network interface exists');
  for (const host of ['198.18.0.1', '1.1.1.1']) {
    if (await new Promise((ok) => { const c = connect({ host, port: 80, timeout: 1500 }); c.on('connect', () => { c.destroy(); ok(true); }); c.on('error', () => ok(false)); c.on('timeout', () => { c.destroy(); ok(false); }); })) ways.push(`${host} answers`);
  }
  if (ways.length) { console.error('not sealed:', ways.join(', ')); process.exit(1); }
}
