import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { DATA_DIR } from '../config.js';
import { SYSTEM } from '../platform.js';

/** Tried for real, because Ubuntu 24.04 and Docker have the program but do not let it work. */
const TRY = ['--ro-bind', '/', '/', '--unshare-user', '--unshare-pid', '--dev', '/dev', 'true'];
let isPossible: boolean | undefined;

/** Linux needs two small programs for closed-off commands. macOS has what it needs. Windows cannot do it. */
export function canSandbox(): boolean {
  isPossible ??= SYSTEM === 'mac' || (SYSTEM === 'linux' && spawnSync('which', ['socat']).status === 0 && spawnSync('bwrap', TRY).status === 0);
  return isPossible;
}

/**
 * Closes commands off where the system can do that: they only change the chosen folder and never see the app's secrets.
 * This also holds for commands that got past every other check.
 */
export function sandbox(folder: string): Pick<Options, 'sandbox'> {
  if (!canSandbox()) return {};
  const hidden = ['login.json', 'tls', 'media-key', 'push.json', 'memory', 'browser', 'settings.json', 'actions.jsonl', 'undo'].map((name) => path.join(DATA_DIR, name));
  return {
    sandbox: {
      enabled: true,
      failIfUnavailable: false,
      autoAllowBashIfSandboxed: false,
      allowUnsandboxedCommands: false,
      filesystem: { allowWrite: [folder, os.tmpdir(), '~/.npm', '~/.cache'], denyRead: [...hidden, '~/.ssh', '~/.aws', '~/.gnupg'] },
      network: { allowedDomains: ['*'], allowLocalBinding: true },
    },
  };
}
