import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import os from 'node:os';
import { test } from 'node:test';
import { giveWay } from '../src/server/giveWay.js';
import { cpuShare, shareReading } from '../src/server/llama/hardware.js';

test('works out how busy the processor was between two readings', () => {
  assert.equal(cpuShare({ busy: 100, total: 400 }, { busy: 250, total: 600 }), 75);
  assert.equal(cpuShare({ busy: 100, total: 400 }, { busy: 100, total: 400 }), 0);
});

test('several windows share one reading of the graphics card', async () => {
  let time = 0;
  let count = 0;
  const read = shareReading(async () => ++count, 5000, () => time);
  assert.deepEqual(await Promise.all([read(), read(), read()]), [1, 1, 1]);
  time = 4000;
  assert.equal(await read(), 1);
  time = 5000;
  assert.equal(await read(), 2);
});

test('programs that work hard give way to everything else on the computer', () => {
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 5000)'], { stdio: 'ignore', windowsHide: true });
  try {
    giveWay(child.pid);
    assert.equal(os.getPriority(child.pid), os.constants.priority.PRIORITY_BELOW_NORMAL);
  } finally {
    child.kill();
  }
  assert.doesNotThrow(() => giveWay(undefined));
});
