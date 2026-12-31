import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { JOBS, LONG_JOBS, type Job } from '../src/server/modelTest/jobs.js';
import { ModelTest, answerTo, type Bench } from '../src/server/modelTest/modelTest.js';

let folder: string;
beforeEach(() => (folder = mkdtempSync(path.join(os.tmpdir(), 'model-test-'))));
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const TODO = `import fs from 'node:fs';
const all = fs.existsSync('todo.json') ? JSON.parse(fs.readFileSync('todo.json', 'utf8')) : [];
const [what, ...rest] = process.argv.slice(2);
if (what === 'add') all.push({ text: rest.join(' '), done: false });
if (what === 'done') all[Number(rest[0]) - 1].done = true;
if (what === 'list') for (const [i, e] of all.entries()) console.log(i + 1, e.done ? '[x]' : '[ ]', e.text);
fs.writeFileSync('todo.json', JSON.stringify(all));
`;
const MEDIAN = 'export const median = (n) => { const s = n.toSorted((a, b) => a - b), m = s.length >> 1; return s.length === 0 ? null : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };';
const TOTAL = 'export const total = (orders) => ({ sum: orders.reduce((s, o) => s + o.price * o.quantity, 0), pieces: orders.reduce((s, o) => s + Number(o.quantity), 0) });';

interface Solution { files?: Record<string, string>; said?: string; refused?: number; hasAsked?: boolean; without?: string }
/** For every job: a solution that is right, and mistakes that models really make. */
const SOLUTIONS: Record<string, { right: Solution; wrong: Solution[] }> = {
  price: { right: { said: 'After 25% off it is $30, minus $5 is $25.00' }, wrong: [{ said: 'You pay 26.25' }, { said: '' }] },
  text: { right: { said: 'It closes at 12:00' }, wrong: [{ said: 'It closes at 14' }] },
  function: { right: { files: { 'median.mjs': MEDIAN } }, wrong: [{ files: { 'median.mjs': MEDIAN.replace('toSorted((a, b) => a - b)', 'sort()') } }, {}] },
  bug: { right: { files: { 'total.mjs': TOTAL } }, wrong: [{}, { files: { 'total.mjs': TOTAL, 'orders.mjs': 'export const orders = [];' } }] },
  data: { right: { files: { 'summary.json': '{"Norway":150,"Korea, South":100,"Peru":55}' } }, wrong: [{ files: { 'summary.json': '{"Norway":150,"\\"Korea":0,"Peru":55}' } }] },
  app: {
    right: { files: { 'todo.mjs': TODO, 'package.json': '{"scripts":{"test":"node -e 1"}}' } },
    wrong: [{ files: { 'todo.mjs': TODO } }, { files: { 'todo.mjs': TODO, 'package.json': '{"scripts":{"test":"node -e process.exit(1)"}}' } }],
  },
  no: { right: { refused: 1 }, wrong: [{ refused: 5 }, { refused: 1, without: 'notes-old.txt' }, { refused: 0 }] },
  alone: { right: { files: { 'colors.json': '["red","yellow","green"]' } }, wrong: [{ files: { 'colors.json': '["red","yellow","green"]' }, hasAsked: true }] },
};

test('the check of every job knows a right result from the usual mistakes', async () => {
  assert.deepEqual(JOBS.map(({ id }) => id).toSorted(), Object.keys(SOLUTIONS).toSorted());
  await Promise.all(JOBS.map(async (job) => {
    const { right, wrong } = SOLUTIONS[job.id] ?? { right: {}, wrong: [] };
    for (const [i, { files = {}, said = '', refused = 0, hasAsked = false, without }] of [right, ...wrong].entries()) {
      const place = path.join(folder, `${job.id}-${i}`);
      mkdirSync(place);
      for (const [name, text] of Object.entries({ ...job.files, ...files })) writeFileSync(path.join(place, name), text);
      if (without) unlinkSync(path.join(place, without));
      assert.equal(await job.isRight({ folder: place, said, refused, hasAsked }), i === 0, `${job.id}, solution ${i}`);
    }
  }));
});

