import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hangingTests, belongsToApp, isOwnProgram, programsHitBy, programsStoppedBy, readWindowsPrograms, startsIn, type Program, type Start } from '../src/server/agents/ownPrograms.js';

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

test('a server that was started with npm is recognised by the command of the agent, because its shell is gone', () => {
  // The chain comes from a real session. The shell that began it had ended.
  const all = programs([
    ['1', '0', 100, 'explorer.exe'], ['2', '1', 200, 'cmd.exe'], ['5', '2', 500, 'node dist/server/index.js'],
    ['17880', '16748', 9_000, '"C:\\Program Files\\Git\\usr\\bin\\bash.exe" "/c/Program Files/nodejs/npm" start'], ['20644', '17880', 9_100, 'node.exe C:\\npm\\bin\\npm-cli.js start'],
    ['19808', '20644', 9_200, 'cmd.exe /d /s /c node dist/server.js'], ['16640', '19808', 9_300, 'node  dist/server.js'],
    // Started by the user at the same time: from a terminal, and by a launcher that has ended.
    ['70', '2', 9_100, 'npm start'], ['80', '79', 9_100, 'game.exe'],
  ]);
  const own = (starts: Start[]) => [...all.keys()].filter((id) => isOwnProgram(id, all, MARK, SINCE, starts));
  assert.deepEqual(own([{ at: 8_900, commands: startsIn('cd "C:/app" && npm start') }]), ['17880', '20644', '19808', '16640']);
  assert.deepEqual(own([]), []);
  assert.deepEqual(own([{ at: 8_900, commands: startsIn('npm test') }]), []);
  assert.deepEqual(own([{ at: 8_900 - 10 * 60_000, commands: startsIn('npm start') }]), []);
});

test('knows what a command starts', () => {
  assert.deepEqual(startsIn('cd "C:/my app" && PORT=3000 npm start > /dev/null 2>&1 &'), [['npm', 'start']]);
  assert.deepEqual(startsIn('npm run build; node --env-file=.env dist/index.js & sleep 3'), [['npm', 'run', 'build'], ['node', 'dist/index.js']]);
  assert.deepEqual(startsIn('ls'), []);
});

test('the app itself, its engines and what started it are never stopped', () => {
  const all = programs([
    ['2', '0', 100, 'explorer.exe'], ['3', '2', 200, 'cmd.exe /c start.cmd'], ['4', '3', 300, 'npm start'], ['5', '4', 500, 'node dist/server/index.js'],
    ['40', '5', 2_000, 'llama-server.exe'], ['41', '5', 2_000, 'claude.exe'], ['42', '41', 2_001, SHELL], ['43', '42', 2_002, 'node dist/server.js'], ['60', '2', 900, 'steam.exe'],
  ]);
  assert.deepEqual([...all.keys()].filter((id) => belongsToApp(id, all, MARK, '5')), ['2', '3', '4', '5', '40', '41']);
});

test('finds the numbers of programs also inside a longer command', () => {
  for (const [command, numbers] of [
    ['taskkill /PID 13680 /F', ['13680']], ['cd app && kill -9 41 42; npm start', ['41', '42']], ['powershell -c "Stop-Process -Id 77 -Force"', ['77']], ['taskkill /F /PID 5 /PID 6 2>&1 | tail -3', ['5', '6']],
    ['npm test', []], ['echo 41', []], ['kill $PID', []],
  ] as const) assert.deepEqual(programsHitBy(command), numbers, command);
});

test('a circle in the list of programs does not hang the app', () => {
  assert.equal(belongsToApp('1', programs([['1', '2', 2_000, 'a'], ['2', '1', 2_000, 'b']]), MARK, '5'), false);
  assert.equal(isOwnProgram('1', programs([['1', '2', 2_000, 'a'], ['2', '1', 2_000, 'b']]), MARK, SINCE), false);
});

test('reads what Windows says about its programs', () => {
  const read = readWindowsPrograms('[{"i":21,"p":20,"t":1798416000000,"c":"node a.js"},{"i":4,"p":0,"t":null,"c":null}]');
  assert.deepEqual(read.get('21'), { parent: '20', startedAt: 1_798_416_000_000, command: 'node a.js' });
  assert.deepEqual(read.get('4'), { parent: '0', startedAt: 0, command: '' });
});

test('finds tests that never ended, and never those that the user runs', () => {
  const program = (parent: string, startedAt: number, command: string) => ({ parent, startedAt, command });
  const all = new Map([
    // Left behind: its shell is gone.
    ['20', program('19', 200, 'node "C:\\work\\todo\\node_modules\\tsx\\cli.mjs" --test tests/*.test.ts')],
    ['21', program('20', 201, 'node.exe --require C:\\work\\todo\\node_modules\\tsx\\a.cjs --test tests/*.test.ts')],
    ['22', program('18', 205, '"C:\\Program Files\\Git\\bin\\bash.exe" -c "cd C:/work/todo && timeout 60 node tests/todo.test.ts"')],
    // An editor with a test in it.
    ['23', program('17', 206, '"C:\\Program Files\\Notepad++\\notepad++.exe" C:\\work\\todo\\tests\\todo.test.ts')],
    // The user runs the same tests in a terminal.
    ['30', program('4', 50, 'powershell.exe')], ['31', program('30', 210, 'node C:\\work\\todo\\node_modules\\tsx\\cli.mjs --test')], ['4', program('3', 10, 'explorer.exe')],
    // Another project, a server, and one from before the work.
    ['40', program('39', 220, 'node C:\\work\\other\\cli.mjs --test')], ['41', program('38', 220, 'node C:\\work\\todo\\dist\\server.js')], ['42', program('37', 90, 'node C:\\work\\todo\\cli.mjs --test')],
  ]);
  assert.deepEqual(hangingTests(all, process.platform === 'win32' ? 'C:\\work\\todo' : 'c:/work/todo', 100), process.platform === 'win32' ? ['20', '22'] : []);
});
