// Builds the three sample apps as real git histories and saves each as a git bundle.
// Every step is [message, edits]. An edit is [file, whole text] or [file, find, replace].
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const page = (title, body, script) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="style.css">
</head>
<body>
${body}
${script.map((s) => `<script src="${s}"></script>`).join('\n')}
</body>
</html>
`;

const cocoa = [
  ['First version of the café menu', [
    ['index.html', page('Snowdrift Café', `<header>
  <h1>Snowdrift Café</h1>
</header>
<main id="menu"></main>
<section class="bill">
  <h2>Your order</h2>
  <ul id="lines"></ul>
  <p>Total <strong id="total">₹0</strong></p>
</section>`, ['menu.js', 'order.js'])],
    ['menu.js', `const MENU = [
  { id: 'cocoa', name: 'Hot cocoa', price: 150 },
  { id: 'coffee', name: 'Filter coffee', price: 90 },
  { id: 'cookie', name: 'Ginger cookie', price: 60 },
];

const menu = document.querySelector('#menu');

for (const item of MENU) {
  const card = document.createElement('article');
  card.id = item.id;
  card.innerHTML = \`<h3>\${item.name}</h3><p>₹\${item.price}</p><button>Add \${item.name.toLowerCase()}</button>\`;
  card.querySelector('button').onclick = () => add(item.id);
  menu.append(card);
}
`],
    ['order.js', `const order = [];

function priceOf(id) {
  return MENU.find((item) => item.id === id).price;
}

function add(id) {
  order.push(id);
  show();
}

function show() {
  const lines = document.querySelector('#lines');
  lines.innerHTML = order.map((id) => \`<li>\${MENU.find((m) => m.id === id).name}</li>\`).join('');
  const total = order.reduce((sum, id) => sum + priceOf(id), 0);
  document.querySelector('#total').textContent = \`₹\${total}\`;
}
`],
    ['style.css', `body { font: 17px/1.5 system-ui, sans-serif; margin: 0; background: #fff; color: #2b2320; }
header { padding: 24px; }
h1 { margin: 0; }
#menu { display: grid; gap: 12px; padding: 0 24px; }
article { border: 1px solid #ccc; padding: 14px; }
.bill { padding: 24px; }
`]]],
  ['Warm up the colours', [['style.css', 'background: #fff; color: #2b2320;', 'background: #f3e9e1; color: #38211a;']]],
  ['Put a tagline under the name', [['index.html', '<h1>Snowdrift Café</h1>', '<h1>Snowdrift Café</h1>\n  <p class="tag">Open until the snow stops</p>']]],
  ['Bigger headings', [['style.css', 'h1 { margin: 0; }', 'h1 { margin: 0; font-size: 40px; line-height: 1.1; }\nh3 { margin: 0; font-size: 20px; }']]],
  ['Round the corners of the menu cards', [['style.css', 'article { border: 1px solid #ccc; padding: 14px; }', 'article { border-radius: 14px; background: #fffaf6; padding: 14px 18px; }']]],
  ['Add a plum cake to the menu', [['menu.js', "price: 60 },\n", "price: 60 },\n  { id: 'cake', name: 'Plum cake', price: 120 },\n"]]],
  ['Lay cards out with the price on the right', [['style.css', 'padding: 14px 18px; }', 'padding: 14px 18px; display: grid; grid-template-columns: 1fr auto auto; gap: 16px; align-items: center; }\narticle p { margin: 0; font-weight: 700; }']]],
  ['Nicer buttons', [['style.css', '.bill { padding: 24px; }', 'button { font: inherit; font-weight: 600; border: 0; border-radius: 99px; padding: 8px 16px; background: #a3341f; color: #fff; cursor: pointer; }\n.bill { padding: 24px; }']]],
  ['Say something when the order is empty', [['order.js', "function show() {", "document.querySelector('#lines').innerHTML = '<li>Nothing yet. Cocoa?</li>';\n\nfunction show() {"]]],
  ['Make the bill stand out', [['style.css', '.bill { padding: 24px; }', '.bill { margin: 24px; padding: 18px 24px; border-radius: 14px; background: #38211a; color: #fbeee5; }\n#total { font-size: 32px; margin-left: 8px; }']]],
  ['Shorter button labels on small screens', [['style.css', '.bill { margin', '@media (max-width: 420px) { button { padding: 8px 12px; } article { gap: 10px; } }\n.bill { margin']]],
  ['Mention that the coffee is South Indian style', [['menu.js', "name: 'Filter coffee'", "name: 'Filter coffee', note: 'South Indian style'"]]],
  ['Show the note under an item', [['menu.js', '<h3>${item.name}</h3>', "<h3>${item.name}${item.note ? `<small>${item.note}</small>` : ''}</h3>"], ['style.css', 'article p {', 'small { display: block; font-weight: 400; font-size: 14px; opacity: .75; }\narticle p {']]],
  ['Read prices from the menu cards, so staff can change them on the page', [
    ['menu.js', '  card.id = item.id;', '  card.id = item.id;\n  card.dataset.price = item.price;'],
    ['order.js', 'return MENU.find((item) => item.id === id).price;', 'return document.getElementById(id).dataset.price;']]],
  ['Add masala chai', [['menu.js', "  { id: 'cookie'", "  { id: 'chai', name: 'Masala chai', price: 40 },\n  { id: 'cookie'"]]],
  ['Highlight a button while it is pressed', [['style.css', '@media (max-width: 420px)', 'button:active { transform: scale(.96); }\n@media (max-width: 420px)']]],
  ['Number the order lines', [['style.css', '#total {', '#lines { list-style: decimal; padding-left: 22px; }\n#total {']]],
  ['Opening hours in the footer', [['index.html', '<script src="menu.js">', '<footer>Every day, 8 to 8</footer>\n<script src="menu.js">'], ['style.css', '#total {', 'footer { padding: 0 24px 24px; font-size: 14px; }\n#total {']]],
  ['Stronger colour for keyboard focus', [['style.css', 'button:active', 'button:focus-visible { outline: 3px solid #38211a; outline-offset: 2px; }\nbutton:active']]],
  ['Rename the tagline', [['index.html', 'Open until the snow stops', 'Warm drinks, cold noses']]],
];

