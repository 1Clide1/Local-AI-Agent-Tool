import { compactAtPercent } from '../../shared/types.js';

/** The Agent SDK summarises at "window - output limit - this margin". */
const SDK_MARGIN = 13_000;

export interface ContextPlan {
  compactAt: number;
  maxOutput: number;
  /** Longest result one tool may return, so a single file cannot overflow the window. */
  maxToolResult: number;
  /** Window size to report to the SDK so that it summarises at `compactAt`. */
  reportedWindow: number;
}

/** Splits the context window between the conversation, the next answer and tool results. */
export function planContext(contextTokens: number): ContextPlan {
  const compactAt = Math.floor((contextTokens * compactAtPercent(contextTokens)) / 100);
  const maxOutput = Math.min(8192, contextTokens / 8);
  const maxToolResult = Math.min(16_384, contextTokens / 8);
  return { compactAt, maxOutput, maxToolResult, reportedWindow: compactAt + maxOutput + SDK_MARGIN };
}
