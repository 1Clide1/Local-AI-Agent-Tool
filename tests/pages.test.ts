import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { brotliCompressSync } from 'node:zlib';
import express from 'express';
import { isOnThisComputer } from '../src/client/device.js';
import { servePages } from '../src/server/pages.js';
import { isPrivateAddress } from '../src/server/web/guard.js';

const SCRIPT = 'console.log(1);'.repeat(100);
let dir: string;
let server: Server;
let url: string;

before(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'pages-'));
  await mkdir(path.join(dir, 'build'));
  await writeFile(path.join(dir, 'build/main-ABCD1234.js'), SCRIPT);
  await writeFile(path.join(dir, 'build/main-ABCD1234.js.br'), brotliCompressSync(SCRIPT));
  await writeFile(path.join(dir, 'build/index.html'), '<p>built</p>');
  await writeFile(path.join(dir, 'index.html'), '<p>template</p>');
  await writeFile(path.join(dir, 'service-worker.js'), '//');
  const app = express();
  servePages(app, dir);
  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
  server.close();
  await rm(dir, { recursive: true, force: true });
});

test('files with a fingerprint are kept for good and arrive packed', async () => {
  const packed = await fetch(`${url}/build/main-ABCD1234.js`, { headers: { 'accept-encoding': 'br' } });
  assert.equal(await packed.text(), SCRIPT);
  assert.equal(packed.headers.get('content-encoding'), 'br');
  assert.match(packed.headers.get('content-type') ?? '', /javascript/);
  assert.match(packed.headers.get('cache-control') ?? '', /immutable/);
  const plain = await fetch(`${url}/build/main-ABCD1234.js`, { headers: { 'accept-encoding': 'identity' } });
  assert.equal(await plain.text(), SCRIPT);
  assert.equal(plain.headers.get('content-encoding'), null);
  assert.match(plain.headers.get('cache-control') ?? '', /immutable/);
});

test('the page and the service worker are always checked for a newer version', async () => {
  const page = await fetch(url);
  assert.equal(await page.text(), '<p>built</p>');
  assert.equal(page.headers.get('cache-control'), 'no-cache');
  assert.equal((await fetch(`${url}/service-worker.js`)).headers.get('cache-control'), 'no-cache');
  assert.equal((await fetch(`${url}/build/..%2f..%2fpackage.json`)).status >= 400, true);
});

test('only the computer that runs the app counts as this computer', () => {
  assert.equal(isOnThisComputer('localhost'), true);
  assert.equal(isOnThisComputer('localhost', 'iPhone'), false);
  for (const name of ['my-pc.tail1234.ts.net', '192.168.1.5', 'localhost.example.com']) assert.equal(isOnThisComputer(name), false);
});

test('websites cannot lead the app to private addresses, also not wrapped in newer ones', () => {
  for (const address of ['169.254.169.254', '168.63.129.16', '100.100.100.200', 'fd7a:115c:a1e0::1', '2002:7f00:1::', '64:ff9b:1::a00:1', '::7f00:1', '::ffff:10.0.0.1']) assert.equal(isPrivateAddress(address), true, address);
  for (const address of ['1.1.1.1', '2606:4700:4700::1111', '2001:4860:4860::8888']) assert.equal(isPrivateAddress(address), false, address);
});