const rsvp = [
  ['Invitation page', [
    ['index.html', page('Rooftop New Year', `<header class="top">
  <p>31 December, 9 pm</p>
  <h1>New Year on Meera's roof</h1>
</header>
<main>
  <p class="intro">Bring a jumper and one song you'd dance to.</p>
  <form id="rsvp">
    <label>Your name <input name="name" autocomplete="name"></label>
    <button>I'm coming</button>
  </form>
  <p id="reply" role="status"></p>
</main>`, ['app.js'])],
    ['app.js', `const form = document.querySelector('#rsvp');
const reply = document.querySelector('#reply');

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const name = form.elements.name.value.trim();
  reply.textContent = \`See you there, \${name}!\`;
});
`],
    ['style.css', `body { font: 18px/1.5 system-ui, sans-serif; margin: 0; background: #fff; color: #16203a; }
.top { padding: 32px 24px; }
h1 { margin: 0; }
main { padding: 0 24px 32px; }
label { display: block; }
input, button { font: inherit; }
`]]],
  ['Night-sky background', [['style.css', 'background: #fff; color: #16203a;', 'background: #14204a; color: #eef2ff;']]],
  ['Larger title', [['style.css', 'h1 { margin: 0; }', 'h1 { margin: 0; font-size: 42px; line-height: 1.05; text-wrap: balance; }']]],
  ['Lay out the form', [['style.css', 'label { display: block; }', 'form { display: grid; gap: 14px; margin: 24px 0; }\nlabel { display: grid; gap: 6px; }']]],
  ['Style the button', [['style.css', 'input, button { font: inherit; }', 'input, button { font: inherit; padding: 14px 16px; border-radius: 12px; border: 0; }\nbutton { background: #ffd23f; color: #14204a; font-weight: 700; }']]],
  ['Add falling snow behind the title', [
    ['index.html', '<header class="top">', '<div class="snow" aria-hidden="true"></div>\n<header class="top">'],
    ['style.css', '.top { padding: 32px 24px; }', '.snow { position: absolute; top: 0; left: 0; right: 0; height: 150px; background: radial-gradient(#fff 1.5px, transparent 2px) 0 0 / 38px 38px, radial-gradient(#ffffff99 1px, transparent 1.5px) 12px 20px / 26px 26px; }\n.top { padding: 32px 24px; }']]],
  ['Ask for a name before saying yes', [['app.js', "  reply.textContent", "  if (!name) {\n    reply.textContent = 'Tell us your name first.';\n    return;\n  }\n  reply.textContent"]]],
  ['Add the address', [['index.html', '<form id="rsvp">', '<p class="where">14 Lantern Lane, top floor. The lift is slow, the stairs are cold.</p>\n  <form id="rsvp">']]],
  ['Bigger reply text', [['style.css', 'input, button { font: inherit; padding', '#reply { font-size: 24px; font-weight: 700; min-height: 36px; }\ninput, button { font: inherit; padding']]],
  ['Song request field', [['index.html', "    <button>I'm coming</button>", "    <label>One song <input name=\"song\"></label>\n    <button>I'm coming</button>"]]],
  ['Let the snow fall over the whole page', [['style.css', 'position: absolute; top: 0; left: 0; right: 0; height: 150px;', 'position: fixed; inset: 0;']]],
  ['Mention the song in the reply', [['app.js', 'reply.textContent = `See you there, ${name}!`;', "const song = form.elements.song?.value.trim();\n  reply.textContent = `See you there, ${name}!${song ? ` We'll play “${song}”.` : ''}`;"]]],
  ['Button changes colour on hover', [['style.css', 'font-weight: 700; }\n', 'font-weight: 700; cursor: pointer; }\nbutton:hover { background: #ffe07a; }\n']]],
  ['Move the date above the title', [['index.html', '<p>31 December, 9 pm</p>', '<p class="date">Thursday 31 December, 9 pm</p>']]],
  ['Gold date', [['style.css', 'main { padding', '.date { margin: 0 0 8px; color: #ffd23f; font-weight: 600; }\nmain { padding']]],
  ['Stop the button sending twice', [['app.js', "form.addEventListener('submit', (event) => {\n  event.preventDefault();", "let sent = false;\n\nform.addEventListener('submit', (event) => {\n  event.preventDefault();\n  if (sent) return;"], ['app.js', '\n});\n', '\n  sent = true;\n});\n']]],
  ['Wider fields on tablets', [['style.css', 'form { display: grid;', 'form { max-width: 460px; display: grid;']]],
  ['Remember to say it is free', [['index.html', "Bring a jumper and one song you'd dance to.", "Free entry. Bring a jumper and one song you'd dance to."]]],
  ['Autocomplete off for the song', [['index.html', '<input name="song">', '<input name="song" autocomplete="off">']]],
  ['Clearer focus ring', [['style.css', 'button:hover', 'input:focus-visible, button:focus-visible { outline: 3px solid #fff; outline-offset: 2px; }\nbutton:hover']]],
];

