// One investigation, start to finish. Everything it learns is emitted as an event, so the
// live page, the recorded replays and the GitHub reply all tell exactly the same story.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { bisect } from './bisect.js';
import { validateCheck } from './check.js';
import { checkout, diffOf, filesOf, git, history, undoOnTop } from './git.js';
import * as claude from './claude.js';

export async function investigate({ dir, complaint, paths, check, runner, ai = claude, emit = () => {}, story }) {
  const suspects = await history(dir, { paths });
  if (suspects.length < 2) throw new Error('needs at least two versions');
  const newest = suspects.at(-1);
  const head = (await git(dir, 'rev-parse', 'HEAD')).trim();
  emit({ type: 'open', complaint, suspects: suspects.map(({ index, short, subject, date }) => ({ index, short, subject, date })) });

  await runner.open();
  let n = 0;
  const shots = new Map();
  const testing = (label) => async (i, why) => {
    const s = suspects[i];
    emit({ type: 'testing', index: i, why });
    await checkout(dir, s.sha);
    const r = await runner.test(dir, check, `${label}-${String(++n).padStart(2, '0')}-${s.short}`);
    shots.set(i, r);
    emit({ type: 'verdict', index: i, ...r });
    return r.verdict;
  };

  try {
    let found;
    if (check) {
      validateCheck(check);
      emit({ type: 'check', summary: check.summary, steps: check.steps });
      found = await bisect(suspects.length, testing('v'), (good, bad) => emit({ type: 'narrow', good, bad }));
    } else {
      // Claude writes the check. It only counts if it fails on today's version and passes on some older one.
      let feedback;
      for (let attempt = 1; attempt <= 3; attempt++) {
        await checkout(dir, newest.sha);
        const snapshot = await runner.describe(dir);
        if (!snapshot) throw new Error("today's version doesn't start");
        try { check = validateCheck(await ai.writeCheck({ complaint, snapshot, feedback })); } catch (e) { feedback = e.message; emit({ type: 'retry', feedback }); continue; }
        emit({ type: 'check', summary: check.summary, steps: check.steps });
        found = await bisect(suspects.length, testing(`a${attempt}`), (good, bad) => emit({ type: 'narrow', good, bad }));
        if (found.status === 'found' || found.status === 'range') break;
        feedback = found.status === 'not_reproduced'
          ? `it did not fail on today's version, where the bug is present (${shots.get(suspects.length - 1)?.note})`
          : `it failed on every version, even the oldest, so it may test the wrong thing. Notes: ${[...shots.values()].map((s) => s.note).slice(0, 4).join(' | ')}`;
        emit({ type: 'retry', feedback });
        shots.clear();
      }
      if (!found) return finish({ status: 'no_check' });
    }

    if (found.status === 'range') return finish({ status: 'range', from: found.from, to: found.to });
    if (found.status !== 'found') return finish({ status: found.status });

    const culprit = suspects[found.culprit];
    const before = shots.get(found.good); const after = shots.get(found.bad);
    emit({ type: 'culprit', index: found.culprit, before: before.shot, after: after.shot });

    const diff = await diffOf(dir, culprit.sha);
    const reason = story?.reason ?? await ai.explain({ complaint, subject: culprit.subject, diff, before: before.note, after: after.note }).catch(() => null);
    if (reason) emit({ type: 'reason', ...reason });

    const proof = await prove(culprit, diff);
    emit({ type: 'proof', ...proof });
    return finish({ status: 'solved', culprit: found.culprit, proof: proof.how, tested: n });

    async function prove() {
      if (await undoOnTop(dir, head, culprit.sha)) {
        const r = await runner.test(dir, check, 'proof-undo');
        if (r.verdict === 'works') return { how: 'undo', note: "I took this one change out of today's version, and the bug went away.", ...pick(r) };
      }
      const files = {};
      for (const f of await filesOf(dir, culprit.sha)) {
        await checkout(dir, head);
        const text = await readFile(path.join(dir, f), 'utf8').catch(() => null);
        if (text && text.length < 40000) files[f] = text;
      }
      let feedback;
      for (let attempt = 1; attempt <= 3; attempt++) {
        const fix = await ai.repair({ complaint, diff, files, feedback }).catch((e) => { feedback = e.message; return null; });
        if (!fix) continue;
        await checkout(dir, head);
        const wrong = fix.edits.find((e) => !(e.file in files) || files[e.file].split(e.find).length !== 2);
        if (wrong) { feedback = `"find" must occur exactly once in ${wrong.file}, and the file must be one of those given`; continue; }
        const next = { ...files };
        for (const e of fix.edits) next[e.file] = next[e.file].split(e.find).join(e.replace);
        for (const e of fix.edits) await writeFile(path.join(dir, e.file), next[e.file]);
        const r = await runner.test(dir, check, `proof-repair-${attempt}`);
        const patch = await git(dir, 'diff', '--unified=1');
        if (r.verdict === 'works') return { how: 'repair', note: "Later work depends on this change, so I couldn't take it out whole. I repaired the guilty lines in today's version instead, and the bug went away.", summary: fix.summary, patch, ...pick(r) };
        feedback = `the bug is still there after your edit: ${r.note}`;
      }
      return { how: 'neighbours', note: 'The version just before this change works and this one does not. I could not prove more than that.', shot: null };
    }
  } finally {
    await runner.close();
    await checkout(dir, head).catch(() => {});
  }

  function finish(result) { emit({ type: 'closed', ...result }); return { ...result, suspects, check }; }
  function pick({ verdict, shot, ms }) { return { verdict, shot, ms }; }
}
