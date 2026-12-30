// node src/cli.js <case> [--ai] [--record]
//   --ai      ignore the stored check and let Claude write one from the complaint
//   --record  save the run as the case's replay
import { mkdir, readdir, rm, writeFile, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { loadCase, ROOT, workingCopy } from './cases.js';
import { investigate } from './detective.js';
import { Runner } from './runner.js';

const [id, ...flags] = process.argv.slice(2);
const c = await loadCase(id ?? '');
const useAi = flags.includes('--ai');
const out = path.join(ROOT, 'data', 'runs', id);
await rm(out, { recursive: true, force: true });
const dir = await workingCopy(c, path.join(ROOT, 'work'));
const t0 = Date.now();
const events = [];
const mark = { works: '\x1b[32m✓ works \x1b[0m', broken: '\x1b[31m✗ broken\x1b[0m', skip: '\x1b[90m– skip  \x1b[0m' };

const result = await investigate({
  dir, complaint: c.complaint, paths: c.paths, check: useAi ? null : c.check, story: useAi ? null : c.story,
  runner: new Runner({ app: c.app, viewport: c.viewport, shotsDir: out, settleMs: c.settleMs, patienceMs: c.patienceMs, look: c.look }),
  emit(e) {
    events.push({ at: Date.now() - t0, ...e });
    const s = events[0].suspects?.[e.index];
    if (e.type === 'open') console.log(`“${c.complaint}”\n${e.suspects.length} suspects\n`);
    if (e.type === 'check') console.log(`I'll check: ${e.summary}\n`);
    if (e.type === 'retry') console.log(`  (rewriting the check: ${e.feedback})`);
    if (e.type === 'verdict') console.log(`${mark[e.verdict]} ${s.short} ${s.subject}\n           ${e.note}`);
    if (e.type === 'culprit') console.log(`\nIt was ${s.short}: ${s.subject}`);
    if (e.type === 'reason') console.log(`${e.why}\n${e.lines.map((l) => `    + ${l}`).join('\n')}`);
    if (e.type === 'proof') console.log(`\nProof (${e.how}): ${e.note}${e.summary ? `\n${e.summary}\n${e.patch}` : ''}`);
  },
});
console.log(`\n${result.status} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

if (flags.includes('--record')) {
  const to = path.join(ROOT, 'public', 'replays', id);
  await rm(to, { recursive: true, force: true });
  await mkdir(to, { recursive: true });
  for (const f of await readdir(out)) await copyFile(path.join(out, f), path.join(to, f));
  await writeFile(path.join(to, 'run.json'), JSON.stringify({ recorded: new Date().toISOString(), events }, null, 1));
  if (useAi && result.status === 'solved') {
    const reason = events.findLast((e) => e.type === 'reason');
    await writeFile(path.join(out, 'learned.json'), JSON.stringify({ check: result.check, story: { reason: reason && { why: reason.why, lines: reason.lines } } }, null, 2));
  }
}
