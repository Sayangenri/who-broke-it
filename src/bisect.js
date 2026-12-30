// The search itself. It knows nothing about browsers or git: give it a number of
// versions and a function that says how one of them behaves.
//
//   works   the bug is not there
//   broken  the bug is there
//   skip    this version can't tell us (it doesn't start, or the feature doesn't exist yet)

/**
 * @param {number} n               number of versions, oldest = 0, newest = n - 1
 * @param {(i:number, why:string)=>Promise<'works'|'broken'|'skip'>} test
 * @returns {{status:'found'|'range'|'not_reproduced'|'never_worked', culprit?:number, from?:number, to?:number, seen:Map}}
 */
export async function bisect(n, test, onNarrow = () => {}) {
  const seen = new Map();
  const ask = async (i, why) => {
    if (!seen.has(i)) seen.set(i, await test(i, why));
    return seen.get(i);
  };

  if (n < 1 || (await ask(n - 1, 'newest')) !== 'broken') return { status: 'not_reproduced', seen };
  let bad = n - 1;
  let good = -1;

  // Walk back in growing steps until a version works. One that can't answer may just be a
  // version that doesn't start, so keep walking past it.
  let floor = -1;
  for (let step = Math.max(1, Math.floor(n / 8)), i = bad; i > 0 && good < 0; step *= 2) {
    i = Math.max(0, n - 1 - step);
    const v = await ask(i, 'looking back');
    if (v === 'broken') bad = i;
    if (v === 'works') good = i;
    if (v === 'skip') floor = Math.max(floor, i);
  }
  // Nothing older answered: the feature is probably younger than that. Look in the gap
  // between "too early to tell" and "already broken".
  while (good < 0 && floor >= 0 && bad - floor > 1) {
    const mid = (floor + bad) >> 1;
    const v = await ask(mid, 'closing the gap');
    if (v === 'broken') bad = mid;
    if (v === 'works') good = mid;
    if (v === 'skip') floor = mid;
  }
  // Last chance before giving up: the closest older versions not tried yet.
  for (let i = bad - 1, tries = 0; good < 0 && floor >= 0 && i >= 0 && tries < 6; i--) {
    if (seen.has(i)) continue;
    tries++;
    const v = await ask(i, 'one more look');
    if (v === 'broken') bad = i;
    if (v === 'works') good = i;
  }
  if (good < 0) return { status: 'never_worked', bad, seen };
  onNarrow(good, bad);

  // Halve what is left. A version that can't answer is passed over for its nearest neighbour.
  while (bad - good > 1) {
    const mid = (good + bad) >> 1;
    let verdict = 'skip';
    let at = mid;
    for (let d = 0; verdict === 'skip' && d < bad - good; d++) {
      for (const c of d ? [mid - d, mid + d] : [mid]) {
        if (c <= good || c >= bad) continue;
        at = c;
        verdict = await ask(c, d ? 'neighbour' : 'halfway');
        if (verdict !== 'skip') break;
      }
    }
    if (verdict === 'skip') return { status: 'range', from: good + 1, to: bad, good, bad, seen };
    if (verdict === 'works') good = at; else bad = at;
    onNarrow(good, bad);
  }
  return { status: 'found', culprit: bad, good, bad, seen };
}
