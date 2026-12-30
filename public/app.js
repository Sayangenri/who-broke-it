import { figure, heightOf, inspector } from './people.js';

const CASES = [
  { id: 'cocoa', title: 'The overpriced cocoa', where: 'A café order page' },
  { id: 'rsvp', title: 'The button nobody can press', where: 'A party invitation' },
  { id: 'list', title: 'The list that forgets', where: 'A shopping list' },
  { id: 'market-holdem', title: 'The guide that went quiet', where: 'A real bug in my own project', real: true },
];
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RESULT = { works: 'Works', broken: 'Broken', skip: "Can't tell" };

let current; let recording; let suspects = []; let guess = null; let token = 0; let hurry = false; let status = { live: false, left: 0 };

$('cases').append(...CASES.map((c) => el('button', { type: 'button', onclick: () => choose(c.id) }, c.title, el('span', { textContent: c.where }))));
document.querySelector('.inspector').innerHTML = inspector();

async function choose(id) {
  const mine = ++token;
  current = CASES.find((c) => c.id === id) ?? CASES[0];
  [...$('cases').children].forEach((b, i) => b.setAttribute('aria-current', CASES[i] === current));
  history.replaceState(null, '', `#${current.id}`);
  const r = await fetch(`replays/${current.id}/run.json`).then((x) => x.json()).catch(() => null);
  if (mine !== token) return;
  if (!r) { say("I can't open this file right now. Please reload the page."); return; }
  recording = r;
  for (const e of r.events) if (e.shot) new Image().src = pic(e.shot);
  reset();
}

function reset() {
  guess = null; hurry = false;
  const open = recording.events[0];
  suspects = open.suspects;
  document.body.classList.toggle('wide', Boolean(current.real));
  $('case-title').textContent = current.title;
  $('complaint').textContent = open.complaint;
  const newest = recording.events.findLast((e) => e.type === 'verdict' && e.index === suspects.length - 1);
  $('crime').replaceChildren();
  setPhoto($('crime'), pic(newest.shot), 'The app today, with the bug');
  $('crime-is').textContent = 'The app today'; $('crime').className = 'photo';
  $('wall').classList.remove('solved');
  $('line').classList.toggle('crowd', suspects.length > 30);
  $('line').replaceChildren(...suspects.map((s, i) => {
    const b = el('button', { type: 'button', className: 'suspect', tabIndex: i ? -1 : 0, onclick: () => accuse(i) });
    b.innerHTML = figure(s.short);
    b.style.setProperty('--h', heightOf(s.short));
    b.append(el('b', { textContent: i + 1 }));
    b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', 'false'); b.setAttribute('aria-label', `Suspect ${i + 1}: ${s.subject}`);
    b.onmouseenter = () => { if (!busy()) show(i); };
    return b;
  }));
  $('evidence').hidden = $('verdict').hidden = $('card').hidden = true;
  $('photos').replaceChildren();
  $('wall').scrollLeft = 0;
  say(`${suspects.length} changes were made to this app. One of them broke it. Look at what each one says it did, pick your suspect, and I'll check.`);
  ready();
}

const busy = () => $('wall').dataset.busy === '1';
const pic = (shot, base = `replays/${current.id}/`) => (shot ? (shot.startsWith('/') ? shot : base + shot) : null);
const say = (t) => { $('say').textContent = t; };

