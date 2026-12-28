import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WORKSPACE_DIR } from './config.js';
import { SYSTEM } from './platform.js';

const KEY = String.raw`HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders`;

/** Reads the place of Documents from what "reg query" prints. People move it, for example to OneDrive or another drive. */
export function documentsIn(answer: string, env: NodeJS.ProcessEnv): string | undefined {
  const place = /^\s*Personal\s+REG_\w+\s+(.+?)\s*$/m.exec(answer)?.[1];
  return place?.replace(/%([^%]+)%/g, (whole, name: string) => Object.entries(env).find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1] ?? whole);
}

function documents(): string {
  const usual = path.join(os.homedir(), 'Documents');
  if (SYSTEM !== 'windows') return usual;
  try {
    return documentsIn(execFileSync('reg', ['query', KEY, '/v', 'Personal'], { encoding: 'utf8', windowsHide: true, timeout: 5_000 }), process.env) ?? usual;
  } catch {
    return usual;
  }
}

/** Where chats and agents start until the user chooses a folder: Documents, or a folder of the app where there is none, such as on a server. */
export const START_FOLDER = ((place) => (existsSync(place) ? place : WORKSPACE_DIR))(process.env.START_FOLDER ?? documents());
