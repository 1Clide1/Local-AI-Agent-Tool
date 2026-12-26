import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { Login } from '../src/server/access/login.js';
import { PhoneKey } from '../src/server/access/phoneKey.js';

test('a QR code works once, and only for a while', () => {
  let now = 0;
  const key = new PhoneKey(() => now);
  const first = key.show();
  assert.equal(key.show(), first);
  assert.equal(key.use('wrong'), false);
  assert.equal(key.use(first), true);
  assert.equal(key.use(first), false);
  const second = key.show();
  assert.notEqual(second, first);
  now += 11 * 60_000;
  assert.equal(key.use(second), false);
  const third = key.show();
  key.forget();
  assert.equal(key.use(third), false);
});

test('without a password, only this computer is signed in by itself', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'login-'));
  try {
    const login = new Login(path.join(dir, 'login.json'));
    assert.deepEqual([login.isSignedIn(undefined, true), login.isSignedIn(undefined, false)], [true, false]);
    const phone = login.newSession(true);
    assert.equal(login.isSignedIn(phone, false), true);
    login.signOutPhones();
    assert.equal(login.isSignedIn(phone, false), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
