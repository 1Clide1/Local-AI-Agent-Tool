import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { HookCallback } from '@anthropic-ai/claude-agent-sdk';
import { SYSTEM } from '../platform.js';
import { textOf } from '../../shared/textOf.js';
import { pageOf } from './pageCheck.js';

const run = promisify(execFile);
const STARTS_SERVER = /\b(?:npm|pnpm|yarn)\s+(?:run\s+)?(?:start|dev|serve|preview)\b|\bnode\s+(?:--\S+\s+)*\S*(?:server|index|app|main)\S*\.[cm]?js\b/i;
/** The command makes room itself, or uses another port. */
const MAKES_ROOM = /\b(?:taskkill|kill|stop-process)\b|\bPORT\s*=/i;
const TIMEOUT_MS = 5_000;

/** Finds the process that listens on a port in what netstat prints on Windows. */
export function ownerIn(netstat: string, port: string): string | undefined {
  return netstat.split('\n').map((line) => line.trim().split(/\s+/)).find(([protocol, local, , state]) => protocol === 'TCP' && local?.endsWith(`:${port}`) && state === 'LISTENING')?.[4];
}

async function ownerOf(port: string): Promise<string | undefined> {
  const options = { timeout: TIMEOUT_MS, windowsHide: true };
  if (SYSTEM === 'windows') return ownerIn((await run('netstat', ['-ano', '-p', 'TCP'], options)).stdout, port);
  return /\d+/.exec((await run('lsof', ['-ti', `tcp:${port}`, '-sTCP:LISTEN'], options)).stdout)?.[0];
}

/**
 * Stops the start of a server while another one still uses its port. In the background nobody sees that it failed, so agents went on testing
 * their old code and changed the new one for no reason.
 */
export const noSecondServer = (goal: string | undefined, find = ownerOf): HookCallback => async (input) => {
  const port = goal ? /:(\d+)/.exec(pageOf(goal) ?? '')?.[1] : undefined;
  if (!port || input.hook_event_name !== 'PreToolUse' || input.tool_name !== 'Bash') return {};
  const command = textOf((input.tool_input as { command?: unknown }).command);
  if (!STARTS_SERVER.test(command) || MAKES_ROOM.test(command)) return {};
  const owner = await find(port).catch(() => undefined);
  if (!owner) return {};
  const stop = SYSTEM === 'windows' ? `taskkill /PID ${owner} /F` : `kill ${owner}`;
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `Not started, because process ${owner} still uses port ${port}. That is most likely your server from before, with the old code, so your last tests did not show your changes. First run: ${stop}\nThen build, and start the server again with run_in_background.` } };
};
