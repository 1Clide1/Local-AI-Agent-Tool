import type { HookCallback } from '@anthropic-ai/claude-agent-sdk';
import { textOf } from '../../shared/textOf.js';
import { hook } from './hook.js';

const PICTURE = /\.(?:png|jpe?g|gif|webp|bmp|heic|avif)$/i;

/** A model without eyes that opens a picture gets nothing but an error from its engine, and the whole answer breaks off. */
export const noBlindRead = (canSee: () => boolean): HookCallback =>
  hook((input) => {
    if (input.hook_event_name !== 'PreToolUse' || input.tool_name !== 'Read' || canSee()) return {};
    if (!PICTURE.test(textOf((input.tool_input as { file_path?: unknown }).file_path))) return {};
    return {
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: 'You cannot see pictures. If the user wants to know what is on it, ask them to attach it to a message: then another model of this app looks at it for you. For its size or type, use a command.',
      },
    };
  });
