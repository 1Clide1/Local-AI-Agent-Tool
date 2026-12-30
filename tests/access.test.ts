import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { request, type IncomingMessage, type OutgoingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { Login } from '../src/server/access/login.js';
import { codeFor, matchCode, periodAt } from '../src/server/access/oneTimeCode.js';
import { createApp } from '../src/server/app.js';
import { ChatStore } from '../src/server/chats/chatStore.js';
import { loadSettings } from '../src/server/config.js';
import { Engines } from '../src/server/engines.js';
import { Library } from '../src/server/library/library.js';
import { LlamaServer } from '../src/server/llama/llamaServer.js';
import { Memory } from '../src/server/memory/memory.js';
import { MediaServer } from '../src/server/media/mediaServer.js';

const PASSWORD = 'correct horse battery';
const HOST = 'my-pc.tail1234.ts.net';
let dir: string;
let file: string;
let now: number;
let login: Login;
let server: Server;
let port: number;

/** A plain request, because fetch does not allow another Host header. */
async function call(method: string, url: string, options: { body?: unknown; headers?: OutgoingHttpHeaders } = {}) {
  const headers = { host: `localhost:${port}`, 'x-harness': '1', 'content-type': 'application/json', ...options.headers };
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    request({ port, host: '127.0.0.1', method, path: url, headers }, resolve).on('error', reject).end(options.body === undefined ? undefined : JSON.stringify(options.body));
  });
  let text = '';
  for await (const chunk of response as AsyncIterable<Buffer>) text += String(chunk);
  return { status: response.statusCode, cookie: response.headers['set-cookie']?.[0], text };
}

before(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'access-'));
});
beforeEach(async () => {
  now = Date.UTC(2026, 0, 1);
  file = path.join(dir, `${Math.random()}.json`);
  login = new Login(file, () => now);
  const llama = new LlamaServer();
  const app = createApp({ chats: new ChatStore(dir), library: new Library(async () => [dir]), llama, engines: new Engines(llama, new MediaServer(), async () => [], loadSettings), login, memory: new Memory(path.join(dir, 'memory.json')) });
  server?.close();
  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  port = (server.address() as AddressInfo).port;
});
after(async () => {
  server.close();
  await rm(dir, { recursive: true, force: true });
});

test('without a password, only this computer gets in', async () => {
  assert.equal((await call('GET', '/api/chats')).status, 200);
  assert.equal((await call('GET', '/api/chats', { headers: { host: HOST } })).status, 403);
  // A proxy that names itself localhost must not make strangers look local.
  for (const header of ['x-forwarded-for', 'forwarded', 'via', 'cf-connecting-ip', 'x-real-ip']) {
    assert.equal((await call('GET', '/api/chats', { headers: { [header]: '203.0.113.5' } })).status, 403, header);
  }
});

test('with a password, everything but the login needs it, also on this computer', async () => {
  await login.setPassword(PASSWORD);
  login.setHosts([HOST]);
  for (const host of [HOST, `localhost:${port}`]) {
    for (const url of ['/api/chats', '/api/status', '/api/access', '/previews/x.png']) assert.equal((await call('GET', url, { headers: { host } })).status, 401, url);
    assert.equal((await call('GET', '/', { headers: { host } })).status, 200);
  }
  assert.equal((await call('GET', '/api/chats', { headers: { host: 'other.example.com' } })).status, 403);

  assert.equal((await call('POST', '/api/login', { headers: { host: HOST }, body: { password: 'wrong password' } })).status, 401);
  const { status, cookie } = await call('POST', '/api/login', { headers: { host: HOST, 'x-forwarded-proto': 'https' }, body: { password: PASSWORD } });
  assert.equal(status, 204);
  assert.match(cookie ?? '', /HttpOnly; SameSite=Strict; .*Secure/);
  const headers = { host: HOST, cookie: cookie?.split(';')[0] };
  assert.equal((await call('GET', '/api/chats', { headers })).status, 200);
  await call('POST', '/api/logout', { headers });
  assert.equal((await call('GET', '/api/chats', { headers })).status, 401);
});

test('a phone cannot turn the app off or touch the desktop of the computer', async () => {
  await login.setPassword(PASSWORD);
  login.setHosts([HOST]);
  const headers = { host: HOST, cookie: `local-ai-agent=${await login.signIn(PASSWORD)}` };
  assert.equal((await call('GET', '/api/status', { headers })).status, 200);
  for (const [method, url] of [['POST', '/api/shut-down'], ['POST', '/api/app-window'], ['GET', '/api/desktop'], ['POST', '/api/desktop'], ['DELETE', '/api/desktop']] as const) assert.equal((await call(method, url, { headers })).status, 403, url);
});

