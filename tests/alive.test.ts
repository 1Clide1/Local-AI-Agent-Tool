import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepAlive } from '../src/server/media/alive.js';

test('fire, rain and snow in a video are always in motion', () => {
  assert.match(keepAlive('A lizard with a flame on its tail walks.'), /flames lick upwards/);
  assert.match(keepAlive('A fox walks.', 'in the rain'), /rain falls without a pause/);
  assert.match(keepAlive('He walks on a snowy mountain.'), /flakes drift down/);
  // Whoever walks does not leave the picture.
  assert.match(keepAlive('A robot runs through a hall.'), /stays whole and in the middle of the picture/);
  // Nothing twice, and nothing that is not there.
  const once = keepAlive('A fox walks past a campfire.');
  assert.equal(keepAlive(once), once);
  assert.equal(keepAlive('A robot waves in a hall.'), 'A robot waves in a hall.');
});
