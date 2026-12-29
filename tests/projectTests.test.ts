import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { testProject } from '../src/server/agent/projectTests.js';
import { Run } from '../src/server/agent/run.js';
import type { ChatMessage, MessagePart } from '../src/shared/types.js';

test('the app runs the tests of a project itself after the chat changed it', async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'chat-tests-'));
  const did = (name: string, input: object): MessagePart => ({ type: 'tool', call: { id: `${name}${JSON.stringify(input)}`, name, input, result: 'ok' } });
  const wrote = (...files: string[]) => files.map((file) => did('Write', { file_path: path.join(folder, file) }));
  const check = async (...parts: MessagePart[]) => {
    const notices: string[] = [];
    const run = new Run((event) => { if (event.type === 'notice') notices.push(event.text); });
    const messages: ChatMessage[] = [{ role: 'user', parts: [{ type: 'text', text: 'Build it' }] }, { role: 'assistant', parts }];
    return { ...(await testProject(run, 'Build it', folder, messages, process.env as Record<string, string>)), notices };
  };
  const setTest = (code: string) => writeFile(path.join(folder, 'package.json'), JSON.stringify({ scripts: { test: `node -e "process.exit(${code})"` } }));
  const ran = did('Bash', { command: 'npm test' });
  try {
    assert.deepEqual(await check(...wrote('notes.md')), { notices: [] }, 'words are no code');
    assert.deepEqual(await check(...wrote('a.js')), { notices: [] }, 'a single script needs no project');
    await writeFile(path.join(folder, 'package.json'), '{}');
    assert.match((await check(...wrote('a.js', 'b.js', 'c.js', 'd.js', 'e.js'))).missing ?? '', /Write unit tests/);
    await setTest('0');
    const good = await check(...wrote('a.js'), ran);
    assert.match(good.proof ?? '', /every test passed/);
    assert.match(good.notices.join(), /passed/);
    await setTest('1');
    const bad = await check(...wrote('a.js'), ran);
    assert.match(bad.missing ?? '', /"npm test" fails/);
    assert.match(bad.notices.join(), /failed/);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
