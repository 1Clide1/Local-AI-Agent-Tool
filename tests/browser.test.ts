import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { graphsText } from '../src/server/agents/pageGraphs.js';
import { AgentBrowser } from '../src/server/agents/browser.js';

const LOGIN = `<title>Trade</title><button onclick="d.showModal()">Start</button><dialog id="d"><h2>Log In</h2><input type="email" placeholder="Email"><input type="password" placeholder="Secret"></dialog>`;
/** Without any role, like on real trading sites. */
const BOXES = '<title>Coins</title><button>Start</button><div class="overlay"><h2>Welcome</h2><input placeholder="Enter email"><button>Continue with Google</button></div>';
const CHECK = '<title>Just a moment...</title><h1>Verify you are human</h1><label><input type="checkbox"> I am a person</label>';
/** The person in front of the computer passed the check. */
let hasPassed = false;
let giveBack: () => void = () => undefined;
const PAGE = `<!doctype html><title>Shop</title>
<a href="/about">About us</a>
<button type="button" onclick="setTimeout(() => { location.href = '/later'; }, 150)">Next page</button>
<form action="/find" method="get"><input type="search" name="q" aria-label="Find"><button>Go</button></form>
<form action="/order" method="post"><input name="note" aria-label="Note"><button>Buy now</button></form>
<form action="/login" method="post"><input name="user" aria-label="Name"><input type="password" name="pw" aria-label="Password"><button>Log in</button></form>
<input name="cardnumber" autocomplete="cc-number" aria-label="Card">
<button onclick="document.title='counted'">Count</button>
<textarea aria-label="Message" onkeydown="if (event.key === 'Enter') document.title = 'sent'"></textarea>
<button onclick="document.title='sent'"><svg width="9" height="9"></svg></button>`;

let server: Server;
let address: string;
/** What the website received. */
const visits: string[] = [];
const asked: { title: string; isCritical: boolean }[] = [];
const GRAPHS = '<title>Prices</title><h1>Prices</h1><canvas id="a" width="100" height="40"></canvas><canvas width="100" height="40"></canvas><script>document.getElementById("a").getContext("2d").fillRect(1, 1, 20, 20)</script>';
let answers: string[] = [];
let browser: AgentBrowser;
let text = '';
/** Everything the agent has read, latest first. After an action it only gets what changed, and remembers the rest. */
let seen = '';

