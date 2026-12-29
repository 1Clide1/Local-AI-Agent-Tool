import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fixInstall, wrongWithInstall } from '../src/server/agents/installCheck.js';

test('packages that only install by force are found, and no internet is no fault of the project', async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'install-'));
  try {
    let asked = 0;
    const answer = (isGood: boolean, output: string) => () => { asked++; return Promise.resolve({ isGood, output }); };
    const conflict = answer(false, 'npm ERR! code ERESOLVE\nnpm ERR! peer vite@"^8" from vitest@5');
    assert.equal(await wrongWithInstall(folder, ['package.json'], conflict), undefined, 'there is no package.json');
    await writeFile(path.join(folder, 'package.json'), '{}');
    assert.equal(await wrongWithInstall(folder, ['src/a.ts'], conflict), undefined, 'the packages did not change');
    assert.equal(asked, 0);
    const wrong = await wrongWithInstall(folder, ['src/a.ts', 'package.json'], conflict);
    assert.match(fixInstall(wrong ?? ''), /plain "npm install" fails[\s\S]*vitest@5/);
    assert.equal(await wrongWithInstall(folder, ['package.json'], answer(false, 'npm ERR! code ENOTFOUND')), undefined);
    assert.equal(await wrongWithInstall(folder, ['package.json'], answer(true, 'up to date')), undefined);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
