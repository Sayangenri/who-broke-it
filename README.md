# Who Broke It?

Your app worked last week. Now it doesn't, and nobody knows why.

**Who Broke It?** is a detective agent. You tell it what's wrong in one sentence. It runs old versions of your app in a real browser until it finds the change that broke it, then proves it by taking that change out again.

**[Try it: guess the guilty change before the detective does](https://who-broke-it-canr6.sprites.app)**. No login needed.

Built for [Fly.io Hack-mas](https://fly.io/hackmas), on [Sprites](https://sprites.dev).

## How it solves a case

1. **Claude writes a test.** It reads your sentence and today's page, and answers with steps a browser can perform: open, click, type, reload, look. The test must fail on today's version, or it is sent back.
2. **Code runs the search.** Every past change is a suspect. The detective starts an old version, performs the test, takes a photo, and halves the list. Versions that don't start are passed over.
3. **Claude explains the guilty change** in plain words. Any line it quotes must really be in that change, or the quote is dropped.
4. **Code proves it.** The change is removed from today's version and the test runs again. If later work depends on that change, Claude suggests a small repair, which only counts if the test then passes. All of this happens in a scratch copy.

Claude never decides who is guilty. It has no tools and can't run anything. The verdict comes from running the app.

## A real case

The first three cases on the page are small sample apps with made-up histories. The fourth is real: a bug in [market-holdem](https://github.com/Sayangenri/market-holdem), another project of mine. Screen readers had stopped seeing a list of steps as a list. Out of 57 changes, the detective tested 10 versions and named [`43a6c17`](https://github.com/Sayangenri/market-holdem/commit/43a6c17). It took under two minutes. That change couldn't simply be undone, so it tested a repair instead. The repair has not been tried with a real screen reader.

## Two Sprites, on purpose

| | Private Sprite | Public Sprite |
|---|---|---|
| Who uses it | Only me | Anyone |
| What it runs | My own projects | The three sample cases |
| Claude login | Yes | No |
| GitHub connector | Yes | Blocked |

**The private one** reads issues in this repo through the **GitHub connector** and answers with a comment. No GitHub token is stored on it. The code allows one kind of write: a comment on an issue in this repo. It only takes cases from issues I open.

**The public one** accepts no text, links or code from visitors. Its server runs with no network at all and without admin rights. I found out why that matters while building it: a Sprite's network policy blocks the internet, but not the connector gateway. So [`deploy/start.sh`](deploy/start.sh) seals the server in, and the server refuses to start if it finds a way out.

Live runs are limited to 5 a day per visitor and 60 a day in total. After that, the page plays the recording of a real run.

## Use it on your own project

You need Node 22 or newer, and the `claude` command, logged in.

```sh
npm install
npx playwright install chromium
npm run solve -- cocoa          # a sample case, no Claude needed
npm run solve -- cocoa --ai     # the same, with Claude writing the test
```

For your own app, add `cases/my-app/case.json`:

```json
{
  "title": "The missing menu",
  "complaint": "On a phone, the menu button does nothing.",
  "repo": "https://github.com/you/my-app.git",
  "app": {
    "kind": "command",
    "install": ["npm", "ci"],
    "lockfile": "package-lock.json",
    "start": ["npx", "vite", "--port", "$PORT"]
  },
  "viewport": { "width": 400, "height": 760 }
}
```

Then run `npm run solve -- my-app --ai`. This runs your project's old code, so only use it on code you trust.

To have it answer GitHub issues, change `REPO` and `OWNER` in [`src/github.js`](src/github.js), connect GitHub to your Sprite, and open an issue:

```
Project: my-app
What broke: On a phone, the menu button does nothing.
```

`node src/agent.js` shows what it would post. `node src/agent.js --live` posts it.

## What it can't do

- It only finds bugs that a browser can see: things that are missing, wrong, unclickable or forgotten.
- A bug that comes and goes will confuse it.
- If the bug was always there, it says so. No change is to blame.
- If a database or an outside service has changed since, old versions may not behave the way they used to.

## Tests

`npm test` checks the search on thousands of made-up histories, plus the write limits, the daily limits and the public server.

MIT licence. The fonts are Archivo and Courier Prime, under the SIL Open Font License.
