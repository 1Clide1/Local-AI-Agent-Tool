import type { HookCallback } from '@anthropic-ai/claude-agent-sdk';
import { hook } from './hook.js';
import { realCall } from './moreTools.js';

/** After these, the same call can have another result. */
const CHANGES_THINGS = new Set(['Write', 'Edit', 'Bash']);

/** Small models sometimes make the same call again and again. The result is still in the chat, so a repeat is refused. Use one per answer. */
export function noRepeats(): HookCallback {
  const done = new Set<string>();
  return hook((input) => {
    if (input.hook_event_name !== 'PreToolUse') return {};
    const call = realCall(input.tool_name, input.tool_input);
    if (CHANGES_THINGS.has(call.tool)) {
      done.clear();
      return {};
    }
    const key = JSON.stringify(call);
    if (!done.has(key)) {
      done.add(key);
      return {};
    }
    const permissionDecisionReason = 'You already made exactly this call, and its result is above. Do not repeat it. Answer the user now with what you have.';
    return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason } };
  });
}
