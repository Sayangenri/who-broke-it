// The personal agent: reads its owner's open issues, investigates, answers each one once.
//   node src/agent.js          dry run, prints what it would post
//   node src/agent.js --live   posts
//
// An issue it understands:
//   Project: market-holdem
//   What broke: Screen readers no longer understand the "How it works" steps.
import { existsSync, mkdirSync, openSync, closeSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadCase, ROOT, workingCopy } from './cases.js';
import { investigate } from './detective.js';
import { GitHub, MARK, OWNER } from './github.js';
import { Runner } from './runner.js';

export function parseIssue(issue) {
  if (issue.pull_request || issue.user?.login !== OWNER) return null;
  const project = issue.body?.match(/^\s*project:\s*([a-z0-9-]+)\s*$/im)?.[1]?.toLowerCase();
  const complaint = issue.body?.match(/^\s*what broke:\s*([\s\S]{10,600})/im)?.[1]?.trim();
  return project && complaint ? { number: issue.number, project, complaint } : null;
}

// Text from commits and from Claude: no pings, no markup. Code spans show < and > as they are.
const plain = (s) => String(s).replace(/\s+/g, ' ').trim().split(/(`[^`]+`)/).map((part, i) => (i % 2 ? part : part.replace(/[<>]/g, (c) => ({ '<': '&lt;', '>': '&gt;' })[c]))).join('').replaceAll('@', '@\u200b').replaceAll('|', '\\|');
const fence = (s, lang) => { const f = '`'.repeat(Math.max(3, ...[...s.matchAll(/`+/g)].map((m) => m[0].length + 1))); return `${f}${lang}\n${s.trimEnd()}\n${f}`; };
const ICON = { works: '🟢 works', broken: '🔴 broken', skip: '⚪ can\'t tell' };

export function report({ events, web }) {
  const get = (t) => events.findLast((e) => e.type === t);
  const { suspects } = get('open'); const closed = get('closed'); const check = get('check');
  const lastTry = events.findLastIndex((e) => e.type === 'check');
  const tested = events.slice(lastTry).filter((e) => e.type === 'verdict').sort((a, b) => a.index - b.index);
  const link = (s) => (web ? `[\`${s.short}\`](${web}/commit/${s.short})` : `\`${s.short}\``);
  const out = [MARK];
  if (closed.status === 'solved') {
    const c = suspects[closed.culprit]; const why = get('reason'); const proof = get('proof');
    out.push(`### It was ${link(c)}: ${plain(c.subject)}`);
    if (why) { out.push(plain(why.why)); if (why.lines.length) out.push(fence(why.lines.map((l) => `+ ${l}`).join('\n'), 'diff')); }
    out.push(`**Proof:** ${plain(proof.note)}`);
    if (proof.patch) out.push(`${plain(proof.summary)} I only tried this on my own copy. Please review it before using it.`, `<details><summary>The repair I tested</summary>\n\n${fence(proof.patch, 'diff')}\n</details>`);
  } else if (closed.status === 'range') {
    out.push('### It was one of these', suspects.slice(closed.from, closed.to + 1).map((s) => `- ${link(s)} ${plain(s.subject)}`).join('\n'), "The versions in between don't start, so I can't narrow it down further.");
  } else out.push('### I couldn\'t solve this one', closed.status === 'never_worked' ? 'I found no older version where my check passes, so I can\'t say a change broke it.' : 'I couldn\'t reproduce the bug on today\'s version.');
  if (check) out.push(`**What I checked:** ${plain(check.summary)}`);
  if (tested.length) out.push(`<details><summary>${tested.length} of ${suspects.length} versions tested</summary>\n\n| Version | Change | Result |\n|---|---|---|\n${tested.map((t) => `| ${link(suspects[t.index])} | ${plain(suspects[t.index].subject)} | ${ICON[t.verdict]} |`).join('\n')}\n</details>`);
  return out.join('\n\n').slice(0, 60000);
}

export async function rounds({ gh, live, solve = solveIssue, log = console.log }) {
  let failures = 0;
  for (const issue of await gh.issues()) {
    const job = parseIssue(issue);
    if (!job) { log(`#${issue.number}: not a case for me`); continue; }
    if ((await gh.comments(job.number)).some((c) => c.user?.login === OWNER && c.body?.startsWith(MARK))) { log(`#${job.number}: already answered`); continue; }
    try {
      const body = await solve(job, log);
      if (live) { await gh.comment(job.number, body); log(`#${job.number}: posted`); } else log(`#${job.number}: would post\n\n${body}\n`);
    } catch (e) { failures++; log(`#${job.number}: ${e.message}`); }
  }
  return failures;
}

async function solveIssue(job, log) {
  const c = await loadCase(job.project);
  const dir = await workingCopy(c, path.join(ROOT, 'work'));
  const events = [];
  await investigate({
    dir, complaint: job.complaint, paths: c.paths,
    runner: new Runner({ app: c.app, viewport: c.viewport, shotsDir: path.join(ROOT, 'data', 'runs', `issue-${job.number}`), settleMs: c.settleMs, patienceMs: c.patienceMs, look: c.look }),
    emit(e) { events.push(e); if (e.type === 'verdict') log(`#${job.number}: ${e.verdict} ${events.find((x) => x.type === 'open').suspects[e.index].short}`); },
  });
  return report({ events, web: c.repo?.replace(/\.git$/, '') });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const live = process.argv.includes('--live');
  const lock = path.join(ROOT, 'data', 'agent.lock');
  mkdirSync(path.dirname(lock), { recursive: true });
  if (existsSync(lock) && Date.now() - statSync(lock).mtimeMs > 30 * 60000) rmSync(lock);
  let fd;
  try { fd = openSync(lock, 'wx'); } catch { console.log('another round is still running'); process.exit(0); }
  try { process.exitCode = (await rounds({ gh: new GitHub({ live }), live })) ? 1 : 0; } finally { closeSync(fd); rmSync(lock); }
}
