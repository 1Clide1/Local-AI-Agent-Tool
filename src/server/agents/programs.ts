import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { SYSTEM } from '../platform.js';

const run = promisify(execFile);
const TIMEOUT_MS = 4_000;
/** The name that people use, and the commands that may start it. Windows has a "python" that only opens its store. */
const PROGRAMS: [name: string, commands: string[]][] = [['Python', SYSTEM === 'windows' ? ['python', 'py'] : ['python3', 'python']], ['git', ['git']]];

async function versionOf(command: string): Promise<string | undefined> {
  const answer = await run(command, ['--version'], { timeout: TIMEOUT_MS, windowsHide: true }).catch(() => undefined);
  return /\d+\.\d+(\.\d+)?/.exec(answer ? `${answer.stdout}${answer.stderr}` : '')?.[0];
}

/** Looked up again now and then, because the user may install one meanwhile. */
const KEEP_MS = 60_000;
let known: Promise<string> | undefined;
let knownAt = 0;

/** Which programs the agents can use here. Small models otherwise insist on Python, whether it is there or not. */
export function programsHere(): Promise<string> {
  if (Date.now() - knownAt > KEEP_MS) known = undefined;
  if (!known) knownAt = Date.now();
  known ??= Promise.all(PROGRAMS.map(async ([name, commands]) => {
    for (const command of commands) {
      const version = await versionOf(command);
      if (version) return { name, text: `${name} ${version} (${command})` };
    }
    return { name };
  })).then((found) => {
    const here = found.flatMap(({ text }) => (text ? [text] : []));
    const missing = found.filter(({ text }) => !text).map(({ name }) => name);
    return `Programs here: Node.js ${process.versions.node} (node)${here.map((text) => `, ${text}`).join('')}.${missing.length > 0 ? ` Not installed, so never use: ${missing.join(', ')}. Write programs in Node.js instead.` : ''} Node.js has fetch built in, without any import.`;
  });
  return known;
}
