import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { ChatMessage } from '../../shared/types.js';
import { textOf } from '../../shared/textOf.js';
import type { Checked } from './judge.js';

const RUNS_TESTS = /\b(?:npm|pnpm|yarn)\s+(?:run\s+)?(?:test|t)\b(?!:)/i;
/** What "npm init" writes when there are none. */
const NO_TESTS = /no test specified/i;
const LARGEST_CHARS = 200_000;

/** The project has tests, and the agents ran them during this work, so the user has allowed that. */
export async function hasOwnTests(folder: string, messages: ChatMessage[]): Promise<boolean> {
  const didRun = messages.some(({ parts }) => parts.some((part) => part.type === 'tool' && part.call.name === 'Bash' && part.call.result !== undefined && RUNS_TESTS.test(textOf((part.call.input as { command?: unknown }).command))));
  if (!didRun) return false;
  try {
    const { scripts } = JSON.parse(await readFile(path.join(folder, 'package.json'), 'utf8')) as { scripts?: { test?: unknown } };
    const script = textOf(scripts?.test);
    return script !== '' && !NO_TESTS.test(script);
  } catch {
    return false; // another kind of project
  }
}

const WANTS_NO_TESTS = /\b(?:no|without|skip|don't write|do not write)\s+(?:any\s+|the\s+)?(?:unit\s+)?tests?\b/i;
/** A Node.js project whose tests are missing or were never run. Without them, nobody can see that it works. */
export const lacksTests = async (goal: string, folder: string, messages: ChatMessage[]): Promise<boolean> =>
  !WANTS_NO_TESTS.test(goal) && existsSync(path.join(folder, 'package.json')) && !(await hasOwnTests(folder, messages));

export const writeTests = 'Nothing proves yet that this project works: "npm test" is missing in package.json, has no tests, or was never run. Write unit tests that "npm test" runs. Go through the goal sentence by sentence, and test every rule in it with its examples and with wrong input. For a server, start it in the test on a free port and with data of its own in a temporary folder, and ask every address. Run them, correct the program until all pass, and report again.';

/** Tests that fail now and then look fine to somebody who runs them once. */
export const TIMES = 3;
const SLOW_MS = 60_000;

interface Tested {
  failed: number;
  of: number;
  output: string;
  /** Names of the tests that passed. */
  passed: string[];
  isHanging?: true;
}
const PASSED = /^\s*(?:✔|✓|√|ok \d+ -)\s*(.{3,100})/gmu;
const MOST_NAMES = 40;
const testNames = (output: string): string[] => [...output.matchAll(PASSED)].slice(-MOST_NAMES).map(([, name = '']) => name.trim());

/**
 * Runs the tests of the project several times, because an agent only sees them pass once and believes it. Slow ones run twice. `run` does
 * it once.
 */
export async function tryTests(run: () => Promise<Checked>, times = TIMES, now: () => number = Date.now): Promise<Tested> {
  let failed = 0;
  let output = '';
  let of = 0;
  let passed: string[] = [];
  const startedAt = now();
  while (of < times && !(of >= 2 && now() - startedAt > SLOW_MS)) {
    const result = await run();
    of++;
    if (result.isGood) {
      passed = testNames(result.output);
      continue;
    }
    failed++;
    output = result.output;
    // It would hang the next time as well.
    if (result.isHanging) return { failed, of, output, passed, isHanging: true };
  }
  return { failed, of, output, passed };
}

/** What came out, for the user. */
export function testedText({ failed, of, isHanging }: Pick<Tested, 'failed' | 'of' | 'isHanging'>): string {
  if (isHanging) return 'I ran the tests of the project myself. They pass, but their program never ends, because something stays open. I correct that.';
  const often = of === 1 ? 'once' : `${of} times`;
  if (failed === 0) return `I ran the tests of the project ${often} myself, and they passed${of === 1 ? '' : ' every time'}.`;
  return `I ran the tests of the project ${often} myself, and they failed${of === 1 ? '' : failed === of ? ' every time' : ` ${failed} of ${of} times`}. I look for the cause.`;
}

/** For the second look. It once took the messages of tests that try a failed request for tests that fail, and sent finished work back. */
export const testedProof = ({ of, passed }: Pick<Tested, 'of' | 'passed'>): string =>
  `\n\nThe app itself ran "npm test" ${of === 1 ? 'once' : `${of} times`} just now, after all changes, and every test passed. This is proof. Error messages in the output of tests come from tests that try failures on purpose.${passed.length > 0 ? ` What the tests prove, by their names:\n${passed.map((name) => `- ${name}`).join('\n')}` : ''}`;

/** Long enough for a slow test. After that, a program that has nothing left to say does not end by itself. */
export const QUIET_MS = 60_000;

export const fixTests = ({ failed, of, output, isHanging }: Pick<Tested, 'failed' | 'of' | 'output' | 'isHanging'>): string =>
  isHanging
    ? `The tests pass, but "npm test" never ends, because something that they opened stays open. Whoever runs them waits for ever. Close everything in after(...): the server with server.close() and server.closeAllConnections(), the database with mongoose.disconnect() or its own way to close, and every timer. Look for a second server or connection that is opened only by importing a file: a file that others import may not listen or connect by itself. Then run "npm test" once more with a time limit, such as "timeout 60 npm test", and see that it ends by itself. The last output was:\n${output}`
    : failed === of
    ? `"npm test" fails. The app ran it itself:\n${output}\nFind the cause, correct it, and run "npm test" again.`
    : `"npm test" failed in ${failed} of ${of} runs that the app made one after another, so it only works by chance:\n${output}\nTests that pass only sometimes share something that both change at the same time, such as a file, a folder or a port, or they depend on the time or the internet. Give every test file a new folder of its own with fs.mkdtempSync(path.join(os.tmpdir(), 'test-')), and let the code take the folder as a parameter. Then run "npm test" five times.`;

const TEST_FILE = /(?:^|[\\/._-])(?:test|spec)s?[._-]|[._-](?:test|spec)\.[cm]?[jt]sx?$|(?:^|[\\/])__tests__[\\/]/i;
/** Opens a program file or a page as text, also with a path that is put together. */
const READS_CODE = /\breadFile(?:Sync)?\s*\([^;\n]{0,200}?\.(?:[cm]?[jt]sx?|vue|svelte|css|html)['"`]/i;

/** Tests that only look for words in the program text. They pass although the program does something else. */
export async function weakTests(folder: string, changed: string[]): Promise<string[]> {
  const found = await Promise.all(changed.filter((name) => /\.[cm]?[jt]sx?$/i.test(name) && TEST_FILE.test(name)).map(async (name) => {
    const text = await readFile(path.resolve(folder, name), 'utf8').catch(() => '');
    return text.length < LARGEST_CHARS && READS_CODE.test(text) ? [name] : [];
  }));
  return found.flat();
}

export const strengthenTests = (files: string[]): string =>
  `${files.join(', ')} ${files.length === 1 ? 'opens' : 'open'} program files as text and only ${files.length === 1 ? 'looks' : 'look'} for words in them, which proves nothing: the words can be there and the program still does something else. Replace these tests. Import the real functions, call them with a fake fetch and a folder of their own, and compare what comes out with the values that you expect, also for a failed request and for no internet. Then run "npm test" and report again.`;
