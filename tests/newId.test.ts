import assert from 'node:assert/strict';
import { test } from 'node:test';
import { z } from 'zod';
import { newId } from '../src/client/newId.js';

test('makes IDs that the server accepts', () => {
  const ids = Array.from({ length: 50 }, newId);
  for (const id of ids) assert.ok(z.uuid().safeParse(id).success, id);
  assert.equal(new Set(ids).size, 50);
});
