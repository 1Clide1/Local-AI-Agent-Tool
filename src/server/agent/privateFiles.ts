import path from 'node:path';
import { readFileSync } from 'node:fs';
import { APP_PORT, DATA_DIR, HELPER_PORT, LLAMA_PORT, MEDIA_PORT } from '../config.js';
import { isInside } from './guardrails.js';
import { hook } from './hook.js';
import { realCall } from './moreTools.js';
import { textOf } from '../../shared/textOf.js';

/** Passwords, keys and rules of the app itself, inside its data folder. */
const PRIVATE = ['login.json', 'tls', 'media-key', 'push.json', 'memory', 'browser', 'actions.jsonl', 'actions.jsonl.old', 'settings.json', 'undo'];
const NAMES = PRIVATE.map((name) => name.replaceAll('.', String.raw`\.`)).join('|');
/** The folder and one of its private names anywhere in a command, also after changing the folder, or everything in it. */
const IN_COMMAND = new RegExp(String.raw`\.harness(?=[\s\S]*(${NAMES}))|\.harness["']?[\\/]*["']?(\*|\?|\s|$)`, 'i');
/** Agents that could call the app itself could answer their own questions. */
const APP_ADDRESS = new RegExp(String.raw`(localhost|127\.0\.0\.1|\[?::1\]?|0\.0\.0\.0|port)\D{0,12}(${[APP_PORT, LLAMA_PORT, MEDIA_PORT, HELPER_PORT].join('|')})\b|x-harness|\/api\/(prompts|settings|access|agents)\b`, 'i');
const SCRIPT = /[^\s"';&|=()]+\.(?:[cm]?[jt]s|py|sh|ps1|bat|cmd|rb|php)\b/gi;

/** Whether a command, or a script that it runs, talks to this app. */
function callsTheApp(command: string, folder: string): boolean {
  const scripts = (command.match(SCRIPT) ?? []).map((name) => {
    try {
      return readFileSync(path.resolve(folder, name.replace(/^\/([a-z])\//i, '$1:/')), 'utf8');
    } catch {
      return ''; // not a file here
    }
  });
  return [command, ...scripts].some((text) => APP_ADDRESS.test(text));
}

/** True for the app itself and its own secrets and rules, which no agent may read or change, whatever the user allowed. */
export function touchesPrivateFiles(tool: string, input: Record<string, unknown>, folder: string): boolean {
  if (tool === 'Bash') return IN_COMMAND.test(textOf(input.command)) || callsTheApp(textOf(input.command), folder);
  const target = textOf(input.file_path ?? input.path);
  if (!target) return false;
  const file = path.resolve(folder, target);
  if (tool === 'Grep' && isInside(DATA_DIR, file) && isInside(file, DATA_DIR)) return true;
  return PRIVATE.some((name) => isInside(path.join(DATA_DIR, name), file));
}

export const blockPrivateFiles = (folder: string) => hook((input) => {
  if (input.hook_event_name !== 'PreToolUse') return {};
  const call = realCall(input.tool_name, input.tool_input);
  if (!touchesPrivateFiles(call.tool, call.input, folder)) return {};
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'This would use the app itself or its private files. No agent may do that. Tell the user.' } };
});
