import { randomUUID } from 'node:crypto';
import { query } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import type { Helper, HelperKind } from '../../shared/agents.js';
import { CONTEXT, type RunEvent } from '../../shared/types.js';
import { textOf } from '../../shared/textOf.js';
import { errorText } from '../../shared/errors.js';
import { agentOptions, relay, type Dependencies } from '../agent/agent.js';
import { PREFIX } from '../agent/moreTools.js';
import type { Run } from '../agent/run.js';
import { createTools, define, ok, type Tool } from '../agent/tools.js';
import type { AgentPolicy } from './policy.js';
import { helperPrompt } from './prompts.js';

const MAX_TURNS = 60;
const MAX_TASKS = 6;
const REPORT_CHARS = 6_000;

/** Lets at most `limit` tasks run at the same time. The others wait in line. */
export function takeTurns(limit: number): <T>(task: () => Promise<T>) => Promise<T> {
  let running = 0;
  const line: (() => void)[] = [];
  return async (task) => {
    if (running >= limit) await new Promise<void>((resolve) => line.push(resolve));
    else running++;
    try {
      return await task();
    } finally {
      // The place goes straight to the next in line, so nobody can slip in between.
      const next = line.shift();
      if (next) next();
      else running--;
    }
  };
}

export interface Team {
  chatId: string;
  folder: string;
  run: Run;
  deps: Dependencies;
  policy: AgentPolicy;
  /** How many may work at the same time. */
  limit: number;
  onOutside: (text: string, source: string) => string;
  onDecided: (who: string) => (tool: string, input: Record<string, unknown>, isAllowed: boolean) => void;
}

/** An equal part for every sub-agent, but never less than one needs to work. The main agent waits meanwhile and needs none. */
export const shareOf = (contextTokens: number, helpers: number): number => Math.max(CONTEXT.min, Math.floor(contextTokens / helpers));

/** Runs one sub-agent and returns its report. It starts knowing nothing but its task. */
async function work(team: Team, helper: Helper, task: string, show: () => void): Promise<string> {
  const { folder, policy } = team;
  const deps = { ...team.deps, llama: team.deps.helperLlama ?? team.deps.llama };
  let report = '';
  let problem: string | undefined;
  const run = team.run.helper(helper.title, (event: RunEvent) => {
    // Only what it says after its last action is the report.
    if (event.type === 'text') report += event.text;
    if (event.type === 'error') problem = event.message;
    if (event.type !== 'tool') return;
    report = '';
    helper.steps++;
    const input = event.call.input as Record<string, unknown>;
    helper.activity = `${event.call.name.replace(PREFIX, '').replace('_', ' ')} ${textOf(typeof input.file_path === 'string' ? input.file_path.split(/[\\/]/).slice(-2).join('/') : input.command ?? input.query ?? input.url ?? input.pattern)}`.trim().slice(0, 160);
    show();
  });
  const chat = { id: team.chatId, folder, messages: [] };
  const server = createTools({
    run, library: deps.library, chats: deps.chats, chatId: chat.id, messages: [], llama: deps.llama, onOutside: team.onOutside,
    switches: { read: () => ({ web: 'ask', files: 'ask', commands: 'ask' }), change: () => undefined },
    only: helper.kind === 'research' ? ['web_search', 'web_fetch'] : [],
  });
  const tools = helper.kind === 'research' ? [] : ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Bash'];
  const options = agentOptions(chat, run, deps, { systemPrompt: helperPrompt(helper.kind), tools, server, policy, maxTurns: MAX_TURNS, isKept: false, contextTokens: shareOf(deps.llama.contextTokens ?? CONTEXT.min, team.limit), onDecided: team.onDecided(helper.title) });
  try {
    await run.untilStopped(() => relay(query({ prompt: `${task}\n\n(The chosen folder is ${folder}.)`, options }), run, () => undefined));
  } finally {
    team.run.release(run);
  }
  if (problem !== undefined && !report.trim()) throw new Error(problem);
  return report.trim() || 'It ended without a report.';
}

const taskSchema = z.object({
  title: z.string().min(1).max(60).describe('Two to five words'),
  kind: z.enum(['research', 'code']),
  task: z.string().min(1).max(8_000).describe('Everything it needs to know, and what to report back'),
});

/** The tool with which the main agent hands out work. */
export function delegateTool(team: Team): Tool {
  const inTurn = takeTurns(team.limit);
  const start = async ({ title, kind, task }: { title: string; kind: HelperKind; task: string }): Promise<string> => {
    const helper: Helper = { id: randomUUID(), title, kind, state: 'waiting', steps: 0 };
    const show = () => team.run.emit({ type: 'helper', helper: { ...helper } });
    show();
    return inTurn(async () => {
      helper.state = 'working';
      show();
      try {
        helper.result = (await work(team, helper, task, show)).slice(0, REPORT_CHARS);
        helper.state = 'done';
      } catch (error) {
        helper.result = team.run.abort.signal.aborted ? 'Stopped.' : errorText(error);
        helper.state = 'failed';
      }
      helper.activity = undefined;
      show();
      return `## ${title} (${helper.state})\n${helper.result}`;
    });
  };
  return define(
    'delegate',
    'Give parts of the work to sub-agents and wait for their reports. "research" reads the web, "code" works with files and commands. They know nothing but their task.',
    { tasks: z.array(taskSchema).min(1).max(MAX_TASKS) },
    async ({ tasks }) => ok((await Promise.all(tasks.map(start))).join('\n\n')),
  );
}
