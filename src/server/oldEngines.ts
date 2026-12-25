import { execFile } from 'node:child_process';
import { readFile, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';
import { DATA_DIR, HELPER_PORT, LLAMA_PORT, MEDIA_PORT } from './config.js';
import { SYSTEM } from './platform.js';

const run = promisify(execFile);
const LOOK_AGAIN_MS = 300;
/** Saving a long conversation while closing takes up to 20 seconds. */
const PATIENCE_MS = 25_000;
const pidFile = (name: string) => path.join(DATA_DIR, `${name}.pid`);

/** Remembers which program was started, so that a later start can find it if the app is killed. */
export function rememberEngine(name: string, pid: number | undefined): void {
  if (pid) writeFile(pidFile(name), String(pid)).catch(console.error);
}

const isPortUsed = (port: number) =>
  new Promise<boolean>((resolve) => {
    const socket = net.connect(port, '127.0.0.1');
    const finish = (answer: boolean) => {
      socket.destroy();
      resolve(answer);
    };
    socket.once('connect', () => finish(true)).once('error', () => finish(false));
  });

/** Name of a running program. Numbers are used again, so a remembered one may belong to something else by now. */
async function nameOf(pid: number): Promise<string> {
  const [program, args] = SYSTEM === 'windows' ? ['tasklist', ['/fi', `PID eq ${pid}`, '/fo', 'csv', '/nh']] as const : ['ps', ['-p', String(pid), '-o', 'comm=']] as const;
  return run(program, args, { windowsHide: true }).then((r) => r.stdout, () => '');
}

/**
 * Waits until the engines of an earlier run are gone. They need a moment to save the conversation. One that is
 * still there afterwards was left behind when the app was killed, and is ended if it really is our engine.
 */
export async function waitForOldEngines(patienceMs = PATIENCE_MS): Promise<void> {
  await Promise.all(([['llama-server', LLAMA_PORT], ['sd-server', MEDIA_PORT], ['llama-server', HELPER_PORT, '-helper']] as const).map(async ([program, port, role = '']) => {
    const name = `${program}${role}`;
    const deadline = Date.now() + patienceMs;
    while (await isPortUsed(port)) {
      if (Date.now() > deadline) {
        const pid = Number(await readFile(pidFile(name), 'utf8').catch(() => ''));
        if (pid && (await nameOf(pid)).includes(program)) process.kill(pid);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN_MS));
    }
    await rm(pidFile(name), { force: true });
  }));
}
