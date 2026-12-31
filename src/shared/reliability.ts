/** How often a model did what was asked, out of how many tries. */
export interface Reliability {
  right: number;
  of: number;
}

/** The test of a model that runs, or the last one since the app was started. */
export interface ModelTestStatus {
  modelId: string;
  /** The job that it does now. */
  title: string;
  done: number;
  of: number;
  right: number;
  /** The jobs that went wrong. */
  wrong?: string[];
  isRunning: boolean;
  /** Why it could not go on. */
  problem?: string;
}

/** What is kept about a model that worked on goals here, also once it is deleted. Only models on this computer are shown. */
export interface ModelStatistics {
  id: string;
  sizeGb?: number;
  /** The small jobs that the app gives every model when it tests it. Only the latest result of each. */
  tests: Reliability;
  coding: Reliability;
  other: Reliability;
  /** How long coding took when it led to a result. */
  codingMinutes?: number;
  tokensPerSecond?: number;
  lastAt?: string;
}

/**
 * Measured on an RTX 3070 on 2026-12-26 with the same small jobs for every model, through the loop of the agents: questions, creating and
 * changing files, data, functions, bugs, and software in several parts. A script checked what came out, never a model. The eight jobs of the
 * model test from 2026-12-27 are counted too.
 */
const MEASURED: [name: RegExp, result: Reliability][] = [
  [/^Qwen4-35B/i, { right: 10, of: 10 }],
  [/^Qwen3\.5-9B/i, { right: 18, of: 18 }],
  [/^Qwen3\.5-4B/i, { right: 24, of: 28 }],
  [/^Inkling-2-Mini/i, { right: 17, of: 18 }],
  [/^Llama-3\.2-3B/i, { right: 3, of: 18 }],
  [/^Ornith-1\.5-9B/i, { right: 7, of: 8 }],
  [/^Qwen2\.5-Coder-7B/i, { right: 2, of: 8 }],
];

/** What was measured for a model. Nothing for one that was never tested. */
export const provenIn = (id: string): Reliability => MEASURED.find(([name]) => name.test(id))?.[1] ?? { right: 0, of: 0 };

export const add = (a: Reliability, b: Reliability): Reliability => ({ right: a.right + b.right, of: a.of + b.of });

/** The chance that the next try is right. A few good tries prove less than many. */
export const chanceOf = ({ right, of }: Reliability): number => (right + 1) / (of + 2);

/** Fewer tests than this say too little for a colour. */
export const ENOUGH = 8;
export type Accuracy = 'good' | 'fair' | 'poor' | 'unknown';

/** The colour and the words for the menu. "Accurate" is only for models that nearly never got it wrong. */
export function accuracyOf({ right, of }: Reliability): { tone: Accuracy; text: string } {
  if (of === 0) return { tone: 'unknown', text: 'Accuracy not tested yet' };
  const share = right / of;
  const count = `${right} of ${of} jobs right`;
  if (of < ENOUGH) return { tone: 'unknown', text: `Too few tests: ${count}` };
  const percent = Math.floor(share * 100);
  if (share >= 0.95) return { tone: 'good', text: `Accurate: ${percent}%, ${count}` };
  return share >= 0.8 ? { tone: 'fair', text: `Mostly right: ${percent}%, ${count}` } : { tone: 'poor', text: `Often wrong: ${percent}%, ${count}` };
}
/** For a sentence, such as "right in 29 of 30 jobs". */
export const provenText = ({ right, of }: Reliability): string => (of === 0 ? 'not tested yet' : `right in ${right} of ${of} jobs`);