before(async () => {
  server = createServer((req, res) => {
    visits.push(`${req.method} ${req.url}`);
    res.setHeader('content-type', 'text/html');
    res.end(req.url === '/graphs' ? GRAPHS : req.url === '/trade' ? LOGIN : req.url === '/boxes' ? BOXES : req.url === '/checked' && !hasPassed ? CHECK + '<script>setTimeout(() => location.reload(), 500)</script>' : PAGE);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  address = `http://localhost:${(server.address() as AddressInfo).port}/`;
  browser = new AgentBrowser(async (title, _body, _options, warning) => {
    asked.push({ title, isCritical: warning !== undefined });
    if (title.includes('that you are a person')) {
      hasPassed = true;
      await new Promise((resolve) => setTimeout(resolve, 900)); // a person takes a moment
    }
    if (title.endsWith('the browser window is yours')) return new Promise((resolve) => (giveBack = () => resolve('done')));
    return answers.shift() ?? 'deny';
  }, undefined, true);
});
after(async () => {
  await browser.close();
  server.close();
});

const use = async (call: Parameters<AgentBrowser['use']>[0]) => {
  const now = await browser.use(call);
  text = now.text + (now.fromApp ?? '');
  seen = `${text}\n${seen}`;
  return text;
};
/** The ref of an element, as the agent reads it from the page. */
const ref = (role: string, name: string) => new RegExp(`${role} "${name}"[^\\n]*\\[ref=(\\w+)\\]`).exec(seen)?.[1] ?? assert.fail(`${role} ${name} is not in:\n${seen}`);

test('the agent opens, reads, types and clicks by itself', async () => {
  assert.match(await use({ action: 'open', url: address }), /^Shop\nhttp/);
  assert.match(text, /asks to sign in/);
  await use({ action: 'click', ref: ref('link', 'About us') });
  await use({ action: 'type', ref: ref('searchbox', 'Find'), text: 'shoes' });
  await use({ action: 'press', text: 'Enter' });
  assert.match(await use({ action: 'click', ref: ref('button', 'Count') }), /^counted/);
  assert.deepEqual([visits.includes('GET /about'), visits.includes('GET /find?q=shoes'), asked.length], [true, true, 0]);
});

test('a sub-agent has a tab of its own in the same window, and starts where the main agent is', async () => {
  await use({ action: 'open', url: `${address}about` });
  const tab = browser.tab(async () => undefined);
  assert.match((await tab.use({ action: 'read' })).text, /\/about[^]*asks to sign in/);
  assert.equal(await tab.needsUser(), true);
  await tab.use({ action: 'open', url: address });
  assert.match(await use({ action: 'read' }), /\/about/);
  await tab.close();
  // The main agent goes on where it was.
  assert.match(await use({ action: 'read' }), /\/about/);
});

test('a login window goes to the user at once, and the agent cannot fill it in', async () => {
  await use({ action: 'open', url: `${address}trade` });
  asked.length = 0;
  answers = ['no'];
  assert.match(await use({ action: 'click', ref: ref('button', 'Start') }), /does not want to sign in/);
  assert.match(asked[0]?.title ?? '', /Your turn: sign in to/);
  await assert.rejects(use({ action: 'type', ref: ref('textbox', 'Email'), text: 'made@up.example' }), /logins belong to the user/);
  // Not again on the same website.
  await use({ action: 'read' });
  assert.equal(asked.length, 1);
});

test('recognises a login made of plain boxes, and leaves it alone completely', async () => {
  const own = new AgentBrowser(async (title) => {
    asked.push({ title, isCritical: true });
    return 'no';
  }, undefined, true);
  try {
    asked.length = 0;
    const page = (await own.use({ action: 'open', url: `${address}boxes` })).text;
    assert.equal(asked.length, 1);
    const start = /button "Start" \[ref=(\w+)\]/.exec(page)?.[1] ?? '';
    await assert.rejects(own.use({ action: 'click', ref: start }), /logins belong to the user/);
  } finally {
    await own.close();
  }
});

test('waits while the user has the window', async () => {
  await use({ action: 'open', url: address });
  browser.takeOver();
  let isDone = false;
  const reading = use({ action: 'read' }).then(() => (isDone = true));
  await new Promise((resolve) => setTimeout(resolve, 700));
  assert.equal(isDone, false);
  giveBack();
  await reading;
  assert.equal(isDone, true);
});

test('a check for people goes to the user, and the agent goes on when the user says so', async () => {
  asked.length = 0;
  answers = ['done'];
  const page = await use({ action: 'open', url: `${address}checked` });
  assert.match(page, /passed the check[^]*Shop/);
  assert.deepEqual(asked.map(({ title }) => title), ['Your turn: show localhost that you are a person']);
  asked.length = 0;
  await use({ action: 'open', url: address });
});

test('after a click it reads the new page, also when the website takes a moment to leave', async () => {
  assert.match(await use({ action: 'click', ref: ref('button', 'Next page') }), /^Shop\n\S+\/later/);
});

test('does several known steps in one go, and stops when another page opens', async () => {
  await use({ action: 'open', url: address });
  visits.length = 0;
  await use({ action: 'type', ref: ref('searchbox', 'Find'), text: 'boots', then: [{ action: 'press', text: 'Enter' }] });
  assert.ok(visits.includes('GET /find?q=boots'));
  const answer = await use({ action: 'click', ref: ref('link', 'About us'), then: [{ action: 'click', ref: 'e1' }] });
  assert.match(answer, /Another page opened after step 1 of 2/);
  // What asks, still asks in the middle of several steps.
  asked.length = 0;
  assert.match(await use({ action: 'type', ref: ref('textbox', 'Note'), text: 'hi', then: [{ action: 'click', ref: ref('button', 'Buy now') }] }), /Step 2 of 2 failed: .*did not allow/);
  assert.equal(asked.splice(0).length, 1);
});

test('after an action on the same page it only reads what changed', async () => {
  const whole = await use({ action: 'open', url: address });
  const button = ref('button', 'Count');
  assert.match(await use({ action: 'click', ref: button }), /Nothing on the page changed/);
  assert.match(await use({ action: 'type', ref: /textbox "Note"[^\n]*\[ref=(\w+)\]/.exec(whole)?.[1] ?? '', text: 'new words' }), /New or changed on this page:[\s\S]*new words/);
  assert.match(await use({ action: 'read' }), /Buy now/);
  assert.match(await use({ action: 'find', text: 'about' }), /link "About us" \[ref=\w+\]/);
  assert.match(await use({ action: 'find', text: 'zebra' }), /Nothing on this page contains/);
  await use({ action: 'read' });
});

test('buttons that send something always ask', async () => {
  await assert.rejects(use({ action: 'click', ref: ref('button', 'Buy now') }), /did not allow/);
  await use({ action: 'type', ref: ref('textbox', 'Note'), text: 'hi' });
  await assert.rejects(use({ action: 'press', text: 'Enter' }), /did not allow/);
  assert.equal(visits.includes('POST /order'), false);
  // Messengers send with Enter, and some buttons only have an icon.
  await use({ action: 'type', ref: ref('textbox', 'Message'), text: 'hi' });
  await assert.rejects(use({ action: 'press', text: 'Enter' }), /did not allow/);
  const icon = /button \[ref=(\w+)\]/.exec(seen)?.[1];
  await assert.rejects(use({ action: 'click', ref: icon }), /did not allow/);
  assert.doesNotMatch(await use({ action: 'read' }), /^sent/);
  assert.deepEqual(asked.splice(0).map((a) => a.isCritical), [true, true, true, true]);
  answers = ['allow'];
  await use({ action: 'click', ref: ref('button', 'Buy now') });
  assert.equal(visits.includes('POST /order'), true);
  asked.length = 0;
});

test('only the user types passwords and card numbers', async () => {
  for (const [role, name] of [['textbox', 'Password'], ['textbox', 'Card']] as const) await assert.rejects(use({ action: 'type', ref: ref(role, name), text: 'x' }), /never type passwords/);
  answers = ['done'];
  assert.match(await use({ action: 'login' }), /Shop/);
  assert.match(asked[0]?.title ?? '', /Your turn: sign in to localhost/);
  answers = ['no'];
  assert.match(await use({ action: 'login' }), /does not want to sign in/);
  await use({ action: 'read' });
});

test('refuses the app itself, files and unknown refs', async () => {
  for (const url of ['file:///C:/x', 'javascript:alert(1)', 'chrome://settings']) await assert.rejects(use({ action: 'open', url }), /http/);
  await assert.rejects(use({ action: 'click', ref: 'body' }), /ref/);
  const app = await use({ action: 'open', url: 'http://localhost:4317/' }).catch((error: unknown) => String(error));
  assert.match(app, /ERR_|403|net::|chrome-error|localhost:4317/);
  assert.doesNotMatch(app, /New chat/);
});

test('says which graphs a page has, because its list of texts cannot show them', async () => {
  assert.match(await use({ action: 'open', url: `${address}graphs` }), /2 canvas elements, but only 1 of them show something/);
  assert.match(await use({ action: 'find', text: 'canvas' }), /2 canvas elements/);
  assert.equal(graphsText({ canvases: 0, drawn: 0, svgs: 0 }), '');
  assert.match(graphsText({ canvases: 20, drawn: 20, svgs: 1 }), /20 canvas graphs, and all of them show something, and 1 svg graph\. They are there and a visitor sees them/);
  assert.doesNotMatch(graphsText({ canvases: 2, drawn: 1, svgs: 0 }), /a visitor sees them/);
  // It comes from the app, so it is kept apart from the text of the website, which could only claim such a thing.
  assert.doesNotMatch((await browser.use({ action: 'read' })).text, /The app looked at the graphs/);
});
