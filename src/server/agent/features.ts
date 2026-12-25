import type { HookCallback } from '@anthropic-ai/claude-agent-sdk';
import type { Feature, Settings } from '../../shared/types.js';
import { realCall } from './moreTools.js';
import { textOf } from '../../shared/textOf.js';
import { hook } from './hook.js';

export const FEATURE_NAMES: Record<Feature, string> = {
  web: 'Web access',
  files: 'Creating and editing files',
  commands: 'Running commands',
};

/** Reads and changes the user's feature switches. */
export interface Switches {
  read: () => Settings['features'];
  change: (change: Partial<Settings['features']>) => void;
}

const WEB_TOOL = /^mcp__harness__(web_|image_|model_(search|download))/;
const WEB_COMMAND = /\b(curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod|start-bitstransfer)\b/i;

/** The features a tool call needs. */
export function featuresOf(tool: string, input: unknown): Feature[] {
  if (WEB_TOOL.test(tool)) return ['web'];
  if (tool === 'Write' || tool === 'Edit') return ['files'];
  if (tool !== 'Bash') return [];
  const command = textOf((input as { command?: unknown } | undefined)?.command);
  return WEB_COMMAND.test(command) ? ['commands', 'web'] : ['commands'];
}

/** Refuses tools whose feature is off. A hook sees every tool call, including those that never ask. */
export function blockTurnedOff(switches: Switches): HookCallback {
  return hook((input) => {
    if (input.hook_event_name !== 'PreToolUse') return {};
    const current = switches.read();
    const call = realCall(input.tool_name, input.tool_input);
    const off = featuresOf(call.tool, call.input).find((f) => current[f] === 'off');
    if (!off) return {};
    return {
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason:
          `The user turned this feature off: ${FEATURE_NAMES[off]}. Do not look for a way around it. ` +
          `Only if their latest message clearly asks for it, call change_feature with feature "${off}" and on true, which asks them. ` +
          'Otherwise continue without it and say that it is off.',
      },
    };
  });
}
