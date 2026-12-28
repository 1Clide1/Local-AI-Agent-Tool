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

/** Git Bash writes drives as /c/ instead of C:/. */
const plain = (text: string): string => text.replaceAll('\\', '/').toLowerCase().replace(/(^|[\s"'=])\/([a-z])\//g, '$1$2:/');
/** Every command of an agent begins with a file from this folder. No other program on the computer has it. */
const OWN_SHELL = plain(`${path.join(AGENT_CONFIG_DIR, 'shell-snapshots')}/`);

/** Whether an agent of this app started a program, and not before the given time. */
export function isOwnProgram(number: string, all: Map<string, Program>, mark: string, since: number): boolean {
  let program = all.get(number);
  for (let i = 0; program && i < MOST_PARENTS; i++) {
    if (program.startedAt < since) return false;
    if (plain(program.command).includes(mark)) return true;
    const parent = all.get(program.parent);
    // A parent is older. Otherwise its number was given to another program meanwhile.
    program = parent && parent.startedAt <= program.startedAt ? parent : undefined;
  }
  return false;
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

/**
 * True if a command only stops programs that agents of this app started since then, such as a test server with old code. Stopping any other
 * program is critical and always asks. If anything is not certain, it counts as another one.
 */
export async function stopsOnlyOwn(command: string, since: number, look = allPrograms): Promise<boolean> {
  const numbers = programsStoppedBy(command);
  if (!numbers) return false;
  const all = await look().catch(() => new Map<string, Program>());
  return numbers.every((number) => isOwnProgram(number, all, OWN_SHELL, since));
}
