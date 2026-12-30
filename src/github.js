// GitHub through the Sprites connector. The Sprite never holds a token.
// Reads: issues and comments of one repo. Writes: one thing only, a comment on an issue there.
export const REPO = 'Sayangenri/who-broke-it';
export const OWNER = 'Sayangenri';
export const MARK = '<!-- who-broke-it:verdict -->';
const SECRETS = /gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|sk-[A-Za-z0-9-]{20,}|fm2_\S{20,}|sprite\.internal|AKIA[0-9A-Z]{16}|-----BEGIN/;

export function allowed(method, path, body) {
  const base = `/repos/${REPO}/issues`;
  if (method === 'GET') return path === `${base}?state=open&per_page=50` || (path.startsWith(`${base}/`) && /^\/\d{1,9}\/comments\?per_page=100$/.test(path.slice(base.length)));
  if (method !== 'POST' || !path.startsWith(`${base}/`) || !/^\/\d{1,9}\/comments$/.test(path.slice(base.length))) return false;
  return Boolean(body) && Object.keys(body).join() === 'body' && typeof body.body === 'string' && body.body.startsWith(MARK) && !SECRETS.test(body.body);
}

async function gateway() {
  const r = await fetch('http://sprite.internal/v1/gateway/list?provider=github', { signal: AbortSignal.timeout(10000) });
  const found = new Set((JSON.stringify(await r.json()).match(/http:\/\/sprite\.internal\/v1\/gateway\/github\/[A-Za-z0-9_-]+/g)) ?? []);
  if (found.size !== 1) throw new Error(`expected one GitHub connector, found ${found.size}`);
  return [...found][0];
}

export class GitHub {
  constructor({ live = false, base, send = fetch, maxWrites = 3 } = {}) { Object.assign(this, { live, base, send, maxWrites, writes: 0 }); }

  async request(method, path, body) {
    if (!allowed(method, path, body)) throw new Error(`refused: ${method} ${path}`);
    if (method === 'POST') {
      if (!this.live) throw new Error('refused: not a live run');
      if (this.writes++ >= this.maxWrites) throw new Error('refused: write limit for one run reached');
    }
    this.base ??= await gateway();
    const r = await this.send(this.base + path, { method, headers: { accept: 'application/vnd.github+json', 'user-agent': 'who-broke-it', ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`GitHub ${method} ${path}: ${r.status}`);
    return r.json();
  }

  issues() { return this.request('GET', `/repos/${REPO}/issues?state=open&per_page=50`); }
  comments(n) { return this.request('GET', `/repos/${REPO}/issues/${n}/comments?per_page=100`); }
  comment(n, body) { return this.request('POST', `/repos/${REPO}/issues/${n}/comments`, { body }); }
}
