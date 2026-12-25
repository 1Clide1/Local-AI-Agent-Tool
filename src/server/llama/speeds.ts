import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '../config.js';

const FILE = path.join(DATA_DIR, 'speeds.json');
/** The engine writes this after every answer. The line for reading starts with "prompt eval time". */
const LINE = /(?<!prompt )eval time =\s*[\d.]+ ms \/\s*(\d+) tokens \(\s*[\d.]+ ms per token,\s*([\d.]+) tokens per second\)/g;
/** Shorter answers say little about the speed. */
const MIN_TOKENS = 60;

/** Finds in the engine's log how many tokens per second it wrote in the latest answer that was long enough. */
export function speedIn(log: string): number | undefined {
  const last = [...log.matchAll(LINE)].filter(([, tokens]) => Number(tokens) >= MIN_TOKENS).at(-1);
  return last ? Math.round(Number(last[2])) : undefined;
}

let known: Record<string, number> | undefined;

function readAll(file: string): Record<string, number> {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Record<string, number>;
  } catch {
    return {}; // nothing was measured yet
  }
}

export const measuredSpeed = (id: string): number | undefined => (known ??= readAll(FILE))[id];

/**
 * What to remember after an answer. Agents that work at the same time share the speed, and other programs slow it down, so a lower
 * number changes little. It still sinks in time if the model really got slower.
 */
export const blend = (before: number | undefined, now: number): number => (before === undefined ? now : Math.round(now >= before ? (before + now) / 2 : before * 0.97 + now * 0.03));

/** Keeps the speed of a model on this computer. */
export function rememberSpeed(id: string, tokensPerSecond: number): void {
  const all = (known ??= readAll(FILE));
  const before = all[id];
  const next = blend(before, tokensPerSecond);
  if (next === before) return;
  all[id] = next;
  mkdirSync(path.dirname(FILE), { recursive: true });
  writeFileSync(FILE, JSON.stringify(all));
}
