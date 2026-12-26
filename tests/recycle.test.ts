import assert from 'node:assert/strict';
import { test } from 'node:test';
import { whyNot } from '../src/server/recycle.js';

test('nothing goes to the recycle bin that the system would delete for good instead', () => {
  const gb = 1024 ** 3;
  const file = (bytes: number, path = 'C:\\Models\\a.gguf') => ({ path, bytes });
  assert.equal(whyNot([file(5 * gb)], 49_687), undefined);
  assert.match(whyNot([file(30 * gb), file(20 * gb)], 49_687) ?? '', /larger than the recycle bin/);
  assert.match(whyNot([file(1)], undefined) ?? '', /no recycle bin/);
  assert.match(whyNot([file(1, `C:\\${'x'.repeat(300)}.gguf`)], 49_687) ?? '', /too long/);
});
