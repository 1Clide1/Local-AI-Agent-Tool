import path from 'node:path';
import { z } from 'zod';
import { isInside } from '../agent/guardrails.js';
import { MODEL_ALIAS } from '../config.js';
import type { LlamaServer } from '../llama/llamaServer.js';

const TIMEOUT_MS = 60_000;
const MOST_PARTS = 6;
const partSchema = z.object({ title: z.string().min(1).max(60), files: z.array(z.string().min(1).max(200)).max(12), task: z.string().min(1).max(3_000) });
const planSchema = z.object({ parts: z.array(partSchema).max(MOST_PARTS) });
export type Part = z.infer<typeof partSchema>;
const replySchema = z.object({ choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1) });

const RULES = `You plan work for a team of programmers that work at the same time. Split the goal into parts only if there are two or more that create different files and do not need each other's result. A test belongs to the part that it tests. Small things that belong together stay one part. If it cannot be split like that, return exactly one part.
Every part: "title" in two to five words, "files" with every file that it creates or changes, "task" with everything that somebody who knows nothing else needs: names, behaviour, exports, examples from the goal, and that the result has to be run and checked.`;

const NAMES_A_FILE = /\b[\w-]+\.(?:[cm]?[jt]sx?|py|html?|css|json|md|sh|java|go|rs|c|cpp|cs|php|rb|sql|vue)\b/gi;
/** Worth asking for a plan: several files, or words for several parts of software. Everything else starts without waiting. */
export function mayHaveParts(goal: string): boolean {
  const files = new Set((goal.match(NAMES_A_FILE) ?? []).map((name) => name.toLowerCase()));
  return files.size > 1 || /\b(modules|components|pages|scripts|services|classes|files|apps|parts|games|tools|libraries)\b/i.test(goal) || /\b(app|website|game|program|project)\b[\s\S]*\b(with|and)\b/i.test(goal);
}

/** Only parts that can never get in each other's way: each has files of its own, inside the folder. */
export function safeParts(parts: Part[], folder: string): Part[] {
  const taken = new Set<string>();
  for (const { files } of parts) {
    if (files.length === 0) return [];
    for (const file of files) {
      const full = path.resolve(folder, file);
      if (!isInside(folder, full) || taken.has(full.toLowerCase())) return [];
      taken.add(full.toLowerCase());
    }
  }
  return parts.length > 1 ? parts : [];
}

const MADE_BY_A_MODEL = /\.(?:png|jpe?g|webp|gif|webm|mp4|mov)$/i;
/** Only the main agent can use the models for pictures and videos, so it keeps these parts. A sub-agent would try to draw with a program. */
export function withoutMedia(parts: Part[]): Part[] {
  const rest = parts.filter(({ files }) => !files.some((file) => MADE_BY_A_MODEL.test(file)));
  return rest.length > 1 ? rest : [];
}

/** The long coding session always splits the same way, so a model does not have to invent the plan. */
export const PACMAN_PARTS: Part[] = [
  { title: 'Game rules', files: ['src/game.ts', 'src/game.test.ts'], task: 'Write the Pac-Man rules in src/game.ts: moving, eating a pellet, meeting a ghost. Write unit tests in src/game.test.ts that npm test can run without a screen. Export the functions the page and the tests need.' },
  { title: 'High score server', files: ['src/server.ts', 'package.json', 'tsconfig.json'], task: 'Write a TypeScript server in src/server.ts that listens and keeps the high scores. Fill package.json so npm test runs the unit tests and the server can start. Use TypeScript.' },
  { title: 'Three.js page', files: ['src/client.ts', 'public/index.html', 'public/style.css', 'README.md'], task: 'Draw the Pac-Man game with Three.js in src/client.ts. The page is public/index.html. Write README.md with how to start the server and how to run the tests.' },
];

export const isPacmanGoal = (goal: string): boolean => /Pac-Man clone/i.test(goal);

/** Splits a goal for sub-agents. Small models forget to do this by themselves. Empty if one agent should do it alone. */
export async function planParts(llama: Pick<LlamaServer, 'url' | 'apiKey'>, goal: string, folder: string, names: string[], signal: AbortSignal): Promise<Part[]> {
  const response = await fetch(`${llama.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${llama.apiKey}` },
    body: JSON.stringify({
      model: MODEL_ALIAS, temperature: 0.1, max_tokens: 1_600, reasoning_effort: 'off',
      messages: [{ role: 'system', content: RULES }, { role: 'user', content: `The goal:\n${goal}\n\nIn the folder now: ${names.slice(0, 40).join(', ') || 'nothing'}` }],
      response_format: { type: 'json_schema', json_schema: { name: 'plan', strict: true, schema: z.toJSONSchema(planSchema) } },
    }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
  });
  if (!response.ok) throw new Error(`No plan (${response.status})`);
  const content = replySchema.parse(await response.json()).choices[0]?.message.content ?? '';
  return withoutMedia(safeParts(planSchema.parse(JSON.parse(content)).parts, folder));
}
