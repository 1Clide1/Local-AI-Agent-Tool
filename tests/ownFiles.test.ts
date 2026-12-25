import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { OwnFiles } from '../src/server/agents/ownFiles.js';

let dir: string;
before(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'own-'));
});
after(() => rm(dir, { recursive: true, force: true }));

test('agents may rewrite what they made, until somebody else changes it', async () => {
  const own = new OwnFiles();
  const file = path.join(dir, 'a.js');
  own.note('Write', file, { content: 'let a = 1;' });
  await writeFile(file, 'let a = 1;');
  assert.equal(own.isUntouched(file), true);
  own.note('Edit', file, { old_string: '1', new_string: '$&2' });
  await writeFile(file, 'let a = $&2;');
  assert.equal(own.isUntouched(file), true);
  await writeFile(file, 'the user wrote this');
  assert.equal(own.isUntouched(file), false);
  // Allowed by the user once, which does not make it a file of the agents.
  own.note('Write', file, { content: 'new' });
  await writeFile(file, 'new');
  assert.equal(own.isUntouched(file), false);
});

test('files that were there before always count as the user\'s', async () => {
  const own = new OwnFiles();
  const file = path.join(dir, 'b.js');
  await writeFile(file, 'old');
  assert.equal(own.isUntouched(file), false);
  own.note('Edit', file, { old_string: 'old', new_string: 'x' });
  await writeFile(file, 'x');
  assert.equal(own.isUntouched(file), false);
});
