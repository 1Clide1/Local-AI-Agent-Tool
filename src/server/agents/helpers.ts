import { randomUUID } from 'node:crypto';
import os from 'node:os';
import { z } from 'zod';
import { LEAST_HELPER, type Helper } from '../../shared/agents.js';
import { ramToLeave } from '../../shared/load.js';
import { CONTEXT, type RunEvent } from '../../shared/types.js';
import { textOf } from '../../shared/textOf.js';
import { errorText } from '../../shared/errors.js';
import { loadSettings } from '../config.js';
import { agentOptions, ask, type Dependencies, relay } from '../agent/agent.js';
import { PREFIX } from '../agent/moreTools.js';
import type { Run } from '../agent/run.js';
import { createTools, define, ok, type Tool } from '../agent/tools.js';
import type { AgentPolicy } from './policy.js';
import type { Breather } from './breather.js';
import { helperPrompt } from './prompts.js';
import { programsHere } from './programs.js';
import { LEAD, TeamBoard } from './teamBoard.js';
import { activeSkills } from '../agent/skills.js';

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

const RAM_LOOK_MS = 2_000;
const limitGb = (): number => ramToLeave(os.totalmem() / 1024 ** 3, loadSettings().limitsPower);
const hasFreeRam = (): boolean => os.freemem() / 1024 ** 3 >= limitGb();

export interface Team {
  chatId: string;
  folder: string;
  run: Run;
  deps: Dependencies;
  policy: AgentPolicy;
  /** Shared by all, so that they rest at the same time. */
  breather?: Breather;
  /** How many may work at the same time. */
  limit: number;
  /** Tokens that the conversation of the main agent takes right now. */
  mainTokens?: () => number;
  onOutside: (text: string, source: string) => string;
  /** A browser tab for a sub-agent that looks something up. Missing where there is no browser. */
  browse?: (run: Run) => { tools: Tool[]; close: () => Promise<void> };
  onDecided: (who: string) => (tool: string, input: Record<string, unknown>, isAllowed: boolean) => void;
}

/** What a sub-agent gets if there is room for it. With more of them, each manages with a little less. */
const GOOD_HELPER = 16_384;
/** What the main agent adds to its conversation while others work. */
const GROWTH = 4_096;
/**
 * The agents share the memory for conversations. The main agent works the longest and reads whole projects, so it may use everything apart
 * from the part of one sub-agent. How many sub-agents work at the same time depends on what it really uses: see `fits`.
 */
export function sharesOf(contextTokens: number, helpers: number): { main: number; helper: number } {
  const helper = Math.max(LEAST_HELPER, Math.min(GOOD_HELPER * 2, Math.floor(contextTokens / 2 / helpers)));
  return { main: contextTokens - Math.min(helper, GOOD_HELPER), helper };
}

/** Whether one more sub-agent has room next to the main agent, which goes on writing a little, and those who work already. */
export const fits = (contextTokens: number, mainTokens: number, working: number, helpers: number): boolean =>
  Math.min(mainTokens + GROWTH, contextTokens) + (working + 1) * sharesOf(contextTokens, helpers).helper <= contextTokens;

const CIRCLED = 'It did the same step again and again, so the app stopped it. Look at what is there, and do this part yourself in another way.';
class Circled extends Error {
  constructor() {
    super(CIRCLED);
  }
}

/** Runs one sub-agent and returns its report. It starts knowing nothing but its task. */
async function work(team: Team, board: TeamBoard, helper: Helper, task: string, show: () => void, onRun: (run: Run) => void): Promise<string> {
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
  onRun(run);
  const programs = helper.kind === 'code' ? await programsHere() : '';
  const tab = helper.kind === 'research' ? team.browse?.(run) : undefined;
  const chat = { id: team.chatId, folder, messages: [] };
  const server = createTools({
    run, library: deps.library, chats: deps.chats, chatId: chat.id, messages: [], llama: deps.llama, onOutside: team.onOutside,
    switches: { read: () => ({ web: 'ask', files: 'ask', commands: 'ask' }), change: () => undefined },
    only: helper.kind === 'research' ? ['web_search', 'web_fetch'] : [], ...(tab ? { extra: tab.tools } : {}),
  });
  const skills = helper.kind === 'research' ? undefined : activeSkills(deps.settings.skills, ['text']);
  const tools = helper.kind === 'research' ? [] : ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Bash', ...(skills?.ids.length ? ['Skill'] : [])];

  const options = agentOptions(chat, run, deps, { systemPrompt: helperPrompt(helper.kind, tab !== undefined), tools, server, policy, maxTurns: MAX_TURNS, isKept: false, skills, ...(team.breather ? { breathe: team.breather.hook(run.abort.signal) } : {}), team: { guard: board.guard(helper.id), tell: board.tell(helper.id) }, contextTokens: sharesOf(deps.llama.contextTokens ?? CONTEXT.min, team.limit).helper, onDecided: team.onDecided(helper.title), onStuck: () => {
    if (run.abort.signal.aborted) return;
    problem = CIRCLED;
    run.abort.abort();
  } });
  try {
    await run.untilStopped(() => relay(ask(`${task}\n\n(The chosen folder is ${folder}. ${programs})${board.about(helper.id)}`, options), run, () => undefined, undefined, undefined, deps.llama));
  } catch (error) {
    if (problem === CIRCLED) throw new Circled();
    throw error;
  } finally {
    await tab?.close();
    team.run.release(run);
  }
  if (problem !== undefined && !report.trim()) throw new Error(problem);
  return report.trim() || 'It ended without a report.';
}

