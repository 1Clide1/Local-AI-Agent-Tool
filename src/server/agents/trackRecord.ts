import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { add, provenIn, type Reliability } from '../../shared/reliability.js';
import { DATA_DIR } from '../config.js';

const FILE = path.join(DATA_DIR, 'track-record.json');
const recordSchema = z.record(z.string(), z.object({ right: z.number(), of: z.number() }));

let known: Record<string, Reliability> | undefined;
function readAll(): Record<string, Reliability> {
  try {
    return recordSchema.parse(JSON.parse(readFileSync(FILE, 'utf8')));
  } catch {
    return {}; // no goal has ended yet
  }
}

/** What was measured before, and how the model did with the goals on this computer. */
export const reliabilityOf = (id: string): Reliability => add(provenIn(id), (known ??= readAll())[id] ?? { right: 0, of: 0 });

/** Remembers whether a model reached a goal. Work that the user stopped says nothing about it. */
export function rememberResult(id: string, isRight: boolean): void {
  const all = (known ??= readAll());
  all[id] = add(all[id] ?? { right: 0, of: 0 }, { right: isRight ? 1 : 0, of: 1 });
  mkdirSync(path.dirname(FILE), { recursive: true });
  writeFileSync(FILE, JSON.stringify(all));
}
