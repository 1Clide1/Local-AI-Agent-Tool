import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ramNeeded, whyNotFromHardDisk } from '../src/server/hardDisk.js';
import { launchArgs } from '../src/server/llama/args.js';
import { modelArgs } from '../src/server/media/mediaModels.js';

const PC = { gpuGb: 8, totalGb: 32, limitsPower: true };
const QWEN4 = { name: 'Qwen4', drive: 'D:', sizeGb: 29.8, hasExperts: true };
const valueOf = (args: string[], name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

test('a model on a hard disk is loaded completely, and nothing is read from the drive later', () => {
  const options = { model: 'm.gguf', hasGpu: true, cores: 6, ramGb: 32, predictsAhead: false, alias: 'a', port: 1, contextTokens: 32768, promptCache: 'p', savedState: 's' };
  for (const fitsGpu of [true, false]) for (const memory of ['fast', 'light'] as const) for (const pin of [true, false]) {
    const args = launchArgs({ ...options, fitsGpu, memory, pin, isOnHardDisk: true });
    assert.deepEqual([valueOf(args, '--load-mode'), valueOf(args, '--lazy-mode')], ['none', 'off']);
    assert.equal(args.filter((arg) => arg === '--load-mode').length, 1);
  }
  // On an SSD, what does not fit may stay on the drive.
  assert.equal(valueOf(launchArgs({ ...options, fitsGpu: false, memory: 'fast' }), '--lazy-mode'), 'on');
  assert.equal(modelArgs('soundVideo').includes('te=disk'), true);
  assert.equal(modelArgs('soundVideo', true).includes('te=disk'), false);
});

test('it only starts if all of it fits into the memory, and says what to do', () => {
  // On the card alone it needs no RAM for the model.
  assert.equal(whyNotFromHardDisk({ ...PC, name: 'small', drive: 'D:', sizeGb: 5.3, fitsGpu: true, freeGb: 6 }), undefined);
  const never = whyNotFromHardDisk({ ...PC, ...QWEN4, freeGb: 24 });
  assert.match(never ?? '', /^Qwen4 is on D:, which is a hard disk\. .* needs about 38 GB of free RAM, and 24 GB are free\. This computer does not have enough RAM for that\. Move the model to an SSD/);
  const later = { ...PC, name: 'Inkling', drive: 'E:', sizeGb: 14.7, hasExperts: true };
  assert.match(whyNotFromHardDisk({ ...later, freeGb: 15 }) ?? '', /needs about 23 GB of free RAM, and 15 GB are free\. Close other programs/);
  assert.equal(whyNotFromHardDisk({ ...later, freeGb: 24 }), undefined);
  // Without experts, a part of the model lies on the card and not in the RAM. Full power leaves less free.
  assert.ok(ramNeeded({ ...PC, sizeGb: 14.7 }) < ramNeeded({ ...PC, sizeGb: 14.7, hasExperts: true }));
  assert.ok(ramNeeded({ ...PC, sizeGb: 14.7, limitsPower: false }) < ramNeeded({ ...PC, sizeGb: 14.7 }));
});
