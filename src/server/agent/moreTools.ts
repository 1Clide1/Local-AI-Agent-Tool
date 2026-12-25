import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { DATA_DIR } from '../config.js';
import { replaceFile } from '../replaceFile.js';

export const PREFIX = 'mcp__harness__';
/** One tool that stands for all the tools that are seldom used. Its short list costs a weak computer far less reading. */
export const MORE_TOOLS = 'more_tools';

const bundledCall = z.object({ name: z.string(), input: z.unknown() });
const inputSchema = z.record(z.string(), z.unknown());

/** Small models sometimes write the input as text instead of as fields. */
function readInput(input: unknown): Record<string, unknown> {
  try {
    return inputSchema.parse(typeof input === 'string' ? JSON.parse(input) : input);
  } catch {
    return {};
  }
}

/**
 * The tool that a call really uses. Every permission check must look at this one, or a tool could hide behind `more_tools`.
 */
export function realCall(tool: string, input: unknown): { tool: string; input: Record<string, unknown> } {
  if (tool !== PREFIX + MORE_TOOLS) return { tool, input: readInput(input) };
  const call = bundledCall.safeParse(input);
  return call.success ? { tool: PREFIX + call.data.name, input: readInput(call.data.input) } : { tool, input: readInput(input) };
}

const MAX_REMEMBERED = 200;
/** A tool has to be used this often before it gets a place of its own. */
const MIN_USES = 3;

/** How much more another tool must be used to replace a favourite. */
const CLEARLY_MORE = 2;

const savedUse = z.object({ recent: z.array(z.string()), favourites: z.array(z.string()) });

/** Remembers which tools were used last, so that the most used ones can be offered directly. */
export class ToolUse {
  private saved: z.infer<typeof savedUse>;

  constructor(private readonly file = path.join(DATA_DIR, 'tool-use.json')) {
    try {
      this.saved = savedUse.parse(JSON.parse(readFileSync(file, 'utf8')));
    } catch {
      this.saved = { recent: [], favourites: [] }; // nothing yet
    }
  }

  async note(tool: string): Promise<void> {
    this.saved.recent = [...this.saved.recent, tool.replace(PREFIX, '')].slice(-MAX_REMEMBERED);
    await this.save();
  }

  /**
   * The most used of these tools, at most `count`. Every change makes the model read all tools again, which takes a laptop
   * most of a minute, so a favourite stays until another tool is used clearly more.
   */
  async favourites(tools: string[], count: number): Promise<string[]> {
    const uses = (tool: string) => this.saved.recent.filter((t) => t === tool).length;
    const weight = (tool: string) => uses(tool) * (this.saved.favourites.includes(tool) ? CLEARLY_MORE : 1);
    const chosen = tools.filter((tool) => uses(tool) >= MIN_USES).sort((a, b) => weight(b) - weight(a)).slice(0, count);
    this.saved.favourites = chosen;
    await this.save();
    return chosen;
  }

  private async save(): Promise<void> {
    await mkdir(path.dirname(this.file), { recursive: true });
    await replaceFile(this.file, JSON.stringify(this.saved));
  }
}