const taskSchema = z.object({
  title: z.string().min(1).max(60).describe('Two to five words'),
  kind: z.enum(['research', 'code']),
  task: z.string().min(1).max(8_000).describe('Everything it needs to know, and what to report back'),
  files: z.array(z.string().max(300)).max(30).optional().describe('Files that only this one creates or changes'),
  after: z.array(z.string().max(60)).max(MAX_TASKS).optional().describe('Titles of tasks above that must be finished first'),
});
type Task = z.infer<typeof taskSchema>;

interface Member {
  helper: Helper;
  done: Promise<string>;
  /** Set while it works. */
  run?: Run;
  /** The main agent has read its report. */
  isRead: boolean;
}

const nameOf = (title: string): string => title.trim().toLowerCase();

/**
 * The main agent as the leader of its sub-agents: it hands out work, goes on with its own part or waits, looks how far everybody is,
 * corrects them while they work, and stops them. One team lasts for the whole mission, so later sub-agents know the earlier ones.
 */
export class TeamLead {
  private readonly members: Member[] = [];
  private readonly inTurn: ReturnType<typeof takeTurns>;
  private toldAboutRam = false;
  /** Those who wait for RAM, in the order in which they came. */
  private readonly ramLine: Helper[] = [];

  constructor(private readonly team: Team, private readonly doWork: typeof work = work, readonly board = new TeamBoard(team.folder), private readonly hasRoom = hasFreeRam, private readonly lookMs = RAM_LOOK_MS) {
    board.join(LEAD, 'Main agent', 'Leads the team');
    this.inTurn = takeTurns(team.limit);
  }

  /** Those who have not finished yet. */
  get busy(): Helper[] {
    return this.members.filter(({ helper }) => helper.state === 'waiting' || helper.state === 'working').map(({ helper }) => helper);
  }

  /** Starts everybody who can start. Returns at once. */
  hand(tasks: Task[]): void {
    const ids = tasks.map(({ title, task, files }) => {
      const id = randomUUID();
      this.board.join(id, title, task, files);
      return id;
    });
    for (const [i, task] of tasks.entries()) {
      // Only those who are already here count, so that two can never wait for each other.
      const first = this.members.filter(({ helper }) => task.after?.some((title) => nameOf(title) === nameOf(helper.title)));
      this.members.push(this.start(task, ids[i] ?? randomUUID(), first.map(({ done }) => done)));
    }
  }

  private start({ title, kind, task }: Task, id: string, first: Promise<unknown>[]): Member {
    const helper: Helper = { id, title, kind, state: 'waiting', steps: 0 };
    const show = () => this.team.run.emit({ type: 'helper', helper: { ...helper } });
    show();
    const member: Member = { helper, isRead: false, done: Promise.resolve('') };
    const isStopped = () => helper.state === 'failed';
    member.done = Promise.all(first).then(() => this.inTurn(async () => {
      await this.waitForRam(helper);
      if (!isStopped()) {
        helper.state = 'working';
        show();
        try {
          helper.result = (await this.doWork(this.team, this.board, helper, task, show, (run) => (member.run = run))).slice(0, REPORT_CHARS);
          helper.state = 'done';
        } catch (error) {
          helper.result = member.run?.abort.signal.aborted && !(error instanceof Circled) ? 'Stopped.' : errorText(error);
          helper.state = 'failed';
        }
      }
      member.run = undefined;
      helper.activity = undefined;
      this.board.finish(id, helper.result ?? '');
      show();
      return `## ${title} (${helper.state})\n${helper.result ?? ''}`;
    }));
    return member;
  }