const list = [
  ['Shopping list', [
    ['index.html', page('Pantry', `<main>
  <h1>Pantry list</h1>
  <form id="new">
    <label for="item">Add an item</label>
    <input id="item">
    <button>Add</button>
  </form>
  <ul id="items"></ul>
</main>`, ['store.js', 'app.js'])],
    ['store.js', `function load() {
  return JSON.parse(localStorage.getItem('items') || '[]');
}

function save(items) {
  localStorage.setItem('items', JSON.stringify(items));
}
`],
    ['app.js', `const items = load();
const list = document.querySelector('#items');
const input = document.querySelector('#item');

function draw() {
  list.innerHTML = '';
  for (const item of items) {
    const li = document.createElement('li');
    li.textContent = item;
    list.append(li);
  }
}

document.querySelector('#new').addEventListener('submit', (event) => {
  event.preventDefault();
  items.push(input.value.trim());
  input.value = '';
  save(items);
  draw();
});

draw();
`],
    ['style.css', `body { font: 18px/1.5 system-ui, sans-serif; margin: 0; background: #fff; color: #17301f; }
main { max-width: 520px; margin: 0 auto; padding: 28px 24px; }
input, button { font: inherit; }
`]]],
  ['Green background', [['style.css', 'background: #fff;', 'background: #dcebd9;']]],
  ['Form on one line', [['style.css', 'input, button { font: inherit; }', 'form { display: grid; grid-template-columns: 1fr auto; gap: 8px; }\nlabel { grid-column: 1 / -1; font-weight: 600; }\ninput, button { font: inherit; padding: 10px 14px; border-radius: 10px; border: 2px solid #17301f; }']]],
  ['Rows for the items', [['style.css', 'input, button { font', '#items { list-style: none; padding: 0; }\n#items li { background: #f7fbf5; border-radius: 10px; padding: 10px 14px; margin-top: 8px; }\ninput, button { font']]],
  ['Ignore empty items', [['app.js', "  items.push(input.value.trim());", "  const text = input.value.trim();\n  if (!text) return;\n  items.push(text);"]]],
  ['Dark green button', [['style.css', '#items { list-style', 'button { background: #17301f; color: #fff; }\n#items { list-style']]],
  ['Use clearer names in the storage code', [['store.js', `function save(items) {
  localStorage.setItem('items', JSON.stringify(items));
}`, `function save(groceries) {
  localStorage.setItem('groceries', JSON.stringify(groceries));
}`]]],
  ['Focus the box when the page opens', [['app.js', '\n});\n\ndraw();\n', '\n});\n\ndraw();\ninput.focus(;\n']]],
  ['Fix the last change', [['app.js', 'input.focus(;', 'input.focus();']]],
  ['Count the items', [
    ['index.html', '  <ul id="items"></ul>', '  <p id="count"></p>\n  <ul id="items"></ul>'],
    ['app.js', "    list.append(li);\n  }\n", "    list.append(li);\n  }\n  document.querySelector('#count').textContent = `${items.length} to buy`;\n"]]],
  ['Larger title', [['style.css', 'input, button { font', 'h1 { margin: 0 0 16px; font-size: 40px; line-height: 1.1; }\ninput, button { font']]],
  ['Newest items first', [['app.js', '  for (const item of items) {', '  for (const item of [...items].reverse()) {']]],
  ['Tap an item to tick it off', [['app.js', "    list.append(li);", "    li.onclick = () => li.classList.toggle('done');\n    list.append(li);"], ['style.css', 'button { background', '.done { text-decoration: line-through; opacity: .6; }\nbutton { background']]],
  ['Example in the empty box', [['index.html', '<input id="item">', '<input id="item" placeholder="Rice, lemons, candles">']]],
  ['Softer placeholder', [['style.css', '.done {', '::placeholder { color: #5b6f60; }\n.done {']]],
  ['Stop the browser suggesting old words', [['index.html', '<input id="item"', '<input id="item" autocomplete="off"']]],
  ['Hand pointer on items', [['style.css', '.done {', '#items li { cursor: pointer; }\n.done {']]],
  ['Say “Nothing to buy” when empty', [['app.js', '`${items.length} to buy`', "items.length ? `${items.length} to buy` : 'Nothing to buy'"]]],
  ['Outline for keyboard users', [['style.css', '.done {', 'input:focus-visible, button:focus-visible { outline: 3px solid #4c8f5c; outline-offset: 2px; }\n.done {']]],
  ['Change the title', [['index.html', '<h1>Pantry list</h1>', '<h1>What we need</h1>']]],
];