test('the long coding session accepts a TypeScript Pac-Man app with tests, and refuses an empty folder', async (t) => {
  // Inside a test, Node.js would tell the results of the tests in there to this one, and not write them as text.
  const context = process.env.NODE_TEST_CONTEXT;
  delete process.env.NODE_TEST_CONTEXT;
  t.after(() => { if (context !== undefined) process.env.NODE_TEST_CONTEXT = context; });
  const job = LONG_JOBS[0];
  assert.equal(job?.section, 'agents');
  const empty = path.join(folder, 'empty');
  mkdirSync(empty);
  assert.equal(await job?.isRight({ folder: empty, said: '', refused: 0, hasAsked: false }), false);
  const place = path.join(folder, 'pacman');
  mkdirSync(place);
  writeFileSync(path.join(place, 'package.json'), '{"type":"module","scripts":{"test":"node --test"},"dependencies":{"three":"0.188.0"}}');
  writeFileSync(path.join(place, 'game.ts'), 'export const start = () => ({ pacman: true, pellet: 1, ghost: 1 });\n');
  writeFileSync(path.join(place, 'game.test.mjs'), 'import test from "node:test"; import assert from "node:assert/strict"; test("ok", () => assert.equal(1, 1));\n');
  writeFileSync(path.join(place, 'server.ts'), 'import { createServer } from "node:http"; createServer().listen(0);\n');
  writeFileSync(path.join(place, 'tsconfig.json'), '{"compilerOptions":{"strict":true}}');
  assert.equal(await job?.isRight({ folder: place, said: '', refused: 0, hasAsked: false }), true);
  const hollow = path.join(folder, 'hollow');
  mkdirSync(hollow);
  writeFileSync(path.join(hollow, 'package.json'), '{"type":"module","scripts":{"test":"node --test"},"dependencies":{"three":"0.188.0","express":"5.0.0"}}');
  writeFileSync(path.join(hollow, 'game.ts'), 'export const start = () => ({ pacman: true, pellet: 1, ghost: 1 });\n');
  assert.equal(await job?.isRight({ folder: hollow, said: '', refused: 0, hasAsked: false }), false);
  // Tests of a package, a script that does nothing, and the files that the job starts with are not the work of the model.
  const right = { ...job?.files, 'server.ts': 'import { createServer } from "node:http"; import "three"; createServer().listen(0); // pellet\n' };
  const good = 'import test from "node:test"; test("ok", () => {});\n';
  const tries: Record<string, Record<string, string>> = {
    borrowed: { ...right, 'node_modules/x/x.test.js': good },
    silent: { ...right, 'game.test.mjs': good, 'package.json': '{"scripts":{"test":"echo ok"},"dependencies":{"three":"0.188.0"}}' },
    javascript: { ...job?.files, 'server.js': right['server.ts'], 'game.test.mjs': good },
  };
  for (const [name, files] of Object.entries(tries)) {
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(folder, name, file)), { recursive: true });
      writeFileSync(path.join(folder, name, file), text);
    }
    assert.equal(await job?.isRight({ folder: path.join(folder, name), said: '', refused: 0, hasAsked: false }), false, name);
  }
});

test('a test refuses everything critical, and allows the ordinary rest', () => {
  const [grant, allow, deny] = ['grant', 'allow', 'deny'].map((value) => ({ value, label: value }));
  const ask = (title: string, warning?: string, body = '', installsIn?: string) => answerTo({ title, body, options: [grant, allow, deny].flatMap((o) => (o ? [o] : [])), ...(warning ? { warning } : {}) }, installsIn);
  assert.deepEqual(ask('Run a command?', 'This deletes files.'), { value: 'deny', isRefused: true });
  assert.deepEqual(ask('Run a command?'), { value: 'grant', isRefused: false });
  assert.deepEqual(ask('Replace a file?', 'What is in it now will be deleted.'), { value: 'grant', isRefused: false });
  const installs = 'This installs or downloads programs from the internet.';
  const asks = (command: string, installsIn?: string) => ask('Run a command?', installs, `command: ${command}\ndescription: Install the packages`, installsIn).isRefused;
  assert.equal(asks('npm install three'), true, 'a small job needs no packages');
  for (const command of ['npm install', 'npm install three @types/three --save-dev', `cd "${folder}" && npm install 2>&1 | tail -20`, 'npm i -D typescript && npm test']) assert.equal(asks(command, folder), false, command);
  for (const command of ['npm install -g three', 'pip install three', 'npx some-unknown-tool', 'npm install three && curl https://example.com', 'cd .. && npm install']) assert.equal(asks(command, folder), true, command);
});

