import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import { AGENT_CONFIG_DIR } from '../config.js';
import { SYSTEM } from '../platform.js';

const run = promisify(execFile);
const LOOK_MS = 10_000;
/** Longer chains do not happen, and a circle would never end. */
const MOST_PARENTS = 20;
/** The first ones belong to the system. With kill, 0 and negative numbers mean whole groups. */
const LEAST_NUMBER = 5;

export interface Program {
  parent: string;
  startedAt: number;
  command: string;
}

/** Output that goes nowhere. */
const QUIET = String.raw`(?:\s+(?:2>&1|[12]?>\s*\/dev\/null|[12]?>\s*nul))*`;
const TASKKILL = new RegExp(String.raw`^taskkill((?:\s+\/{1,2}(?:f|t|pid\s+\d+))+)${QUIET}$`, 'i');
const KILL = new RegExp(String.raw`^kill(?:\s+-(?:9|15|kill|term|int))?((?:\s+\d+)+)${QUIET}$`, 'i');
/** Nothing in it may be filled in by the shell. */
const HARMLESS = new RegExp(String.raw`^(?:true|sleep\s+\d+|echo(?:\s+(?:"[^"$\x60\\]*"|'[^']*'|[\w.-]+))*)${QUIET}$`, 'i');

/** The numbers of the programs that a command stops, if it does nothing else. */
export function programsStoppedBy(command: string): string[] | undefined {
  const numbers: string[] = [];
  for (const part of command.split(/&&|\|\||;|\n/).map((text) => text.trim()).filter(Boolean)) {
    const stops = TASKKILL.exec(part)?.[1] ?? KILL.exec(part)?.[1];
    if (stops) numbers.push(...(stops.match(/\d+/g) ?? []));
    else if (!HARMLESS.test(part)) return undefined;
  }
  return numbers.length > 0 && numbers.every((number) => Number(number) >= LEAST_NUMBER) ? numbers : undefined;
}

/** The numbers of all programs that a command would stop, whatever else it does. */
export const programsHitBy = (command: string): string[] =>
  (command.match(/\b(?:taskkill|kill|stop-process)\b[^;&|\n]*/gi) ?? []).flatMap((part) => part.match(/(?<![\w.$-])\d+\b(?!>)/g) ?? []);