  /**
   * Other programs come first: with little RAM left, the next one only starts when another has finished. One can always work. It counts as
   * working from the moment of the decision, so that several cannot start at once.
   */
  private async waitForRam(helper: Helper): Promise<void> {
    const isStopped = () => helper.state === 'failed';
    const working = () => this.members.filter((member) => member.helper.state === 'working').length;
    const { deps, limit, mainTokens } = this.team;
    const hasSpace = () => !mainTokens || deps.helperLlama !== undefined || fits(deps.llama.contextTokens ?? CONTEXT.min, mainTokens(), working(), limit);
    this.ramLine.push(helper);
    // Everybody looks at a different moment, so without a line the last one could overtake the others.
    const mayStart = () => this.ramLine[0] === helper && (working() === 0 || (this.hasRoom() && hasSpace()));
    const isOver = () => isStopped() || this.team.run.abort.signal.aborted;
    if (!mayStart() && !this.hasRoom() && !this.toldAboutRam) this.team.run.emit({ type: 'notice', text: `Less than ${limitGb()} GB of RAM are free, so fewer sub-agents work at the same time. Closing other programs helps.` });
    if (!this.hasRoom()) this.toldAboutRam = true;
    while (!mayStart() && !isOver()) await new Promise((resolve) => setTimeout(resolve, this.lookMs));
    this.ramLine.splice(this.ramLine.indexOf(helper), 1);
    if (!isStopped()) helper.state = 'working';
  }

  /** Waits for some or all, and returns the reports that the main agent has not read yet. */
  async wait(titles: string[] = []): Promise<string> {
    const wanted = this.members.filter(({ helper, isRead }) => !isRead && (titles.length === 0 || titles.some((title) => nameOf(title) === nameOf(helper.title))));
    const reports = await Promise.all(wanted.map(({ done }) => done));
    for (const member of wanted) member.isRead = true;
    return reports.join('\n\n');
  }

  /** What everybody is doing right now, in a few lines. */
  overview(): string {
    if (this.members.length === 0) return 'There are no sub-agents yet. Use "delegate" to start some.';
    return this.members.map(({ helper: { title, state, steps, activity } }) => `- "${title}": ${state}${steps > 0 ? `, ${steps} steps` : ''}${activity ? `, now: ${activity}` : ''}`).join('\n');
  }

  /** Tells a sub-agent something. It reads it after its next action. */
  tell(title: string, text: string): string {
    const member = this.members.findLast(({ helper }) => nameOf(helper.title) === nameOf(title));
    if (!member) return `There is no sub-agent called "${title}".\n${this.overview()}`;
    if (member.helper.state === 'done' || member.helper.state === 'failed') return `"${member.helper.title}" has finished already. Give the correction to a new sub-agent, or make it yourself.`;
    this.board.order(member.helper.id, text);
    return `"${member.helper.title}" reads this after its next action.`;
  }

  stop(title: string): string {
    const member = this.members.findLast(({ helper }) => nameOf(helper.title) === nameOf(title));
    if (!member || !this.busy.includes(member.helper)) return `"${title}" does not work right now.\n${this.overview()}`;
    if (member.run) member.run.abort.abort();
    else Object.assign(member.helper, { state: 'failed', result: 'Stopped before it started.' });
    return `"${member.helper.title}" was stopped.`;
  }

  /** At the end of a mission, nobody may go on alone. */
  async stopAll(): Promise<void> {
    for (const { title } of this.busy) this.stop(title);
    await Promise.all(this.members.map(({ done }) => done));
  }

  /** The tools of the main agent. */
  tools(): Tool[] {
    return [
      define(
        'delegate',
        'Give parts of the work to sub-agents. "research" reads the web and has a browser tab of its own, "code" works with files and commands. They know nothing but their task, and who does what in the team. Never give the same file to two of them. A part that needs the result of another one, such as tests, names it in "after". ' +
          'Waits for the reports, unless "wait" is false: then you go on with your own part meanwhile, and use "team" to lead them.',
        { tasks: z.array(taskSchema).min(1).max(MAX_TASKS), wait: z.boolean().default(true) },
        async ({ tasks, wait }) => {
          this.hand(tasks);
          return ok(wait ? await this.wait(tasks.map(({ title }) => title)) : `Started. Go on with your own part.\n${this.overview()}`);
        },
      ),
      define(
        'team',
        'Lead your sub-agents while they work. status: what everybody is doing. tell (title, text): correct one or give it something new. stop (title). wait: get the reports of all, or of the one in title.',
        { action: z.enum(['status', 'tell', 'stop', 'wait']), title: z.string().max(60).default(''), text: z.string().max(4_000).default('') },
        async ({ action, title, text }) => {
          if (action === 'tell') return ok(this.tell(title, text));
          if (action === 'stop') return ok(this.stop(title));
          if (action === 'wait') return ok((await this.wait(title ? [title] : [])) || 'There is no new report.');
          return ok(this.overview());
        },
      ),
    ];
  }
}
