import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { GitHub, MARK, allowed, REPO } from '../src/github.js';
import { parseIssue, report, rounds } from '../src/agent.js';
import { Limits } from '../src/limits.js';
import { makeServer } from '../src/server.js';
import { loadCase } from '../src/cases.js';
import { validateCheck } from '../src/check.js';

const base = `/repos/${REPO}/issues`;
const good = { body: `${MARK}\nhello` };

test('the only write allowed is a marked comment on an issue in this repo', () => {
  assert.ok(allowed('POST', `${base}/3/comments`, good));
  for (const [m, p, b] of [
    ['POST', '/repos/Sayangenri/market-holdem/issues/3/comments', good],
    ['POST', '/repos/Sayangenri/hackathon-scout/issues/3/comments', good],
    ['POST', base, good], ['POST', `${base}/3/comments/../../../x`, good], ['POST', `${base}/3/comments?x=1`, good],
    ['POST', `${base}/3/labels`, good], ['PATCH', `${base}/3`, good], ['PUT', `${base}/3/lock`, good], ['DELETE', `${base}/comments/3`, undefined],
    ['POST', `${base}/3/comments`, { body: 'no mark' }], ['POST', `${base}/3/comments`, { ...good, extra: 1 }], ['POST', `${base}/3/comments`, undefined],
    ['POST', `${base}/3/comments`, { body: `${MARK} ghp_${'a'.repeat(36)}` }],
    ['GET', '/user', undefined], ['GET', '/repos/Sayangenri/market-holdem/issues?state=open&per_page=50', undefined],
  ]) assert.ok(!allowed(m, p, b), `${m} ${p}`);
});

test('a dry run cannot write, and a live run stops after three', async () => {
  let sent = 0; const send = async () => { sent++; return { ok: true, json: async () => ({}) }; };
  await assert.rejects(new GitHub({ base: 'x', send }).comment(1, good.body), /not a live run/);
  assert.equal(sent, 0);
  const gh = new GitHub({ live: true, base: 'x', send });
  for (let i = 0; i < 3; i++) await gh.comment(1, good.body);
  await assert.rejects(gh.comment(1, good.body), /write limit/);
  assert.equal(sent, 3);
});

const issue = (o = {}) => ({ number: 1, user: { login: 'Sayangenri' }, body: 'Project: market-holdem\nWhat broke: The steps are silent now.', ...o });

test("only the owner's own issues are read as cases", () => {
  assert.deepEqual(parseIssue(issue()), { number: 1, project: 'market-holdem', complaint: 'The steps are silent now.' });
  assert.equal(parseIssue(issue({ user: { login: 'stranger' } })), null);
  assert.equal(parseIssue(issue({ pull_request: {} })), null);
  assert.equal(parseIssue(issue({ body: null })), null);
  assert.equal(parseIssue(issue({ body: 'Project: ../../etc\nWhat broke: something is wrong here' })), null);
});

test('an issue is answered once, and one failure does not stop the rest', async () => {
  const posted = [];
  const gh = { issues: async () => [issue(), issue({ number: 2 }), issue({ number: 3 })], comments: async (n) => (n === 1 ? [{ user: { login: 'Sayangenri' }, body: `${MARK} done` }] : [{ user: { login: 'stranger' }, body: MARK }]), comment: async (n) => posted.push(n) };
  const failures = await rounds({ gh, live: true, log() {}, solve: async (j) => { if (j.number === 2) throw new Error('boom'); return good.body; } });
  assert.deepEqual([posted, failures], [[3], 1]);
});

test('text from commits cannot ping people or add markup to the reply', () => {
  const s = { short: 'abc1234', subject: 'hi @someone <img src=x> | cell' };
  const out = report({ events: [{ type: 'open', suspects: [s, s] }, { type: 'check', summary: 'x' }, { type: 'verdict', index: 0, verdict: 'works' }, { type: 'proof', how: 'undo', note: 'the `<ol>` list <b>' }, { type: 'closed', status: 'solved', culprit: 1 }] });
  assert.ok(out.startsWith(MARK)); assert.ok(!out.includes('@someone')); assert.ok(!out.includes('<img')); assert.ok(out.includes('\\| cell')); assert.ok(out.includes('`<ol>` list &lt;b&gt;'));
});

test('daily limits hold, reset the next day and store no address', () => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'wbi-')), 'l.json');
  let day = '2026-12-30'; const l = new Limits({ file, perDay: 4, perVisitor: 3, now: () => new Date(`${day}T10:00:00Z`) });
  assert.deepEqual([1, 2, 3, 4].map(() => l.take('203.0.113.7')), [true, true, true, false]);
  assert.ok(l.take('203.0.113.8')); assert.ok(!l.take('203.0.113.9'));
  assert.ok(!readFileSync(file, 'utf8').includes('203.0'));
  assert.equal(new Limits({ file, perDay: 4, perVisitor: 3, now: l.now }).left('203.0.113.9'), 0);
  day = '2026-12-31'; assert.equal(l.left('203.0.113.7'), 3);
});

test('the public server runs only the samples, within limits, and leaks no files', async (t) => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'wbi-')), 'l.json');
  const ran = [];
  const server = makeServer({ limits: new Limits({ file, perVisitor: 2 }), run: async (id, _d, emit) => { ran.push(id); emit({ type: 'closed', status: 'solved' }); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const at = `http://127.0.0.1:${server.address().port}`;
  const post = (p) => fetch(at + p, { method: 'POST' });
  assert.equal((await post('/api/solve/market-holdem')).status, 404);
  assert.equal((await post('/api/solve/nope')).status, 404);
  const r = await post('/api/solve/cocoa'); assert.equal(r.status, 202);
  const { run } = await r.json();
  const stream = await (await fetch(`${at}/api/runs/${run}`)).text();
  assert.match(stream, /"solved"/); assert.match(stream, /event: end/);
  assert.equal((await post('/api/solve/list')).status, 202); assert.equal((await post('/api/solve/list')).status, 429);
  assert.deepEqual(ran, ['cocoa', 'list']);
  for (const p of ['/..%2fpackage.json', '/%2e%2e/src/server.js', '/..%2fdata%2flimits.json', '/shots/0000000000000000/..%2f..%2fx.jpg', '/%']) assert.ok([400, 404].includes((await fetch(at + p)).status), p);
  const home = await fetch(at); assert.equal(home.status, 200); assert.match(home.headers.get('content-security-policy'), /default-src 'none'/);
});

test('cases: names cannot escape the folder, and every stored check is valid', async () => {
  await assert.rejects(loadCase('../src'), /unknown case/);
  for (const id of ['cocoa', 'rsvp', 'list', 'market-holdem']) validateCheck((await loadCase(id)).check);
});

test('a check cannot carry code or leave the app', () => {
  const steps = (s) => ({ summary: 'x', steps: [{ do: 'open', path: '/' }, s] });
  for (const bad of [{ do: 'eval', text: '1' }, { do: 'open', path: 'https://example.com' }, { do: 'open', path: '//example.com' }, { expect: 'text', target: {}, contains: 'x' }]) assert.throws(() => validateCheck(steps(bad)), JSON.stringify(bad));
});
