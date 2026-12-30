// A check is data, never code: a short list of steps a visitor would take and what they
// should see. Claude writes it, this file validates and performs it.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const ACTIONS = { open: ['path'], click: ['target'], fill: ['target', 'text'], press: ['target', 'key'], reload: [], wait: ['ms'] };
const EXPECTS = { text: ['target', 'contains'], visible: ['target'], count: ['target', 'equals'], fitsWidth: [], a11y: ['rules'] };
const TARGETS = ['role', 'label', 'text', 'css'];

export const CHECK_SCHEMA = {
  type: 'object',
  required: ['summary', 'steps'],
  properties: {
    summary: { type: 'string', description: 'One plain sentence: what you do and what should happen.' },
    steps: {
      type: 'array', minItems: 2, maxItems: 12,
      items: {
        type: 'object',
        properties: {
          do: { enum: Object.keys(ACTIONS) }, expect: { enum: Object.keys(EXPECTS) },
          path: { type: 'string' }, text: { type: 'string' }, key: { type: 'string' }, ms: { type: 'integer' },
          contains: { type: 'string' }, equals: { type: 'integer' }, rules: { type: 'array', items: { type: 'string' } },
          target: { type: 'object', properties: { role: { type: 'string' }, name: { type: 'string' }, label: { type: 'string' }, text: { type: 'string' }, css: { type: 'string' } } },
        },
      },
    },
  },
};

export function validateCheck(check) {
  const bad = (m) => { throw new Error(`bad check: ${m}`); };
  if (!check || !Array.isArray(check.steps) || check.steps.length < 2 || check.steps.length > 12) bad('needs 2 to 12 steps');
  if (check.steps[0].do !== 'open') bad('must start by opening a page');
  if (!check.steps.some((s) => s.expect)) bad('must expect something');
  for (const s of check.steps) {
    const kind = s.do ? ACTIONS[s.do] : EXPECTS[s.expect];
    if (!kind || (s.do && s.expect)) bad(`unknown step ${JSON.stringify(s)}`);
    for (const k of kind) if (s[k] === undefined) bad(`${s.do || s.expect} needs ${k}`);
    if (kind.includes('target') && TARGETS.filter((t) => s.target[t]).length !== 1) bad('a target needs exactly one of role, label, text, css');
    if (s.do === 'open' && !/^\/(?!\/)[^\\]*$/.test(s.path)) bad('path must stay on the app');
    if (s.do === 'wait' && !(s.ms >= 0 && s.ms <= 3000)) bad('wait at most 3 seconds');
    if (s.expect === 'a11y' && !(s.rules.length && s.rules.every((r) => /^[a-z0-9-]+$/.test(r)))) bad('a11y needs rule names');
  }
  return check;
}

function locate(page, t) {
  if (t.role) return page.getByRole(t.role, t.name ? { name: t.name } : {}).first();
  if (t.label) return page.getByLabel(t.label).first();
  if (t.text) return page.getByText(t.text).first();
  return page.locator(t.css).first();
}

const say = (t) => t.name || t.label || t.text || t.role || t.css;
let axeSource;

/** Returns {verdict, note}. The page is left as it was at the deciding moment, for the screenshot. */
export async function perform(page, baseUrl, check) {
  const patience = check.patienceMs ?? 2500;
  let crashed = null;
  let opened = false;
  page.on('pageerror', (e) => { if (!opened) crashed ??= e.message; });

  for (const s of check.steps) {
    if (s.do === 'open' || s.do === 'reload') {
      opened = false;
      const res = await (s.do === 'open' ? page.goto(baseUrl + s.path, { waitUntil: 'load', timeout: 30000 }) : page.reload({ waitUntil: 'load', timeout: 30000 })).catch(() => null);
      if (!res || res.status() >= 400) return { verdict: 'skip', note: `This version doesn't open (${res ? res.status() : 'no answer'}).` };
      await page.waitForTimeout(check.settleMs ?? 250);
      if (crashed) return { verdict: 'skip', note: `This version crashes as it starts: ${crashed.slice(0, 120)}` };
      opened = true;
      continue;
    }
    if (s.do === 'wait') { await page.waitForTimeout(s.ms); continue; }

    if (s.do) {
      const el = locate(page, s.target);
      // Not there at all: the feature may not exist yet, so this version can't answer.
      if (!(await el.waitFor({ state: 'attached', timeout: Math.min(1500, patience) }).then(() => true, () => false))) return { verdict: 'skip', note: `“${say(s.target)}” doesn't exist in this version.` };
      try {
        if (s.do === 'click') await el.click({ timeout: patience });
        if (s.do === 'fill') await el.fill(s.text, { timeout: patience });
        if (s.do === 'press') await el.press(s.key, { timeout: patience });
      } catch (e) {
        const covered = /intercepts pointer events/.test(e.message);
        return { verdict: 'broken', note: covered ? `“${say(s.target)}” is there, but something invisible is covering it.` : `Couldn't ${s.do} “${say(s.target)}”.` };
      }
      continue;
    }

    const r = await expectation(page, s, patience);
    if (r) return { verdict: 'broken', note: r };
  }
  return { verdict: 'works', note: 'Everything behaved as it should.' };
}

async function expectation(page, s, patience) {
  if (s.expect === 'text') {
    const el = locate(page, s.target);
    const end = Date.now() + patience;
    let got = '';
    do {
      got = ((await el.textContent({ timeout: 400 }).catch(() => '')) ?? '').replace(/\s+/g, ' ').trim();
      if (got.includes(s.contains)) return null;
      await page.waitForTimeout(80);
    } while (Date.now() < end);
    return `Expected “${s.contains}”, saw ${got ? `“${got.slice(0, 80)}”` : 'nothing'}.`;
  }
  if (s.expect === 'visible') {
    const ok = await locate(page, s.target).waitFor({ state: 'visible', timeout: patience }).then(() => true, () => false);
    return ok ? null : s.target.css ? "What should be there isn't." : `“${say(s.target)}” never appeared.`;
  }
  if (s.expect === 'count') {
    const all = s.target.role ? page.getByRole(s.target.role, s.target.name ? { name: s.target.name } : {}) : s.target.text ? page.getByText(s.target.text) : s.target.label ? page.getByLabel(s.target.label) : page.locator(s.target.css);
    const got = await all.count();
    return got === s.equals ? null : `Expected ${s.equals} of “${say(s.target)}”, found ${got}.`;
  }
  if (s.expect === 'fitsWidth') {
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    return over > 1 ? `The page is ${over}px wider than the screen.` : null;
  }
  axeSource ??= readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
  await page.evaluate(axeSource);
  const found = await page.evaluate(async (rules) => {
    const r = await window.axe.run(document, { runOnly: { type: 'rule', values: rules } });
    return r.violations.map((v) => ({ id: v.id, help: v.help, nodes: v.nodes.map((n) => n.target.join(' ')) }));
  }, s.rules);
  if (!found.length) return null;
  await page.locator(found[0].nodes[0]).first().scrollIntoViewIfNeeded({ timeout: 1000 }).catch(() => {});
  return `${found.map((f) => `${f.help} (${f.nodes.length} place${f.nodes.length > 1 ? 's' : ''})`).join('; ')}.`;
}
