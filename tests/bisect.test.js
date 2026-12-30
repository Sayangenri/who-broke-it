import assert from 'node:assert/strict';
import test from 'node:test';
import { bisect } from '../src/bisect.js';

const world = (n, culprit, { exists = 0, dead = [] } = {}) => async (i) => (i < exists || dead.includes(i) ? 'skip' : i < culprit ? 'works' : 'broken');

test('finds every possible culprit in histories of every size', async () => {
  for (let n = 2; n <= 70; n++) for (let c = 1; c < n; c++) {
    const r = await bisect(n, world(n, c));
    assert.equal(r.status, 'found'); assert.equal(r.culprit, c);
    assert.ok(r.seen.size <= 2 * Math.ceil(Math.log2(n)) + 4, `${r.seen.size} runs for n=${n}`);
  }
});

test('finds the culprit when the feature did not exist early on', async () => {
  for (let exists = 1; exists < 50; exists++) for (let c = exists + 1; c < 57; c++) {
    const r = await bisect(57, world(57, c, { exists }));
    assert.equal(r.culprit, c, `exists ${exists}, culprit ${c}: ${r.status}`);
  }
});

test('passes over versions that do not start', async () => {
  for (let c = 1; c < 30; c++) for (const d of [c - 2, c + 1].filter((x) => x > 0 && x < 29)) {
    const r = await bisect(30, world(30, c, { dead: [d] }));
    assert.equal(r.culprit, c, `culprit ${c}, dead ${d}: ${r.status}`);
  }
});

test('says "one of these" when the versions in between never start', async () => {
  const r = await bisect(10, world(10, 6, { dead: [5, 6] }));
  assert.deepEqual([r.status, r.from, r.to], ['range', 5, 7]);
});

test('admits when there is nothing to find', async () => {
  assert.equal((await bisect(10, async () => 'works')).status, 'not_reproduced');
  assert.equal((await bisect(10, async () => 'broken')).status, 'never_worked');
  assert.equal((await bisect(10, async () => 'skip')).status, 'not_reproduced');
});

test('never runs the same version twice', async () => {
  const seen = new Set();
  await bisect(57, async (i) => { assert.ok(!seen.has(i)); seen.add(i); return world(57, 20, { exists: 9, dead: [22] })(i); });
});