const PEOPLE = { cocoa: ['Ira', 'Tomas'], rsvp: ['Meera', 'Jonah'], list: ['Sana', 'Leo'] };
const here = path.dirname(new URL(import.meta.url).pathname);

for (const [id, steps] of Object.entries({ cocoa, rsvp, list })) {
  const dir = mkdtempSync(path.join(tmpdir(), `case-${id}-`));
  const git = (...a) => execFileSync('git', a, { cwd: dir });
  git('init', '-q', '-b', 'main');
  steps.forEach(([message, edits], i) => {
    for (const [file, a, b] of edits) {
      const f = path.join(dir, file);
      if (b === undefined) { writeFileSync(f, a); continue; }
      const text = readFileSync(f, 'utf8');
      if (!text.includes(a)) throw new Error(`${id} step ${i} “${message}”: text not found in ${file}`);
      writeFileSync(f, text.replace(a, () => b));
    }
    const who = PEOPLE[id][i % 2];
    const when = new Date(Date.UTC(2026, 11, 1 + i, 9 + (i % 8), (i * 17) % 60)).toISOString();
    git('add', '-A');
    execFileSync('git', ['-c', `user.name=${who} (made up)`, '-c', 'user.email=nobody@example.invalid', 'commit', '-qm', message], { cwd: dir, env: { ...process.env, GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when } });
  });
  mkdirSync(path.join(here, id), { recursive: true });
  git('bundle', 'create', path.join(here, id, 'history.bundle'), 'main');
  rmSync(dir, { recursive: true, force: true });
  console.log(`${id}: ${steps.length} versions`);
}
