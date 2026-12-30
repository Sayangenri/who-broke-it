// Daily limits for the public page. Visitors are counted by a salted hash that changes
// every day, so no address is ever stored.
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export class Limits {
  constructor({ file, perDay = 60, perVisitor = 5, now = () => new Date() }) {
    Object.assign(this, { file, perDay, perVisitor, now });
    try { this.state = JSON.parse(readFileSync(file, 'utf8')); } catch { this.state = {}; }
  }

  #today() {
    const day = this.now().toISOString().slice(0, 10);
    if (this.state.day !== day) this.state = { day, salt: randomBytes(16).toString('hex'), total: 0, visitors: {} };
    return this.state;
  }

  #key(who) { return createHash('sha256').update(this.#today().salt + who).digest('hex').slice(0, 16); }

  left(who) {
    const s = this.#today();
    return Math.max(0, Math.min(this.perDay - s.total, this.perVisitor - (s.visitors[this.#key(who)] ?? 0)));
  }

  /** Count one run. False if today's allowance is gone. */
  take(who) {
    if (!this.left(who)) return false;
    const s = this.#today(); const k = this.#key(who);
    s.total++; s.visitors[k] = (s.visitors[k] ?? 0) + 1;
    mkdirSync(path.dirname(this.file), { recursive: true });
    writeFileSync(this.file, JSON.stringify(s));
    return true;
  }
}
