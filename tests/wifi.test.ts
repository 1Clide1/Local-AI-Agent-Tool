import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, request, type IncomingMessage, type OutgoingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import express from 'express';
import { isLocal, requireKnownAddress, requireLogin } from '../src/server/access/door.js';
import { Login } from '../src/server/access/login.js';
import { readNetwork } from '../src/server/access/networkKind.js';
import { Wifi, findAddress } from '../src/server/access/wifi.js';

/** Also this computer, but another address than the usual one, so it can stand in for the Wi-Fi. Macs do not have it. */
const WIFI = '127.0.0.2';
const skip = process.platform === 'darwin';
let dir: string;
let port: number;
let login: Login;
let wifi: Wifi;
let isOn = true;
let address: string | undefined = WIFI;
let network = { name: 'Home', isPrivate: true };
let now = Date.now();

const get = (url: string, headers: OutgoingHttpHeaders, host = WIFI) => new Promise<number>((resolve) => {
  request({ host, port, path: url, headers }, (response: IncomingMessage) => {
    response.resume();
    resolve(response.statusCode ?? 0);
  }).on('error', () => resolve(0)).end();
});

before(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'wifi-'));
  login = new Login(path.join(dir, 'login.json'));
  const free = createServer();
  await new Promise<void>((resolve) => free.listen(0, '127.0.0.1', resolve));
  ({ port } = free.address() as AddressInfo);
  await new Promise((resolve) => free.close(resolve));
  wifi = new Wifi({ port, isAllowed: () => isOn && login.isOn, find: async () => address, kindOf: async () => network });
  const app = express();
  app.use(requireKnownAddress(login, wifi));
  app.get('/page', (_req, res) => void res.end('page'));
  app.get('/where', requireLogin(login), (req, res) => void res.status(isLocal(req) ? 299 : 200).end());
  if (!skip) await wifi.start(app);
});
after(async () => {
  await wifi.stop();
  await rm(dir, { recursive: true, force: true });
});

test('the link for phones only exists with a password, and while it is turned on', { skip }, async () => {
  assert.equal(wifi.url, undefined);
  assert.equal(await get('/page', { host: `${WIFI}:${port}` }), 0);
  await login.setPassword('correct horse battery');
  await wifi.refresh();
  assert.equal(wifi.url, `http://${WIFI}:${port}`);
  assert.equal(await get('/page', { host: `${WIFI}:${port}` }), 200);
  isOn = false;
  await wifi.refresh();
  assert.equal(await get('/page', { host: `${WIFI}:${port}` }), 0);
  isOn = true;
  await wifi.refresh();
});

test('a phone needs the password, and cannot pretend to be the computer', { skip }, async () => {
  const cookie = `local-ai-agent=${login.newSession()}`;
  assert.equal(await get('/where', { host: `${WIFI}:${port}` }), 401);
  assert.equal(await get('/where', { host: `${WIFI}:${port}`, cookie }), 200);
  for (const host of [`localhost:${port}`, '127.0.0.1', 'evil.example', '192.168.1.99']) assert.equal(await get('/where', { host, cookie }), 403, host);
  assert.equal(await get('/where', { host: `${WIFI}:${port}`, cookie, 'x-forwarded-for': '203.0.113.5' }), 403);
});

test('follows the computer to another network, and says when there is none', { skip }, async () => {
  address = undefined;
  await wifi.refresh();
  assert.equal(wifi.url, undefined);
  assert.match(wifi.problem ?? '', /not connected/);
  address = WIFI;
  await wifi.refresh();
  assert.deepEqual([wifi.url, wifi.problem], [`http://${WIFI}:${port}`, undefined]);
});

test('stays closed on a public network until the user allows it there', { skip }, async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now });
  const later = async () => {
    now += 3 * 60_000;
    t.mock.timers.setTime(now);
    await wifi.refresh();
  };
  network = { name: 'Café', isPrivate: false };
  await later();
  assert.deepEqual([wifi.url, wifi.asksFor], [undefined, 'Café']);
  assert.equal(await get('/page', { host: `${WIFI}:${port}` }), 0);
  await wifi.allowHere();
  assert.deepEqual([wifi.url, wifi.asksFor], [`http://${WIFI}:${port}`, undefined]);
  // The same address in another place asks again.
  network = { name: 'Airport', isPrivate: false };
  await later();
  assert.deepEqual([wifi.url, wifi.asksFor], [undefined, 'Airport']);
  network = { name: 'Home', isPrivate: true };
  await later();
  assert.equal(wifi.url, `http://${WIFI}:${port}`);
});

test('only trusts what the system calls private', () => {
  assert.deepEqual(readNetwork('Private\r\nMy Wi-Fi\r\n'), { name: 'My Wi-Fi', isPrivate: true });
  assert.deepEqual(readNetwork('Public\r\nCafé\r\n'), { name: 'Café', isPrivate: false });
  assert.equal(readNetwork('').isPrivate, false);
});

test('finds the address at home, and none of virtual computers, tunnels or the open internet', async () => {
  const at = (ip: string, internal = false) => [{ address: ip, family: 'IPv4', internal, netmask: '', mac: '', cidr: null }] as os.NetworkInterfaceInfo[];
  const networks = { 'vEthernet (WSL)': at('172.20.0.1'), Tailscale: at('100.90.1.2'), Loopback: at('127.0.0.1', true), Cable: at('10.0.0.5'), 'Wi-Fi': at('192.168.1.20'), Mobile: at('8.8.4.4') };
  assert.equal(await findAddress(networks, async () => '192.168.1.20'), '192.168.1.20');
  assert.equal(await findAddress(networks, async () => '100.90.1.2'), '10.0.0.5');
  assert.equal(await findAddress({ Mobile: at('8.8.4.4') }, async () => '8.8.4.4'), undefined);
});
