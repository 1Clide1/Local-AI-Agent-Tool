import type { HookCallback, HookInput, HookJSONOutput } from '@anthropic-ai/claude-agent-sdk';

/** A hook of the Agent SDK that decides at once. The SDK expects a promise from every hook. */
export const hook = (decide: (input: HookInput) => HookJSONOutput): HookCallback => (input) => Promise.resolve(decide(input));