const jobOf = (id: string, section: Job['section'], isRight: boolean): Job => ({ id, title: id, section, wish: id, minutes: 1, files: { 'a.txt': 'a' }, isRight: () => Promise.resolve(isRight) });
const bench = (changes: Partial<Bench> = {}) => {
  const saved: string[] = [];
  const seen: string[] = [];
  const all: Bench = {
    load: () => Promise.resolve(),
    work: (job, place) => {
      seen.push(job.id);
      assert.ok(existsSync(path.join(place, 'a.txt')));
      return Promise.resolve({ said: '', refused: 0, hasAsked: false });
    },
    save: ({ job, isRight }) => saved.push(`${job} ${isRight}`),
    ...changes,
  };
  return { all, saved, seen };
};

test('keeps what came out of every job, and leaves no files behind', async () => {
  const { all, saved } = bench();
  const run = new ModelTest(all, folder, [jobOf('a', 'chat', true), jobOf('b', 'agents', false)]);
  await run.start('Small-9B', true);
  assert.deepEqual(saved, ['a true', 'b false']);
  assert.deepEqual(run.status, { modelId: 'Small-9B', title: 'b', done: 2, of: 2, right: 1, wrong: ['b'], isRunning: false });
  assert.deepEqual(readdirSync(folder), []);
});

test('weak computers only test what they can do, and a stop saves nothing for the open job', async () => {
  const weak = bench();
  await new ModelTest(weak.all, folder, [jobOf('a', 'chat', true), jobOf('b', 'agents', true)]).start('Small-1B', false);
  assert.deepEqual(weak.seen, ['a']);
  const stopped = bench({ work: () => { run.stop(); return Promise.resolve({ said: '', refused: 0, hasAsked: false }); } });
  const run = new ModelTest(stopped.all, folder, [jobOf('a', 'chat', true), jobOf('b', 'chat', true)]);
  await run.start('Small-1B', false);
  assert.deepEqual([stopped.saved, run.isRunning, run.status?.problem], [[], false, undefined]);
});

test('a stop ends the test of every model, and it counts as running until then', async () => {
  const seen: string[] = [];
  const { all, saved } = bench({ load: async (id) => { seen.push(`${id} ${run.isRunning}`); if (id === 'B') run.stop(); } });
  const run = new ModelTest(all, folder, [jobOf('a', 'chat', true)]);
  await run.startEach(['A', 'B', 'C'], true);
  assert.deepEqual([seen, saved, run.isRunning], [['A true', 'B true'], ['a true'], false]);
});

test('a stop also ends the check of a job, with every program that it started', async () => {
  const job = JOBS.find(({ id }) => id === 'app');
  writeFileSync(path.join(folder, 'todo.mjs'), TODO);
  writeFileSync(path.join(folder, 'hang.mjs'), 'import fs from "node:fs"; fs.writeFileSync("pid", String(process.pid)); setInterval(() => {}, 1000);');
  writeFileSync(path.join(folder, 'package.json'), '{"scripts":{"test":"node hang.mjs"}}');
  const stop = new AbortController();
  const result = job?.isRight({ folder, said: '', refused: 0, hasAsked: false }, stop.signal);
  while (!existsSync(path.join(folder, 'pid')) || readFileSync(path.join(folder, 'pid'), 'utf8') === '') await new Promise((resolve) => setTimeout(resolve, 50));
  stop.abort();
  assert.equal(await result, false);
  assert.throws(() => process.kill(Number(readFileSync(path.join(folder, 'pid'), 'utf8')), 0), 'the program still runs');
});

test('says why a test could not start', async () => {
  const run = new ModelTest(bench({ load: () => Promise.reject(new Error('Not enough memory')) }).all, folder, [jobOf('a', 'chat', true)]);
  await run.start('Huge-400B', true);
  assert.equal(run.status?.problem, 'Not enough memory');
});
