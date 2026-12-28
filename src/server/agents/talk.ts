import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import type { Chat, ChatMessage } from '../../shared/types.js';
import { UNDERSTANDING } from '../../shared/understanding.js';
import { textOf } from '../../shared/textOf.js';
import { workDone } from '../agent/recall.js';
import { isInside } from '../agent/guardrails.js';
import { MODEL_ALIAS } from '../config.js';
import type { LlamaServer } from '../llama/llamaServer.js';

/** The engine as the short questions need it. */
export type Asked = Pick<LlamaServer, 'url' | 'apiKey'> & Partial<Pick<LlamaServer, 'aside'>>;

const MOST_NAMES = 40;
const LATEST_STEPS = 12;
const TIMEOUT_MS = 60_000;
const replySchema = z.object({ choices: z.array(z.object({ message: z.object({ content: z.string().nullish() }) })).min(1) });

const RULES = `Write to the user, always in English, in 2 to 4 short and simple sentences. No lists, no headings, no code. Only say what is in the facts below. Never claim that something is done that the steps do not show.`;
const OPENING = `You are the main agent of a team that is about to work on a goal of the user. ${RULES} ${UNDERSTANDING} Say the result that they want in your own words, name the folder that you work in, and say what you do first. You can work with files, run programs, search the web, and answer from what you know. So never say that something is impossible or missing. If it is a question that you can answer from what you know, only say that you answer it.`;
const ANSWER = `You are the main agent of a team that is working on a goal of the user. The user said something meanwhile. ${RULES} Answer exactly that. If it is a wish or a correction, say that you will do it next.`;

/** What is in a folder, for a first look. Files that only programs need are left out. */
export async function namesIn(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
  return entries.filter(({ name }) => !name.startsWith('.') && name !== 'node_modules').map((entry) => (entry.isDirectory() ? `${entry.name}/` : entry.name));
}

