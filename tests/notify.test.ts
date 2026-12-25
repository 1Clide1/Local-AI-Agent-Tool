import assert from 'node:assert/strict';
import { createPublicKey, verify } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { Bell } from '../src/server/notify/bell.js';
import { Push } from '../src/server/notify/push.js';

let dir: string;
before(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'notify-'));
});
after(() => rm(dir, { recursive: true, force: true }));

test('calls only when nobody looks at the app, and not twice in a row', () => {
  const time = { now: 100_000 };
  let calls = 0;
  const bell = new Bell(async () => calls++, () => time.now);
  bell.see('id visible window');
  bell.ring('asks');
  assert.equal(calls, 0);
  time.now += 6_000;
  bell.see('id hidden window');
  bell.ring('asks');
  bell.ring('asks');
  assert.equal(calls, 1);
  time.now += 6_000;
  bell.ring('done');
  assert.equal(calls, 2);
  assert.equal(bell.latest.title, 'Goal reached');
});

test('an open page only delays the call, because nobody may sit there', () => {
  let calls = 0;
  let isOpen = true;
  const waiting: (() => void)[] = [];
  const time = { now: 100_000 };
  const bell = new Bell(async () => calls++, () => time.now, (task) => { waiting.push(task); });
  const ask = () => {
    bell.see('id visible tab');
    bell.ring('asks', () => isOpen);
    time.now += 45_000;
    waiting.pop()?.();
  };
  ask();
  assert.equal(calls, 1);
  isOpen = false; // answered meanwhile
  ask();
  assert.equal(calls, 1);
});

test('sends an empty, signed message and forgets devices that are gone', async () => {
  const sent: { url: string; headers: Record<string, string> }[] = [];
  const file = path.join(dir, 'push.json');
  const send = async (url: string, headers: Record<string, string>) => {
    sent.push({ url, headers });
    return url.includes('gone') ? 410 : 201;
  };
  const push = new Push(file, send, () => 1_000_000_000);
  push.add('https://web.push.apple.com/abc');
  push.add('https://fcm.googleapis.com/fcm/send/gone');
  assert.equal(await push.wake(), 1);
  assert.equal(await new Push(file, send).wake(), 1);
  assert.equal(sent.length, 3);

  const apple = sent.find((s) => s.url.includes('apple'));
  assert.ok(apple);
  assert.equal(apple.headers['Content-Length'], '0');
  const [, token = '', key = ''] = /^vapid t=(.+), k=(.+)$/.exec(apple.headers.Authorization ?? '') ?? [];
  const [head, body = '', signature = ''] = token.split('.');
  assert.equal((JSON.parse(Buffer.from(body, 'base64url').toString()) as { aud: string }).aud, 'https://web.push.apple.com');
  const point = Buffer.from(key, 'base64url');
  assert.deepEqual([point.length, point[0]], [65, 4]);
  const publicKey = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') } });
  assert.equal(verify('sha256', Buffer.from(`${head}.${body}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')), true);
});

test('only talks to the services of the browser makers', () => {
  const push = new Push(path.join(dir, 'other.json'));
  for (const url of ['http://localhost:4317/api', 'https://evil.example/', 'https://push.apple.com.evil.example/', 'https://evil.example/https://push.apple.com/']) {
    assert.throws(() => push.add(url), url);
  }
});
