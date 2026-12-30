// The cases this agent may open: three samples that ship with the repo, and the owner's
// own projects. Nothing else can be investigated, because investigating means running code.
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { git } from './git.js';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SAMPLES = ['cocoa', 'rsvp', 'list'];

export async function loadCase(id) {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error('unknown case');
  const file = path.join(ROOT, 'cases', id, 'case.json');
  if (!existsSync(file)) throw new Error('unknown case');
  return { id, dir: path.dirname(file), ...JSON.parse(await readFile(file, 'utf8')) };
}

/** A private copy to work in. The original is never written to. */
export async function workingCopy(c, workDir) {
  const into = path.join(workDir, c.id);
  if (c.bundle) {
    await rm(into, { recursive: true, force: true });
    await mkdir(workDir, { recursive: true });
    await git(ROOT, 'clone', '-q', '-b', 'main', path.join(c.dir, c.bundle), into);
  } else if (!existsSync(path.join(into, '.git'))) {
    await mkdir(workDir, { recursive: true });
    await git(ROOT, 'clone', '-q', c.repo, into);
  } else {
    await git(into, 'fetch', '-q', 'origin');
    await git(into, 'reset', '-q', '--hard', 'origin/HEAD');
  }
  if (c.at) await git(into, 'checkout', '-qf', c.at);
  return into;
}