/** The goal is about something that exists already. In an empty folder, an agent would make something up. */
export const needsExisting = (goal: string): boolean =>
  /\b(re-?writ(e|ten)|re-?factor|migrate|existing|(fix|debug|improve|upgrade|convert) (the|my|this|our) (\S+ ){0,3}?(app|project|code|repo|website|tests?|bugs?|folder)|there(?:'s| is) (a|an|my) (folder|project|app|repo)|my (app|project|code|repo|website|folder))\b/i.test(goal);

/** Files that the agents wrote, relative to the folder. */
export function filesOf(messages: ChatMessage[], folder: string): string[] {
  const calls = messages.flatMap(({ parts }) => parts).flatMap((part) => (part.type === 'tool' && (part.call.name === 'Write' || part.call.name === 'Edit') && part.call.result !== undefined && !part.call.isError ? [textOf((part.call.input as { file_path?: unknown }).file_path)] : []));
  return [...new Set(calls.filter(Boolean).map((file) => (isInside(folder, path.resolve(folder, file)) ? path.relative(folder, path.resolve(folder, file)).replaceAll('\\', '/') : path.resolve(folder, file))))];
}

/** Without a model at hand. They change, so that it does not sound like a machine. */
const ASKS = ['What would you like next?', 'What should we do with it now?', 'Where do we go from here?', 'Anything you want to change, or shall we start something new?', 'What is next on your list?'];

const NEXT = `You are the main agent. You just finished a request of the user, or need to know something for it, and now you want to find out whether there is more that you can do. Ask exactly that in one short, natural question in the language of the user, with a twist that grows out of what was just said and done. Think about why the user wanted this, and what usually follows from it. You offer and the user decides, so it sounds like "Shall I ...?" or "Do you want ...?", and never like an order to you, such as "Can you ...?". Only offer something plain that makes sense with this very result: change it, extend it, check it, explain it or build on it, with files, programs or the web. Without a really good idea, just ask in a friendly way what comes next. At most 25 words. No greeting, no praise, no list, and do not repeat the result.`;
const MOST_ASKED = 5;
/** The questions at the end of earlier answers. */
const askedBefore = (messages: ChatMessage[]): string[] =>
  messages.flatMap(({ role, parts }) => (role === 'assistant' ? parts.flatMap((part) => (part.type === 'text' && part.text.trim().endsWith('?') ? [part.text.trim().split('\n').at(-1) ?? ''] : [])) : [])).slice(-MOST_ASKED);

/** Every end is a beginning: asks for the next request in a way that fits the last one, and never twice in the same way. */
export async function followUp(llama: Asked, { goal, note, messages }: { goal: string; note?: string; messages: ChatMessage[] }, signal: AbortSignal, usual?: string): Promise<string> {
  const before = askedBefore(messages);
  const facts = `${earlier(messages)}The request: ${goal.slice(0, 600)}\nThe result: ${(note ?? '').slice(0, 1_200)}${before.length > 0 ? `\n\nYou asked these before. The purpose stays the same, but say it in another way:\n${before.join('\n')}` : ''}`;
  for (let tries = 0; tries < 2; tries++) {
    const text = await ask(llama, NEXT, facts, signal, 0.5).catch(() => '');
    const line = text.replace(/^["'\s]+|["'\s]+$/g, '').split('\n')[0] ?? '';
    if (line.includes('?') && line.length <= 240 && !/^(now,? )?(can|could|would) you\b/i.test(line) && !before.includes(line)) return line;
  }
  return [usual, ...ASKS].find((text) => text !== undefined && !before.includes(text)) ?? 'What would you like next?';
}

/** One line for the end of a job: which files, and where. */
export function filesLine(messages: ChatMessage[], folder: string, changed: string[] = []): string {
  // Commands and sub-agents change files too, so the comparison with the copy from before counts as well.
  const files = [...new Set([...filesOf(messages, folder), ...changed])];
  if (files.length === 0) return `Folder: ${folder}. No files were written.`;
  return `Files written in ${folder}: ${files.slice(0, 12).join(', ')}${files.length > 12 ? ` and ${files.length - 12} more` : ''}.`;
}

function stepsOf(messages: ChatMessage[]): string {
  const calls = messages.flatMap(({ parts }) => parts).flatMap((part) => (part.type === 'tool' ? [part.call] : []));
  return calls.slice(-LATEST_STEPS).map(({ name, input, isError }) => `- ${name.replace('mcp__harness__', '')} ${textOf(input).replace(/\s+/g, ' ').slice(0, 140)}${isError ? ' (failed)' : ''}`).join('\n') || '- nothing yet';
}

/** For a model that takes over a goal: why the one before got stuck, what it did last, and which files and commands are there already. */
export const takeOver = (reason: string, messages: ChatMessage[]): string =>
  `Another model worked on this goal and got stuck. Why: ${reason.slice(0, 800)}\nIts latest steps:\n${stepsOf(messages)}${workDone(messages)}\n\nDo not start from nothing, and do not repeat these steps. First look at the files that are there and run them once, then go on in another way.`;

const EXPLAIN = 'The user has to allow or refuse something on their computer, and first asks you about it. Answer in English, in 2 to 4 short and simple sentences for somebody who does not program: what it does, why it is needed for the goal, and what stays on the computer or could go wrong. Be honest. Do not tell them what to choose, and do not say that it was already done.';
/** Explains what a question is about, while it stays open. Only with what is needed for it, so that also a slow model answers soon. */
export const explainQuestion = (llama: Asked, { goal, title, body, warning, asked }: { goal: string; title: string; body: string; warning?: string; asked: string }, signal: AbortSignal): Promise<string> =>
  ask(llama, EXPLAIN, `Goal:\n${goal.slice(0, 600)}\n\n${title}\n${body.slice(0, 1_500)}${warning ? `\nWarning of the app: ${warning}` : ''}\n\nThe user asks:\n${asked}`, signal);

interface Facts {
  goal: string;
  folder: string;
  messages: ChatMessage[];
}

const ask = (llama: Asked, instructions: string, facts: string, signal: AbortSignal, temperature?: number): Promise<string> => {
  const question = () => askNow(llama, instructions, facts, signal, temperature);
  return llama.aside ? llama.aside(question) : question();
};

async function askNow(llama: Asked, instructions: string, facts: string, signal: AbortSignal, temperature = 0.2): Promise<string> {
  const response = await fetch(`${llama.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${llama.apiKey}` },
    body: JSON.stringify({ model: MODEL_ALIAS, temperature, max_tokens: 220, reasoning_effort: 'off', messages: [{ role: 'system', content: instructions }, { role: 'user', content: facts }] }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
  });
  if (!response.ok) throw new Error(`No answer (${response.status})`);
  return replySchema.parse(await response.json()).choices[0]?.message.content?.trim() ?? '';
}

/** The result and the question at the end stay in the conversation when the next request comes. */
export function keepAnswer({ messages, mission }: Chat): void {
  const last = messages.at(-1);
  if (!mission || last?.role !== 'assistant' || (mission.state !== 'done' && mission.state !== 'needs-you')) return;
  const text = [mission.isSaid ? undefined : mission.note, mission.explained, mission.followUp].filter(Boolean).join('\n\n');
  if (text) last.parts.push({ type: 'text', text, isAnswer: true });
  mission.followUp = undefined;
}

/** What was said before, for requests such as "the same, but shorter". */
function earlier(messages: ChatMessage[]): string {
  const lines = messages.flatMap(({ role, parts }) => {
    const text = parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join(' ').replace(/\s+/g, ' ').trim();
    return text ? [`${role === 'user' ? 'User' : 'You'}: ${text.slice(0, 500)}`] : [];
  });
  return lines.length > 0 ? `Said before:\n${lines.slice(-6).join('\n')}\n\n` : '';
}

/** What the agent understood and what it does first. The user gets it before any work starts. */
export async function opening(llama: Asked, { goal, folder, messages }: Facts, signal: AbortSignal): Promise<string> {
  const names = await namesIn(folder);
  const fallback = `I work on this in ${folder}.`;
  const text = await ask(llama, OPENING, `${earlier(messages)}Goal of the user now:\n${goal}\n\nFolder: ${folder}\nIn it: ${names.length > 0 ? names.slice(0, MOST_NAMES).join(', ') : 'nothing, it is empty'}`, signal).catch(() => '');
  // It would keep the agents from even trying.
  return text && !/\b(can(?:no|')t|cannot|unable|not able|no access)\b/i.test(text) ? text : fallback;
}

/** An answer right away to what the user says while the agents work. */
export async function answerMeanwhile(llama: Asked, said: string, { goal, folder, messages }: Facts, signal: AbortSignal): Promise<string> {
  const files = filesOf(messages, folder);
  const facts = `Goal of the user:\n${goal}\n\nFolder that you work in: ${folder}\nFiles written so far: ${files.join(', ') || 'none'}\nLatest steps:\n${stepsOf(messages)}\n\nThe user says now:\n${said}`;
  const text = await ask(llama, ANSWER, facts, signal).catch(() => '');
  return text || `I got it. I work in ${folder}, and I take this into account in my next step.`;
}
