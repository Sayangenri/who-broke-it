// Small, shell-free wrappers around git.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const SHA = /^[0-9a-f]{7,40}$/;

export async function git(cwd, ...args) {
  const { stdout } = await run('git', args, { cwd, maxBuffer: 32 << 20, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  return stdout;
}

export function assertSha(sha) {
  if (!SHA.test(sha)) throw new Error(`not a commit id: ${sha}`);
  return sha;
}

/** Oldest first, main line only. `paths` limits the suspects to changes that touched the app. */
export async function history(dir, { ref = 'HEAD', paths = [], since } = {}) {
  const range = since ? `${since}..${ref}` : ref;
  const out = await git(dir, 'log', '--reverse', '--first-parent', '--format=%H%x1f%s%x1f%aI%x1e', range, '--', ...paths);
  return out.split('\x1e').map((r) => r.trim()).filter(Boolean).map((r, index) => {
    const [sha, subject, date] = r.split('\x1f');
    return { index, sha, short: sha.slice(0, 7), subject, date };
  });
}

export async function checkout(dir, sha) {
  await git(dir, 'checkout', '-qf', assertSha(sha));
  await git(dir, 'clean', '-qfdx', '-e', 'node_modules');
}

/** Put the newest version in place with one change undone. Returns false if later work conflicts. */
export async function undoOnTop(dir, headSha, culpritSha) {
  await checkout(dir, headSha);
  try {
    await git(dir, '-c', 'user.name=detective', '-c', 'user.email=detective@localhost', 'revert', '--no-commit', assertSha(culpritSha));
    return true;
  } catch {
    await git(dir, 'revert', '--abort').catch(() => {});
    await checkout(dir, headSha);
    return false;
  }
}

export const diffOf = (dir, sha, max = 16000) =>
  git(dir, 'show', '--format=%s', '--unified=2', assertSha(sha)).then((d) => (d.length > max ? `${d.slice(0, max)}\n[diff cut here]` : d));

export const filesOf = async (dir, sha) =>
  (await git(dir, 'show', '--format=', '--name-only', assertSha(sha))).split('\n').filter(Boolean);
