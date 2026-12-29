import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HookInput } from '@anthropic-ai/claude-agent-sdk';
import { bugHunt, sameError } from '../src/server/agents/bugHunt.js';
import { documentsIn } from '../src/server/startFolder.js';

test('the same error is recognised although numbers, paths and colors differ', () => {
  assert.equal(sameError('\u001b[31msrc/a.ts(12,5): error TS2304: Cannot find name x'), sameError('C:/work/src/a.ts(99,1): error TS2304: Cannot find name x'));
  assert.equal(sameError('Built in 2 s'), undefined);
});

test('an agent that meets the same error again hears how to look for the cause', async () => {
  const hunt = bugHunt();
  const run = async (command: string, stdout: string, tool = 'Bash') => {
    const input = { hook_event_name: 'PostToolUse', tool_name: tool, tool_input: { command }, tool_response: { stdout, stderr: '' } } as unknown as HookInput;
    return JSON.stringify(await hunt(input, undefined, { signal: new AbortController().signal }));
  };
  const error = 'src/a.ts(1,1): error TS2304: Cannot find name x';
  assert.equal(await run('npm run build', error), '{}');
  // Showing a log is no attempt.
  assert.equal(await run('cat old.log', error), '{}');
  assert.match(await run('npm run build', error), /second time.*Find the cause first/);
  assert.equal(await run('npm run build', error), '{}');
  assert.match(await run('npm run build', error), /several times/);
  // After it worked, everything starts anew.
  assert.equal(await run('npm run build', 'done'), '{}');
  assert.equal(await run('npm run build', error), '{}');
});

test('an edit that does not fit twice gets another way', async () => {
  const hunt = bugHunt();
  const input = { hook_event_name: 'PostToolUseFailure', tool_name: 'Edit', tool_input: { file_path: 'a.ts' }, error: 'String to replace not found in file.' } as unknown as HookInput;
  const options = { signal: new AbortController().signal };
  assert.deepEqual(await hunt(input, undefined, options), {});
  assert.match(JSON.stringify(await hunt(input, undefined, options)), /Read exactly these lines again/);
});

test('finds Documents, also after somebody moved it', () => {
  const env = { USERPROFILE: 'C:\\Users\\me', OneDrive: 'D:\\One' };
  assert.equal(documentsIn('    Personal    REG_EXPAND_SZ    %USERPROFILE%\\Documents\r\n', env), 'C:\\Users\\me\\Documents');
  assert.equal(documentsIn('    Personal    REG_EXPAND_SZ    %onedrive%\\My Papers', env), 'D:\\One\\My Papers');
  assert.equal(documentsIn('nothing', env), undefined);
});

test('many failed test runs in a row lead to a fresh start, also if every error is another one', async () => {
  let lost = 0;
  const hunt = bugHunt(() => lost++);
  const run = async (stdout: string, command = 'npm test 2>&1 | tail -20') => {
    const input = { hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command }, tool_response: { stdout, stderr: '' } } as unknown as HookInput;
    return JSON.stringify(await hunt(input, undefined, { signal: new AbortController().signal }));
  };
  const words = ['one', 'two', 'three', 'four', 'five', 'six'];
  const fail = async () => { const answers: string[] = []; for (const word of words) answers.push(await run(`✖ ${word}\nℹ pass 3\nℹ fail 2`)); return answers; };
  const first = await fail();
  assert.ok(first.slice(0, 5).every((answer) => !answer.includes('start this part over')));
  assert.match(first[5] ?? '', /6 test runs or builds failed[\s\S]*createApp\(\) only returns the app/);
  // Looking at a file in between changes nothing, and a run that works ends the count.
  await run('✖ old', 'cat log.txt');
  await run('✔ all\nℹ pass 5\nℹ fail 0');
  assert.ok((await fail()).slice(0, 5).every((answer) => !answer.includes('start this part over')));
  await fail();
  assert.equal(lost, 0);
  await fail();
  assert.ok(lost > 0);
});
