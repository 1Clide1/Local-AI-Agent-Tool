import { existsSync } from 'node:fs';
import path from 'node:path';
import type { Checked } from './judge.js';

/** Changes nothing: npm only works out whether all packages fit together. */
export const TRY_INSTALL = 'npm install --dry-run --no-audit --no-fund';
/** What is wrong with the project itself. Without internet, nothing can be said. */
const WRONG = /\b(?:ERESOLVE|ETARGET|E404|EJSONPARSE|EINVALIDPACKAGENAME|EBADENGINE|EUNSUPPORTEDPROTOCOL)\b/;
const SHOWN_CHARS = 1_200;

/**
 * Whether somebody else can install the project. An agent that forced its packages in sees everything work, and only the next one who types
 * "npm install" gets an error. Returns what npm says, or nothing if it is fine.
 */
export async function wrongWithInstall(folder: string, changed: string[], run: (command: string) => Promise<Checked>): Promise<string | undefined> {
  if (!changed.some((file) => path.basename(file) === 'package.json') || !existsSync(path.join(folder, 'package.json'))) return undefined;
  const { isGood, output } = await run(TRY_INSTALL);
  return !isGood && WRONG.test(output) ? output.slice(0, SHOWN_CHARS) : undefined;
}

export const fixInstall = (output: string): string =>
  `A plain "npm install" fails in this project. It only worked for you because you forced it, such as with --legacy-peer-deps or --force. Everybody else gets this error:\n${output}\nRead which two packages do not fit together, and change the version of one of them in package.json to one that fits. Then delete node_modules and package-lock.json only if npm needs it, run "npm install" without any option, and then the build and the tests again.`;
