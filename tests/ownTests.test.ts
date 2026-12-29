import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import type { ChatMessage } from '../src/shared/types.js';
import { fixTests, hasOwnTests, lacksTests, strengthenTests, testedProof, testedText, tryTests, weakTests } from '../src/server/agents/ownTests.js';

let folder: string;
before(async () => {
  folder = await mkdtemp(path.join(os.tmpdir(), 'own-tests-'));
});
after(() => rm(folder, { recursive: true, force: true }));

const ran = (command: string): ChatMessage[] => [{ role: 'assistant', parts: [{ type: 'tool', call: { id: '1', name: 'Bash', input: { command }, result: 'ok' } }] }];
const setScript = (test?: string) => writeFile(path.join(folder, 'package.json'), JSON.stringify({ scripts: test === undefined ? {} : { test } }));

test('the app only runs tests that are there and that the agents were allowed to run', async () => {
  await setScript('node --test');
  assert.equal(await hasOwnTests(folder, ran('npm test 2>&1 | tail -5')), true);
  assert.equal(await hasOwnTests(folder, ran('npm run test')), true);
  assert.equal(await hasOwnTests(folder, ran('npm run build')), false);
  assert.equal(await hasOwnTests(folder, []), false);
  await setScript('echo "Error: no test specified" && exit 1');
  assert.equal(await hasOwnTests(folder, ran('npm test')), false);
  await setScript();
  assert.equal(await hasOwnTests(folder, ran('npm test')), false);
});

test('tests that only pass by chance are found, and the agent hears why that happens', async () => {
  const results = [true, false, true];
  const mixed = await tryTests(async () => ({ isGood: results.shift() ?? true, output: 'not ok 3 - cache' }));
  assert.deepEqual(mixed, { failed: 1, of: 3, output: 'not ok 3 - cache', passed: [] });
  assert.match(fixTests(mixed), /1 of 3[\s\S]*by chance[\s\S]*cache[\s\S]*folder of its own/);
  assert.match(testedText(mixed), /3 times myself, and they failed 1 of 3 times/);
  const broken = await tryTests(async () => ({ isGood: false, output: 'x' }), 1);
  assert.doesNotMatch(fixTests(broken), /by chance/);
  const good = await tryTests(async () => ({ isGood: true, output: '' }));
  assert.match(testedText(good), /passed every time/);
  // The second look gets to know it, too.
  assert.match(testedProof(good), /3 times[\s\S]*every test passed/);
  const named = await tryTests(async () => ({ isGood: true, output: '✔ shows saved data without internet (3.1ms)\nok 2 - sorts by change\nℹ pass 2' }), 1);
  assert.match(testedProof(named), /- shows saved data without internet[\s\S]*- sorts by change$/);
});

test('slow tests run twice instead of three times', async () => {
  let time = 0;
  const { of } = await tryTests(async () => {
    time += 40_000;
    return { isGood: true, output: '' };
  }, 3, () => time);
  assert.equal(of, 2);
});

test('tests that only look for words in the code are found', async () => {
  // Both forms come from a real session of a model.
  await writeFile(path.join(folder, 'integration.test.ts'), "const apiCode = fs.readFileSync(path.join(process.cwd(), 'dist', 'api.js'), 'utf-8');\nassert.ok(apiCode.includes('api.coingecko.com'));");
  await writeFile(path.join(folder, 'theme.spec.ts'), "const css = await readFile('web/index.css', 'utf8');");
  await writeFile(path.join(folder, 'cache.test.ts'), "import { DataCache } from './cache.js';\nconst saved = readFileSync(path.join(dir, 'market-data.json'), 'utf8');");
  await writeFile(path.join(folder, 'build.ts'), "readFileSync('index.html')");
  assert.deepEqual(await weakTests(folder, ['integration.test.ts', 'theme.spec.ts', 'cache.test.ts', 'build.ts', 'gone.test.ts']), ['integration.test.ts', 'theme.spec.ts']);
  assert.match(strengthenTests(['a.test.ts']), /a\.test\.ts opens program files as text/);
});

test('a project without tests has to get some, unless the user wants none', async () => {
  const project = await mkdtemp(path.join(os.tmpdir(), 'no-tests-'));
  try {
    assert.equal(await lacksTests('Build a page', project, []), false, 'a page without package.json needs none');
    await writeFile(path.join(project, 'package.json'), '{"scripts":{"start":"node a.js"}}');
    assert.equal(await lacksTests('Build a todo app', project, []), true);
    assert.equal(await lacksTests('Build a todo app without tests', project, []), false);
    await writeFile(path.join(project, 'package.json'), '{"scripts":{"test":"node --test"}}');
    const ran: ChatMessage[] = [{ role: 'assistant', parts: [{ type: 'tool', call: { id: '1', name: 'Bash', input: { command: 'npm test' }, result: 'pass 3' } }] }];
    assert.equal(await lacksTests('Build a todo app', project, ran), false);
  } finally {
    await rm(project, { recursive: true, force: true });
  }
});

test('tests that never end run once, and the agent hears what to close', async () => {
  let runs = 0;
  const tested = await tryTests(async () => { runs++; return { isGood: false, output: '✔ adds', isHanging: true }; });
  assert.equal(runs, 1);
  assert.match(testedText(tested), /They pass, but their program never ends/);
  assert.match(fixTests(tested), /closeAllConnections/);
});
