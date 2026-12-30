// Starts one version of an app, lets the browser perform the check, takes the photo.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { chromium } from 'playwright';
import { perform } from './check.js';

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.json': 'application/json' };

function serveStatic(root) {
  const server = createServer(async (req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.join(root, rel.endsWith('/') ? `${rel}index.html` : rel);
    if (!file.startsWith(root + path.sep) || file.includes(`${path.sep}.git`)) return res.writeHead(403).end();
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
    } catch { res.writeHead(404).end('not found'); }
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${server.address().port}`, stop: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) })));
}

// Only what an app needs to start. Nothing from the agent's own environment leaks in.
const cleanEnv = () => ({ PATH: process.env.PATH, HOME: process.env.HOME, LANG: 'C.UTF-8', NODE_ENV: 'development', NEXT_TELEMETRY_DISABLED: '1', CI: '1' });

function command(argv, cwd, { quietly = false } = {}) {
  return new Promise((ok, fail) => {
    const p = spawn(argv[0], argv.slice(1), { cwd, env: cleanEnv(), stdio: 'ignore' });
    const t = setTimeout(() => p.kill('SIGKILL'), 180000);
    p.on('error', fail);
    p.on('exit', (c) => { clearTimeout(t); c === 0 || quietly ? ok() : fail(new Error(`${argv.join(' ')} exited ${c}`)); });
  });
}

async function serveCommand(dir, app) {
  const port = 4300 + Math.floor(Math.random() * 600);
  const [cmd, ...args] = app.start.map((a) => a.replace('$PORT', port));
  const p = spawn(cmd, args, { cwd: path.join(dir, app.cwd ?? '.'), env: { ...cleanEnv(), PORT: String(port) }, detached: true, stdio: 'ignore' });
  let dead = false;
  p.on('exit', () => { dead = true; });
  p.on('error', () => { dead = true; });
  const stop = async () => { try { process.kill(-p.pid, 'SIGKILL'); } catch {} };
  const url = `http://localhost:${port}`;
  for (let i = 0; i < 120 && !dead; i++) {
    const ok = await fetch(url, { signal: AbortSignal.timeout(20000) }).then(() => true, () => false);
    if (ok) return { url, stop };
    await new Promise((r) => setTimeout(r, 250));
  }
  await stop();
  return null;
}

export class Runner {
  /** app: {kind:'static'} or {kind:'command', install, start, cwd, lockfile} */
  constructor({ app, viewport, shotsDir, settleMs, patienceMs, look }) {
    Object.assign(this, { app, viewport, shotsDir, settleMs, patienceMs, look });
    this.lock = null;
  }

  async open() {
    await mkdir(this.shotsDir, { recursive: true });
    this.browser = await chromium.launch();
  }

  async close() { await this.browser?.close(); }

  async #install(dir) {
    if (!this.app.install) return;
    const hash = createHash('sha256').update(await readFile(path.join(dir, this.app.lockfile)).catch(() => '')).digest('hex');
    if (hash === this.lock) return;
    await command(this.app.install, dir);
    this.lock = hash;
  }

  /** Run `use(page, url)` against whatever version is checked out in `dir`. */
  async withApp(dir, use) {
    await this.#install(dir);
    const server = this.app.kind === 'static' ? await serveStatic(dir) : await serveCommand(dir, this.app);
    if (!server) return null;
    const context = await this.browser.newContext({ viewport: this.viewport, reducedMotion: 'reduce' });
    // The browser may talk to the app under test and nothing else.
    await context.route('**/*', (r) => (['127.0.0.1', 'localhost'].includes(new URL(r.request().url()).hostname) || !/^https?:/.test(r.request().url()) ? r.continue() : r.abort()));
    try { return await use(await context.newPage(), server.url); } finally { await context.close(); await server.stop(); }
  }

  async test(dir, check, shotName) {
    const t0 = performance.now();
    const shot = `${shotName}.jpg`;
    let result;
    try {
      result = await this.withApp(dir, async (page, url) => {
        const r = await perform(page, url, { settleMs: this.settleMs, patienceMs: this.patienceMs, ...check });
        if (this.look) await page.locator(this.look).first().evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' })).then(() => page.waitForTimeout(300), () => {});
        const ok = await page.screenshot({ path: path.join(this.shotsDir, shot), type: 'jpeg', quality: 72 }).then(() => true, () => false);
        return { ...r, shot: ok ? shot : null };
      });
    } catch (e) {
      result = { verdict: 'skip', note: `This version couldn't be prepared: ${e.message.slice(0, 120)}`, shot: null };
    }
    return { ...(result ?? { verdict: 'skip', note: "This version doesn't start.", shot: null }), ms: Math.round(performance.now() - t0) };
  }

  /** What the page looks like in words, for Claude to write a check against. */
  describe(dir, at = '/') {
    return this.withApp(dir, async (page, url) => {
      await page.goto(url + at, { waitUntil: 'load', timeout: 30000 });
      await page.waitForTimeout(this.settleMs ?? 400);
      return (await page.locator('body').ariaSnapshot()).slice(0, 9000);
    });
  }
}