function show(i) {
  $('card').hidden = false;
  $('card-no').textContent = `#${i + 1}`;
  $('card-name').textContent = suspects[i].subject;
  $('card-date').textContent = new Date(suspects[i].date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function accuse(i) {
  show(i);
  if (busy() || !$('verdict').hidden) return;
  guess = i;
  [...$('line').children].forEach((b, k) => { b.setAttribute('aria-checked', k === i); b.tabIndex = k === i ? 0 : -1; });
  say(`You say it was #${i + 1}. Let's run the old versions and see.`);
  ready();
}

$('line').addEventListener('keydown', (e) => {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!step || busy()) return;
  e.preventDefault();
  const at = [...$('line').children].indexOf(document.activeElement);
  const to = Math.min(suspects.length - 1, Math.max(0, at + step));
  $('line').children[to].focus(); accuse(to);
});

function button(text, onclick, main) { return el('button', { type: 'button', textContent: text, onclick, className: main ? 'main' : '' }); }

function ready() {
  const canRun = status.live && !current.real && status.left > 0;
  $('actions').replaceChildren(button('Investigate', canRun ? live : replay, true), ...(canRun ? [button('Play the recording', replay)] : []));
  const when = new Date(recording.recorded).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  $('fine').textContent = canRun ? `This starts a computer and runs the real old versions, one by one. You have ${status.left} live run${status.left === 1 ? '' : 's'} left today.`
    : current.real ? `You'll see the recording of the real investigation from ${when}.`
      : status.live ? `Today's live runs are used up, so you'll see the recording of a real run from ${when}.` : `You'll see the recording of a real run from ${when}.`;
}

function begin(note) {
  $('wall').dataset.busy = '1'; hurry = false;
  $('evidence').hidden = false; $('verdict').hidden = true; $('photos').replaceChildren(); $('plan').textContent = '';
  $('actions').replaceChildren(button('Skip to the end', () => { hurry = true; }));
  $('fine').textContent = note;
  for (const b of $('line').children) b.classList.remove('works', 'broken', 'skip', 'out', 'did', 'now');
  $('wall').classList.remove('solved');
}

async function replay() {
  const mine = ++token;
  begin('This is a recording of a real run.');
  // Show the attempt that led to the answer; earlier checks that Claude had to rewrite are left out.
  const events = recording.events; const last = events.findLastIndex((e) => e.type === 'check');
  for (const e of events.slice(last)) { if (mine !== token) return; await step(e, mine); }
}

async function live() {
  const mine = ++token;
  begin('Live: these versions are running right now on a Fly.io Sprite.');
  say('Waking the lab…');
  const r = await fetch(`api/solve/${current.id}`, { method: 'POST' }).catch(() => null);
  if (!r?.ok) { await refresh(); if (mine === token) { $('fine').textContent = ''; replay(); } return; }
  status.left--;
  const { run } = await r.json();
  const queue = []; let wake; let over = false;
  const src = new EventSource(`api/runs/${run}`);
  const nudge = () => wake?.();
  src.onmessage = (m) => { queue.push(JSON.parse(m.data)); nudge(); };
  src.addEventListener('end', () => { over = true; src.close(); nudge(); });
  src.onerror = () => { over = true; src.close(); nudge(); };
  let closed = false;
  while (mine === token && !(over && !queue.length)) {
    if (!queue.length) { await new Promise((ok) => { wake = ok; setTimeout(ok, 20000); }); continue; }
    const e = queue.shift();
    if (e.type === 'failed') break;
    if (e.type === 'closed') closed = true;
    await step(e, mine);
  }
  src.close();
  if (mine === token && !closed) { say('The live run stopped early, so here is the recording.'); await sleep(1200); if (mine === token) replay(); }
}

let clue = {};
async function step(e, mine) {
  const pause = (ms) => (hurry ? 0 : sleep(calm ? ms / 2 : ms));
  const people = $('line').children;
  const at = (i) => people[i];
  if (e.type === 'open') { suspects = e.suspects; return; }
  if (e.type === 'check') { clue = {}; $('plan').textContent = `The test Claude wrote from the complaint: ${e.summary}`; say("I'll do exactly this in each version I run."); await pause(1500); }
  if (e.type === 'testing') {
    for (const p of people) p.classList.remove('now');
    at(e.index).classList.add('now'); show(e.index); center(at(e.index));
    say(e.index === suspects.length - 1 ? "First, today's version. Is the bug really there?" : `Running the app as it was after change #${e.index + 1}…`);
    await pause(420);
  }
  if (e.type === 'verdict') {
    at(e.index).classList.remove('works', 'broken', 'skip'); at(e.index).classList.add(e.verdict);
    addPhoto(e);
    if (e.shot) await setPhoto($('crime'), pic(e.shot), `Version #${e.index + 1}. ${e.note}`);
    else { delete $('crime').dataset.src; $('crime').replaceChildren(el('span', { className: 'none', textContent: 'It never opened.' })); }
    if (mine !== token) return;
    $('crime').className = `photo ${e.verdict}`; $('crime-is').textContent = `Version #${e.index + 1}: ${RESULT[e.verdict].toLowerCase()}`;
    say(`#${e.index + 1}: ${{ works: 'the bug is not there yet.', broken: 'already broken.', skip: "I can't tell." }[e.verdict]} ${e.verdict === 'works' ? '' : e.note}`);
    await pause(1050);
  }
  if (e.type === 'narrow') {
    [...people].forEach((p, i) => p.classList.toggle('out', i < e.good || i > e.bad));
    const n = e.bad - e.good;
    if (n > 1) { say(`So it's one of ${n}: #${e.good + 2} to #${e.bad + 1}.`); await pause(900); }
  }
  if (e.type === 'culprit') {
    clue.culprit = e;
    for (const p of people) p.classList.remove('now');
    $('wall').classList.add('solved'); at(e.index).classList.add('did'); show(e.index); center(at(e.index));
    say(`Got you, #${e.index + 1}. The version just before works, and this one doesn't. Now let me prove it.`);
    await pause(1300);
  }
  if (e.type === 'reason') clue.reason = e;
  if (e.type === 'proof') clue.proof = e;
  if (e.type === 'closed' && mine === token) finish(e);
}

function center(p) { const w = $('wall'); w.scrollTo({ left: p.offsetLeft - w.clientWidth / 2 + p.offsetWidth / 2, behavior: calm ? 'auto' : 'smooth' }); }

async function setPhoto(btn, src, label) {
  // Keep the old photo up until the new one is ready, so nothing flashes white.
  const img = el('img', { src, alt: label });
  btn.dataset.src = src;
  if (!btn.firstChild) btn.append(img);
  btn.setAttribute('aria-label', `Enlarge: ${label}`);
  btn.onclick = () => { const d = $('big'); d.querySelector('img').src = src; d.querySelector('img').alt = label; d.querySelector('p').textContent = label; d.showModal(); };
  if (img.parentNode) return;
  await img.decode().catch(() => {});
  if (btn.dataset.src === src) btn.replaceChildren(img);
}

function photo(shot, label) {
  if (!shot) return el('div', { className: 'photo none' }, 'No photo. It never opened.');
  const b = el('button', { type: 'button', className: 'photo' }); setPhoto(b, pic(shot), label); return b;
}

function addPhoto(e) {
  const li = el('li', { className: e.verdict }, photo(e.shot, `Version #${e.index + 1}. ${e.note}`), el('p', {}, el('strong', { textContent: `#${e.index + 1}: ${RESULT[e.verdict]}` }), e.verdict === 'works' ? '' : e.note));
  li.dataset.i = e.index;
  // Keep the photos in the order of time, so the moment it broke is easy to see.
  const next = [...$('photos').children].find((x) => Number(x.dataset.i) > e.index);
  $('photos').insertBefore(li, next ?? null);
}

function finish(end) {
  $('wall').dataset.busy = ''; $('actions').replaceChildren(); $('fine').textContent = '';
  if (end.status !== 'solved') { say("I couldn't settle this one."); ready(); return; }
  const c = clue.culprit.index; const { reason, proof } = clue;
  say(proof.how === 'neighbours' ? 'That is as far as the evidence goes.' : 'Case closed.');
  $('verdict').hidden = false;
  $('verdict-title').textContent = `It was #${c + 1}: ${suspects[c].subject}`;
  $('why').textContent = reason?.why ?? '';
  $('lines').hidden = !reason?.lines.length; $('lines').textContent = (reason?.lines ?? []).map((l) => `+ ${l}`).join('\n');
  const fig = (shot, head, text) => el('figure', {}, photo(shot, `${head}. ${text}`), el('figcaption', {}, el('b', { textContent: head }), text));
  $('pairs').replaceChildren(fig(clue.culprit.before, `Before #${c + 1}`, 'It works.'), fig(clue.culprit.after, `After #${c + 1}`, 'It is broken.'),
    ...(proof.shot ? [fig(proof.shot, proof.how === 'undo' ? `Today, without #${c + 1}` : 'Today, repaired', 'It works again.')] : []));
  $('proof').replaceChildren(el('p', { textContent: proof.note }), ...(proof.patch ? [el('p', { textContent: `The repair: ${proof.summary}` }), el('details', {}, el('summary', { textContent: 'See the exact repair' }), el('pre', { textContent: proof.patch }))] : []));
  $('score').textContent = guess === null ? '' : guess === c ? 'You got it. You named the right suspect.' : `You said #${guess + 1}. ${Math.abs(guess - c) <= 2 ? 'So close.' : 'It had an alibi.'}`;
  const next = CASES[(CASES.indexOf(current) + 1) % CASES.length];
  $('again').replaceChildren(button(`Next case: ${next.title}`, () => { choose(next.id); document.querySelector('.cases').scrollIntoView({ behavior: calm ? 'auto' : 'smooth' }); }, true), button('Reopen this case', () => choose(current.id)));
  $('verdict').scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'nearest' });
}

async function refresh() { status = await fetch('api/status').then((r) => (r.ok ? r.json() : null)).catch(() => null) ?? { live: false, left: 0 }; }
addEventListener('hashchange', () => { if (location.hash.slice(1) !== current?.id) choose(location.hash.slice(1)); });
await refresh();
choose(location.hash.slice(1));