/** Git Bash writes drives as /c/ instead of C:/. */
const plain = (text: string): string => text.replaceAll('\\', '/').toLowerCase().replace(/(^|[\s"'=])\/([a-z])\//g, '$1$2:/');
/** Every command of an agent begins with a file from this folder. No other program on the computer has it. */
const OWN_SHELL = plain(`${path.join(AGENT_CONFIG_DIR, 'shell-snapshots')}/`);

/** What an agent started, and when. */
export interface Start {
  at: number;
  /** The words of every command in it, without options. */
  commands: string[][];
}
/** A build can come first in the same command. */
const STARTED_WITHIN_MS = 3 * 60_000;
const NO_PROGRAM = /^(?:cd|echo|sleep|export|set|true|test|\[)$/;

/** The programs that a command starts, each with the words after it. One word alone, such as "node", would fit too much. */
export const startsIn = (command: string): string[][] =>
  command.replace(/\d?>&?\s*\S+/g, ' ').split(/&&|\|\||[;|&\n]/)
    .map((part) => (part.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map((word) => plain(word.replace(/^["']|["']$/g, ''))).filter((word) => !word.startsWith('-') && !/^\w+=/.test(word)))
    .filter(([first = '', ...rest]) => rest.length > 0 && !NO_PROGRAM.test(first));

/** The shell of an agent can end before the programs that it started. Then the command of the agent has to fit one of them. */
const wasStartedBy = (chain: Program[], starts: Start[]): boolean =>
  starts.some(({ at, commands }) => chain.some(({ startedAt, command }) => startedAt >= at - 1_000 && startedAt <= at + STARTED_WITHIN_MS && commands.some((words) => words.every((word) => plain(command).includes(word)))));

/**
 * Whether an agent of this app started a program, and not before the given time. What the user started comes from an older program, such as
 * the desktop or a terminal.
 */
export function isOwnProgram(number: string, all: Map<string, Program>, mark: string, since: number, starts: Start[] = []): boolean {
  const chain: Program[] = [];
  let program = all.get(number);
  for (let i = 0; program && i < MOST_PARENTS; i++) {
    if (program.startedAt < since) return false;
    if (plain(program.command).includes(mark)) return true;
    chain.push(program);
    const parent = all.get(program.parent);
    // A parent is older. Otherwise its number was given to another program meanwhile.
    program = parent && parent.startedAt <= program.startedAt ? parent : undefined;
  }
  return program === undefined && wasStartedBy(chain, starts);
}

/** Whether a program is the app, started the app, or works for it, such as an engine. What agents started is not part of it. */
export function belongsToApp(number: string, all: Map<string, Program>, mark: string, app = String(process.pid)): boolean {
  if (number === app) return true;
  const climb = (from: string, isEnd: (id: string, program: Program) => boolean | undefined): boolean => {
    for (let id = from, i = 0; i < MOST_PARENTS; i++) {
      const program = all.get(id);
      const answer = program && isEnd(id, program);
      if (!program || answer !== undefined) return answer ?? false;
      id = program.parent;
    }
    return false;
  };
  return climb(app, (_id, { parent }) => (parent === number ? all.has(number) : undefined)) || climb(number, (_id, { parent, command }) => (plain(command).includes(mark) ? false : parent === app ? true : undefined));
}

const windowsSchema = z.array(z.object({ i: z.number(), p: z.number(), t: z.number().nullable(), c: z.string().nullable() }));
export const readWindowsPrograms = (text: string): Map<string, Program> =>
  new Map(windowsSchema.parse(JSON.parse(text)).map(({ i, p, t, c }) => [String(i), { parent: String(p), startedAt: t ?? 0, command: c ?? '' }]));

const WINDOWS_LOOK =
  '[Console]::OutputEncoding = [Text.Encoding]::UTF8; ConvertTo-Json -Compress @(Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CreationDate,CommandLine | ForEach-Object { ' +
  '@{ i = [int64]$_.ProcessId; p = [int64]$_.ParentProcessId; c = $_.CommandLine; t = $(if ($_.CreationDate) { ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds() }) } })';

async function allPrograms(): Promise<Map<string, Program>> {
  const options = { timeout: LOOK_MS, windowsHide: true, maxBuffer: 20_000_000 };
  if (SYSTEM === 'windows') return readWindowsPrograms((await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_LOOK], options)).stdout);
  const { stdout } = await run('ps', ['-axo', 'pid=,ppid=,lstart=,command='], { ...options, env: { ...process.env, LC_ALL: 'C' } });
  return new Map(stdout.split('\n').flatMap((line) => {
    const [, number, parent, started, command] = /^\s*(\d+)\s+(\d+)\s+(\w{3}\s+\w{3}\s+\d+\s+[\d:]+\s+\d{4})\s+(.*)$/.exec(line) ?? [];
    return number && parent && started ? [[number, { parent, startedAt: Date.parse(started), command: command ?? '' }] as const] : [];
  }));
}

/** True if a command would stop this app or a part of it. Nobody may do that, because all work would end. */
export async function stopsTheApp(command: string, look = allPrograms): Promise<boolean> {
  const numbers = programsHitBy(command);
  if (numbers.length === 0) return false;
  const all = await look().catch(() => new Map<string, Program>());
  return numbers.some((number) => belongsToApp(number, all, OWN_SHELL));
}

/**
 * True if a command only stops programs that agents of this app started since then, such as a test server with old code. Stopping any other
 * program is critical and always asks. If anything is not certain, it counts as another one.
 */
export async function stopsOnlyOwn(command: string, since: number, starts: Start[], look = allPrograms): Promise<boolean> {
  const numbers = programsStoppedBy(command);
  if (!numbers) return false;
  const all = await look().catch(() => new Map<string, Program>());
  return numbers.every((number) => isOwnProgram(number, all, OWN_SHELL, since, starts));
}

const RUNS_TESTS = /\s--test\b|[\\/](?:vitest|jest|mocha)\b|\.(?:test|spec)\.[cm]?[jt]sx?\b|\bnpm\s+(?:run\s+)?test\b/i;
/** Only these run tests. An editor that has a test open is no test. */
const RUNNERS = /^"?(?:[^"]*[\\/])?(?:node|bash|sh|zsh|cmd|bun|deno)(?:\.exe)?"?(?:\s|$)/i;

/**
 * Test programs of a project that were started during the work and that nobody waits for any more: the shell that started them is gone. The user's
 * own test run in a terminal always has its terminal, so it never counts.
 */
export function hangingTests(all: Map<string, Program>, folder: string, since: number): string[] {
  const place = plain(path.resolve(folder));
  const top = (number: string): { first: string; isOrphan: boolean; isInFolder: boolean } => {
    let first = number;
    let isInFolder = false;
    for (let i = 0; i < MOST_PARENTS; i++) {
      const program = all.get(first);
      if (!program) break;
      isInFolder ||= plain(program.command).includes(place);
      const parent = all.get(program.parent);
      // On Linux and macOS, the first program of the system takes over what lost its parent.
      if (!parent || program.parent === '1' || parent.startedAt > program.startedAt) return { first, isOrphan: true, isInFolder };
      first = program.parent;
    }
    return { first, isOrphan: false, isInFolder };
  };
  const found = [...all].filter(([, { command, startedAt }]) => startedAt >= since && RUNNERS.test(command) && RUNS_TESTS.test(command)).map(([number]) => top(number));
  return [...new Set(found.filter(({ isOrphan, isInFolder, first }) => isOrphan && isInFolder && (all.get(first)?.startedAt ?? 0) >= since).map(({ first }) => first))];
}

/** Agents give up on tests that do not end, but these go on and take more and more memory. */
export async function stopHangingTests(folder: string, since: number, look = allPrograms): Promise<number> {
  const numbers = hangingTests(await look(), folder, since);
  for (const number of numbers) {
    if (SYSTEM === 'windows') await run('taskkill', ['/PID', number, '/T', '/F'], { timeout: LOOK_MS, windowsHide: true }).catch(() => undefined);
    else process.kill(Number(number), 'SIGKILL');
  }
  return numbers.length;
}
