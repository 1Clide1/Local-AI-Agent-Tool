import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cpuShare } from '../src/server/llama/hardware.js';

test('works out how busy the processor was between two readings', () => {
  assert.equal(cpuShare({ busy: 100, total: 400 }, { busy: 250, total: 600 }), 75);
  assert.equal(cpuShare({ busy: 100, total: 400 }, { busy: 100, total: 400 }), 0);
});
