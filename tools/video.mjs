// Records the demo video from the live page. Needs ffmpeg.
//   node tools/video.mjs https://who-broke-it-canr6.sprites.app demo.mp4
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const [url, out] = process.argv.slice(2);
const dir = mkdtempSync(path.join(tmpdir(), 'wbi-video-'));
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 4 / 3 });
const page = await context.newPage();
page.setDefaultTimeout(8000);
const wait = (ms) => page.waitForTimeout(ms);

await page.goto(`${url}/#cocoa`);
await page.locator('.suspect').first().waitFor();
await page.addStyleTag({ content: `
  .top, .cases { display: none; } .scene { border-radius: 16px; } main { max-width: 1320px; }
  body { padding-top: 78px; } html { scroll-padding-top: 90px; }
  #cap { position: fixed; inset: 0 0 auto 0; height: 66px; z-index: 50; background: #14231f; color: #fff; display: grid; place-items: center; font: 600 28px Archivo; }
  #cap, #slide, #dot { pointer-events: none; }
  #slide { position: fixed; inset: 0; z-index: 60; background: #c9d8d3; display: grid; place-content: center; text-align: center; gap: 26px; color: #14231f; transition: opacity .5s; }
  #slide h1 { font-size: 150px; } #slide p { font: 500 42px/1.35 Archivo; max-width: 26ch; margin: auto; }
  #dot { position: fixed; z-index: 55; left: 0; top: 0; width: 26px; height: 26px; margin: -4px; transition: transform .6s cubic-bezier(.3,.7,.2,1); }` });
await page.evaluate(() => {
  const add = (id, html) => { const n = document.createElement('div'); n.id = id; n.innerHTML = html; document.body.append(n); };
  add('cap', ''); add('slide', '');
  add('dot', '<svg viewBox="0 0 26 26"><path d="M4 2v19l5-5 4 8 4-2-4-7h7z" fill="#14231f" stroke="#fff" stroke-width="2"/></svg>');
});
const cap = (t) => page.evaluate((x) => { document.getElementById('cap').textContent = x; }, t);
const slide = (h, p) => page.evaluate(([a, b]) => { const s = document.getElementById('slide'); s.style.opacity = a ? 1 : 0; if (a) s.innerHTML = `<h1>${a}</h1><p>${b}</p>`; }, [h, p]);
const point = async (loc) => { const b = await loc.boundingBox(); const x = b.x + b.width / 2; const y = b.y + b.height / 2; await page.evaluate(([a, c]) => { document.getElementById('dot').style.transform = `translate(${a}px, ${c}px)`; }, [x, y]); await wait(650); await page.mouse.move(x, y); };

const frames = [];
const cdp = await context.newCDPSession(page);
cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => { const f = path.join(dir, `${String(frames.length).padStart(5, '0')}.jpg`); writeFileSync(f, data, 'base64'); frames.push([f, metadata.timestamp]); cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {}); });
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080 });

const suspect = (n) => page.locator('.suspect').nth(n - 1);
await slide('Who Broke It?', 'Your app worked last week.<br>Now it doesn’t.');
await wait(2600); await cap('Two cocoas should cost ₹300. This app says something else.'); await slide(''); await wait(3000);
await cap('20 changes were made. One of them did it. Which one?');
for (const n of [6, 9, 15]) { await point(suspect(n)); await wait(750); }
await suspect(15).click(); await wait(1500);
const live = page.getByRole('button', { name: 'Investigate' });
const isLive = (await page.locator('#fine').textContent()).startsWith('This starts');
await point(live); await live.click();
await cap(isLive ? 'Live: it runs the real old versions on a Fly.io Sprite' : 'It runs the real old versions on a Fly.io Sprite (recording)');
await page.locator('#photos li').nth(2).waitFor({ timeout: 60000 });
await cap('Every run narrows down the suspects');
await page.locator('.suspect.did').waitFor({ timeout: 60000 });
await cap('Caught. Now it has to prove it.');
await page.locator('#verdict').waitFor({ timeout: 60000 });
await cap('It takes the guilty change out, and ₹300 is back'); await wait(5500);
await page.evaluate(() => { location.hash = 'market-holdem'; }); await page.locator('.crowd').waitFor(); await page.evaluate(() => scrollTo({ top: 0 }));
await cap('It works on real projects too. This one had 57 suspects.'); await wait(1600);
const go = page.getByRole('button', { name: 'Investigate' }); await point(go); await go.click();
await page.locator('#photos li').nth(1).waitFor(); await cap('A recording of a real run on my own app'); await wait(1800);
await page.getByRole('button', { name: 'Skip to the end' }).click(); await page.locator('#verdict').waitFor();
await cap('It named the guilty change and tested a repair, in under 2 minutes'); await wait(5000);
await cap(''); await slide('Your turn', `Guess before the detective does:<br><b>${new URL(url).host}</b>`); await wait(3500);

await cdp.send('Page.stopScreencast'); await wait(300);
const end = frames.at(-1)[1] + 1.5;
const list = frames.map(([f, t], i) => `file '${f}'\nduration ${Math.max(0.001, (frames[i + 1]?.[1] ?? end) - t).toFixed(4)}`).join('\n');
writeFileSync(path.join(dir, 'list.txt'), `${list}\nfile '${frames.at(-1)[0]}'\n`);
await browser.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'list.txt'), '-vf', 'fps=30,scale=1920:1080:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-crf', '19', '-preset', 'medium', '-movflags', '+faststart', out]);
rmSync(dir, { recursive: true, force: true });
console.log(isLive ? 'live run' : 'recorded run', frames.length, 'frames');
