import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { AgentBrowser } from '../src/server/agents/browser.js';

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
let answers: string[] = [];
let browser: AgentBrowser;
let text = '';

before(async () => {
  server = createServer((req, res) => {
    visits.push(`${req.method} ${req.url}`);
    res.setHeader('content-type', 'text/html');
    res.end(PAGE);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  address = `http://localhost:${(server.address() as AddressInfo).port}/`;
  browser = new AgentBrowser(async (title, _body, _options, warning) => {
    asked.push({ title, isCritical: warning !== undefined });
    return answers.shift() ?? 'deny';
  }, undefined, true);
});
after(async () => {
  await browser.close();
  server.close();
});

const use = async (call: Parameters<AgentBrowser['use']>[0]) => {
  ({ text } = await browser.use(call));
  return text;
};
/** The ref of an element, as the agent reads it from the page. */
const ref = (role: string, name: string) => new RegExp(`${role} "${name}"[^\\n]*\\[ref=(\\w+)\\]`).exec(text)?.[1] ?? assert.fail(`${role} ${name} is not in:\n${text}`);

test('the agent opens, reads, types and clicks by itself', async () => {
  assert.match(await use({ action: 'open', url: address }), /^Shop\nhttp/);
  assert.match(text, /asks for a password/);
  await use({ action: 'click', ref: ref('link', 'About us') });
  await use({ action: 'type', ref: ref('searchbox', 'Find'), text: 'shoes' });
  await use({ action: 'press', text: 'Enter' });
  assert.match(await use({ action: 'click', ref: ref('button', 'Count') }), /^counted/);
  assert.deepEqual([visits.includes('GET /about'), visits.includes('GET /find?q=shoes'), asked.length], [true, true, 0]);
});

test('after a click it reads the new page, also when the website takes a moment to leave', async () => {
  assert.match(await use({ action: 'click', ref: ref('button', 'Next page') }), /^Shop\n\S+\/later/);
});

test('buttons that send something always ask', async () => {
  await assert.rejects(use({ action: 'click', ref: ref('button', 'Buy now') }), /did not allow/);
  await use({ action: 'type', ref: ref('textbox', 'Note'), text: 'hi' });
  await assert.rejects(use({ action: 'press', text: 'Enter' }), /did not allow/);
  assert.equal(visits.includes('POST /order'), false);
  // Messengers send with Enter, and some buttons only have an icon.
  await use({ action: 'type', ref: ref('textbox', 'Message'), text: 'hi' });
  await assert.rejects(use({ action: 'press', text: 'Enter' }), /did not allow/);
  const icon = /button \[ref=(\w+)\]/.exec(text)?.[1];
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
  answers = ['yes', 'done'];
  assert.match(await use({ action: 'login' }), /Shop/);
  assert.match(asked[0]?.title ?? '', /sign in to localhost/);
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