test('refuses requests that come from another website', async () => {
  assert.equal((await call('GET', '/api/chats', { headers: { origin: 'https://evil.example' } })).status, 403);
  assert.equal((await call('GET', '/api/chats', { headers: { origin: 'null' } })).status, 403);
  assert.equal((await call('GET', '/api/chats', { headers: { origin: `http://localhost:${port}` } })).status, 200);
});

test('wrong passwords lead to a longer and longer wait, also for the right one', async () => {
  await login.setPassword(PASSWORD);
  for (let i = 0; i < 5; i++) await assert.rejects(login.signIn('wrong password'), /Wrong password/);
  await assert.rejects(login.signIn(PASSWORD), /Try again in 1 min/);
  now += 61_000;
  await assert.rejects(login.signIn('wrong password'), /Wrong/);
  await assert.rejects(login.signIn(PASSWORD), /Try again in 2 min/);
  now += 121_000;
  assert.equal(login.isSignedIn(await login.signIn(PASSWORD), false), true);
  // Many tries at the same moment do not get around the limit.
  const results = await Promise.allSettled(Array.from({ length: 12 }, () => login.signIn('wrong password')));
  assert.equal(results.filter((r) => r.status === 'rejected' && String(r.reason).includes('Try again')).length, 7);
});

test('sessions end after a while, and with a new password', async () => {
  await login.setPassword(PASSWORD);
  const token = await login.signIn(PASSWORD);
  now += 11 * 3_600_000;
  assert.equal(login.isSignedIn(token, true), true);
  now += 13 * 3_600_000;
  assert.equal(login.isSignedIn(token, true), false);
  const other = await login.signIn(PASSWORD);
  await login.setPassword('another long password');
  assert.equal(login.isSignedIn(other, true), false);
});

test('codes match the examples of the standard, and work once', async () => {
  // RFC 6238, appendix B. The secret there is "12345678901234567890".
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  assert.equal(codeFor(secret, periodAt(59_000)), '287082');
  assert.equal(codeFor(secret, periodAt(1_111_111_109_000)), '081804');
  assert.equal(matchCode(secret, '287082', 59_000 + 300_000), undefined);

  await login.setPassword(PASSWORD);
  const mine = login.prepareCode();
  assert.throws(() => login.confirmCode('000000'), /not right/);
  assert.equal(login.needsCode, false);
  login.confirmCode(codeFor(mine, periodAt(now)));
  await assert.rejects(login.signIn(PASSWORD), /Wrong password or code/);
  now += 60_000;
  const code = codeFor(mine, periodAt(now));
  await login.signIn(PASSWORD, code);
  await assert.rejects(login.signIn(PASSWORD, code), /Wrong/);
});

test('keeps no readable password, and a damaged file does not open the door', async () => {
  await login.setPassword(PASSWORD);
  assert.doesNotMatch(await readFile(file, 'utf8'), /horse/);
  assert.equal(await new Login(file, () => now).signIn(PASSWORD).then((t) => t.length > 40), true);
  await writeFile(file, '{');
  assert.throws(() => new Login(file), /damaged/);
  await assert.rejects(login.setPassword('short'), /at least 12/);
  assert.throws(() => login.setHosts(['http://x/']), /not an address/);
});

test('changing the access needs the password, and removing it needs this computer', async () => {
  const set = await call('POST', '/api/access/password', { body: { password: '', next: PASSWORD } });
  assert.equal(set.status, 200);
  const cookie = set.cookie?.split(';')[0];
  assert.equal((await call('POST', '/api/access/hosts', { headers: { cookie }, body: { password: 'wrong password', hosts: [HOST] } })).status, 401);
  assert.equal((await call('POST', '/api/access/hosts', { headers: { cookie }, body: { password: PASSWORD, hosts: [HOST] } })).status, 200);
  assert.equal((await call('POST', '/api/access/turn-off', { headers: { cookie, host: HOST }, body: { password: PASSWORD } })).status, 403);
  assert.equal((await call('POST', '/api/access/turn-off', { headers: { cookie }, body: { password: PASSWORD } })).status, 200);
  assert.equal(login.isOn, false);
});
