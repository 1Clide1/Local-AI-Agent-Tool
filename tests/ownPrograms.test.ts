import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isOwnProgram, programsStoppedBy, readWindowsPrograms, type Program } from '../src/server/agents/ownPrograms.js';

test('knows a command that only stops programs by their number', () => {
  for (const [command, numbers] of [
    ['taskkill /PID 7100 /F', ['7100']], ['taskkill //F //PID 7100 2>&1 || true', ['7100']], ['kill 41 42', ['41', '42']], ['kill -9 41 2>/dev/null; echo "stopped"', ['41']],
    ['taskkill /PID 7100 /F 2>&1 || echo "Process already stopped"', ['7100']], ['taskkill /PID 7 /F && sleep 2', ['7']],
  ] as const) assert.deepEqual(programsStoppedBy(command), numbers, command);
});

test('anything else in the command makes it an ordinary critical one', () => {
  for (const command of [
    'taskkill /IM node.exe /F', 'pkill -f "node dist/server.js"', 'kill $(lsof -ti tcp:3000)', 'kill $PID', 'taskkill /PID 7100 /F && npm install x', 'kill 41 | tee log', 'kill 41 > notes.txt',
    'taskkill /PID 7 /F /S other-pc', 'kill -9 -1', 'kill 0', 'kill 1', 'taskkill /PID 7 /F && echo "$(npm publish)"', 'taskkill /PID 7 /F && echo `npm publish`', 'echo hi', '',
  ]) assert.equal(programsStoppedBy(command), undefined, command);
});

const SINCE = 1_000;
const MARK = 'c:/app/.harness/agent/shell-snapshots/';
const programs = (list: [id: string, parent: string, at: number, command: string][]): Map<string, Program> => new Map(list.map(([id, parent, startedAt, command]) => [id, { parent, startedAt, command }]));
const SHELL = 'bash.exe -c "source /c/App/.harness/agent/shell-snapshots/snapshot-1.sh && node dist/index.js"';

test('a server that an agent started in this job is its own, and nothing else is', () => {
  const all = programs([
    ['5', '1', 500, 'app'], ['20', '5', 2_000, SHELL], ['21', '20', 2_001, 'node dist/index.js'],
    ['30', '1', 2_000, 'chrome.exe'], ['40', '5', 2_000, 'llama-server.exe --model a.gguf'],
    // From an earlier job, and one that got the number of a shell that is gone.
    ['50', '1', 900, SHELL], ['51', '50', 901, 'node old.js'], ['60', '20', 1_500, 'steam.exe'],
  ]);
  const own = [...all.keys()].filter((id) => isOwnProgram(id, all, MARK, SINCE));
  assert.deepEqual(own, ['20', '21']);
  assert.equal(isOwnProgram('99', all, MARK, SINCE), false);
});

test('a circle in the list of programs does not hang the app', () => {
  assert.equal(isOwnProgram('1', programs([['1', '2', 2_000, 'a'], ['2', '1', 2_000, 'b']]), MARK, SINCE), false);
});

test('reads what Windows says about its programs', () => {
  const read = readWindowsPrograms('[{"i":21,"p":20,"t":1798416000000,"c":"node a.js"},{"i":4,"p":0,"t":null,"c":null}]');
  assert.deepEqual(read.get('21'), { parent: '20', startedAt: 1_798_416_000_000, command: 'node a.js' });
  assert.deepEqual(read.get('4'), { parent: '0', startedAt: 0, command: '' });
});
