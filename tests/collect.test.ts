import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { AgentBrowser } from '../src/server/agents/browser.js';
import { collectTool, toFile } from '../src/server/agents/collect.js';

const quote = (text: string, author: string) => `<div class="quote"><span class="text">${text}</span><small class="author">${author}</small><a class="tag" href="/t">x</a><a class="tag" href="/u">y</a></div>`;
let server: Server;
let address = '';
let folder = '';
let browser: AgentBrowser;
before(async () => {
  server = createServer((req, res) => {
    res.setHeader('content-type', 'text/html');
    res.end(`<title>Quotes</title>${[1, 2, 3].map((n) => quote(`Quote ${n} of ${req.url ?? ''}`, `Author ${n}`)).join('')}`);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  address = `http://localhost:${(server.address() as AddressInfo).port}/`;
  folder = mkdtempSync(path.join(os.tmpdir(), 'collect-'));
  browser = new AgentBrowser(async () => 'no', undefined, true);
});
after(async () => {
  await browser.close();
  server.close();
  rmSync(folder, { recursive: true, force: true });
});

test('shows what repeats on a page, and saves it from several pages', async () => {
  const tool = collectTool(folder, (url) => browser.openFor(url), (text) => text);
  const call = async (input: object) => JSON.stringify(await tool.start(input));
  assert.match(await call({ urls: [address] }), /entry \\"div\.quote\\" \(3 times\)[^]*span\.text[^]*small\.author/);
  const wanted = { urls: [`${address}1`, `${address}2`], entry: 'div.quote', fields: { text: 'span.text', author: 'small.author', tags: 'a.tag', link: 'a.tag@href' }, file: 'quotes.json' };
  assert.match(await call(wanted), /Saved 6 entries/);
  const saved = JSON.parse(readFileSync(path.join(folder, 'quotes.json'), 'utf8')) as Record<string, string>[];
  assert.deepEqual(saved[3], { text: 'Quote 1 of /2', author: 'Author 1', tags: 'x, y', link: `${address}t, ${address}u` });
  assert.match(await call(wanted), /exists already/);
  assert.match(await call({ ...wanted, file: 'b.json', fields: { text: 'b.nothing' } }), /always empty/);
  assert.match(await call({ ...wanted, file: '../outside.json' }), /inside the chosen folder/);
  assert.equal(existsSync(path.join(folder, 'b.json')), false);
});

test('writes spreadsheets that cannot run formulas from a website', () => {
  assert.equal(toFile([{ name: 'a "b"', price: '=1+1' }], 'x.csv'), '"name","price"\r\n"a ""b""","\'=1+1"');
});
