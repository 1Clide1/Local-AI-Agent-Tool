import type { HookCallback } from '@anthropic-ai/claude-agent-sdk';
import path from 'node:path';
import { isInside } from './guardrails.js';
import { hook } from './hook.js';
import { PREFIX, realCall } from './moreTools.js';
import { textOf } from '../../shared/textOf.js';

const LOOK = 'You already made exactly this call, and its result is above. Do not repeat it. Answer the user now with what you have.';
const CHANGE = 'You just did exactly this, and nothing changed since then. Doing it again does not help. Go on with the next step: run or check the result, or change something else.';

const MAX_RUNS = 2;
const CIRCLE = 'You are going in circles: you ran this command twice already, and no file was changed since then. Commands already start in the chosen folder, so use file names without a path, such as "node name.js". If the goal is reached, report it.';
const WEB = `Do not use commands for the web. Use the tool ${PREFIX}web_search with a query, or ${PREFIX}web_fetch with a url.`;
const OTHER_WEBSITE = /\b(curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b(?![\s\S]*(localhost|127\.0\.0\.1))/i;

const refuse = (permissionDecisionReason: string) => ({ hookSpecificOutput: { hookEventName: 'PreToolUse' as const, permissionDecision: 'deny' as const, permissionDecisionReason } });

/** Prices change by themselves, and work can be handed out twice. */
const ALWAYS_NEW = new Set([`${PREFIX}delegate`, `${PREFIX}report`]);
/** After these, the same call can have another result. */
const CHANGES_THINGS = new Set(['Write', 'Edit', 'Bash']);

/**
 * Small models sometimes make the same call again and again. The result is still in the chat, so a repeat is refused. Use one per answer. With
 * `folder`, files outside it are refused as well, because small models mix up long paths.
 */
export function noRepeats(folder?: string): HookCallback {
  const done = new Set<string>();
  /** The latest change, if nothing else was changed after it. */
  let lastChange: string | undefined;
  /** How often each command ran since a file was changed, to notice someone going in circles. */
  const runs = new Map<string, number>();
  return hook((input) => {
    if (input.hook_event_name !== 'PreToolUse') return {};
    const call = realCall(input.tool_name, input.tool_input);
    if (ALWAYS_NEW.has(call.tool)) return {};
    const key = JSON.stringify(call.tool === 'Bash' ? { tool: call.tool, command: call.input.command } : call);
    if (CHANGES_THINGS.has(call.tool)) {
      // Small models fetch websites with commands and then fight with the raw page.
      if (call.tool === 'Bash' && OTHER_WEBSITE.test(textOf(call.input.command))) return refuse(WEB);
      if (key === lastChange) return refuse(CHANGE);
      const file = call.tool === 'Bash' ? '' : textOf(call.input.file_path);
      if (folder && file && !isInside(folder, file)) return refuse(`This is outside the chosen folder. Use this path: ${path.join(folder, path.win32.basename(file))}`);
      if (call.tool === 'Bash') {
        const count = (runs.get(key) ?? 0) + 1;
        if (count > MAX_RUNS) return refuse(CIRCLE);
        runs.set(key, count);
      } else runs.clear();
      lastChange = key;
      done.clear();
      return {};
    }
    if (!done.has(key)) {
      done.add(key);
      return {};
    }
    return refuse(LOOK);
  });
}
