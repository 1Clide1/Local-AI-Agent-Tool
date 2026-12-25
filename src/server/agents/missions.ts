import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { query } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { helperLimit, type Mission } from '../../shared/agents.js';
import { errorText } from '../../shared/errors.js';
import { noteTradingRisk } from '../agent/riskNote.js';
import { hasBrowser } from '../platform.js';
import { isLowSpec } from '../../shared/lowSpec.js';
import { textOf } from '../../shared/textOf.js';
import { applyEvent } from '../../shared/transcript.js';
import type { Chat, ChatMessage, MissionEvent, UserPrompt } from '../../shared/types.js';
import type { ActionLog } from '../actionLog.js';
import { KNOWN_CHARS, agentEnv, agentOptions, relay, type Dependencies } from '../agent/agent.js';
import { judgeCommand } from '../agent/guardrails.js';
import { PREFIX } from '../agent/moreTools.js';
import { toolHint } from '../agent/toolHint.js';
import { Run } from '../agent/run.js';
import { createTools, define, ok, textPart, type Tool } from '../agent/tools.js';
import { CONTEXT } from '../../shared/types.js';
import { PREVIEWS_DIR, loadSettings } from '../config.js';
import { HttpError } from '../httpError.js';
import { creationName } from '../media/creations.js';
import { AgentBrowser } from './browser.js';
import { delegateTool } from './helpers.js';
import { judge, proofOf, runCheck, type Verdict } from './judge.js';
import { AgentPolicy } from './policy.js';
import { firstRound, mainPrompt, nextRound } from './prompts.js';
import { UndoPoints } from './undo.js';
import { givesOrders, wrapOutside } from './untrusted.js';

/** Rounds in a row in which the agent only talked, or failed. */
const MAX_IDLE = 3;
const MAX_ERRORS = 3;
/** The second look can be wrong too. After this many doubts in a row, the user decides. A check command is never wrong, so it counts on. */
const MAX_DOUBTS = 3;
/** Failed or refused actions in a row before a round ends. The next one starts with a fresh hint. */
const MAX_FAILURES = 8;
const SAVE_MS = 5_000;
const PAGE_CHARS = 12_000;

/** What the main agent reported in a round, if anything. */
interface Report {
  status: 'reached' | 'needs_user';
  summary: string;
}

/** What one round of the main agent led to. */
export interface RoundResult {
  report?: Report;
  usedTools: boolean;
  error?: string;
}

export interface Steps {
  /** Lets the main agent work until it stops by itself. */
  round: (prompt: string) => Promise<RoundResult>;
  /** Looks for proof that the goal is reached. */
  verify: (summary: string) => Promise<Verdict>;
  maxRounds: () => number;
  onChange: (mission: Mission) => Promise<void>;
}

/**
 * Goes round after round until the goal is reached, only the user can help, or nothing moves on. The agent's word is not
 * enough for "reached". Knows nothing about models, so it can be tested without one.
 */
export async function pursue(mission: Mission, prompt: string, { round, verify, maxRounds, onChange }: Steps): Promise<void> {
  let idle = 0;
  let errors = 0;
  let doubts = 0;
  const end = async (state: Mission['state'], note: string) => {
    Object.assign(mission, { state, note });
    await onChange(mission);
  };
  Object.assign(mission, { state: 'working', note: undefined });
  for (let count = 1; ; count++) {
    if (count > maxRounds()) return end('paused', `Paused after ${count - 1} rounds. Continue if it should go on.`);
    mission.round++;
    await onChange(mission);
    const { report, usedTools, error } = await round(prompt);
    errors = error === undefined ? 0 : errors + 1;
    if (errors >= MAX_ERRORS) return end('paused', `Paused after ${MAX_ERRORS} errors in a row: ${error ?? ''}`);
    if (error !== undefined) {
      prompt = nextRound(mission, `the last round ended early: ${error}. Do not try the same again. Use another tool or another way, in smaller steps.`);
      continue;
    }
    if (report?.status === 'needs_user') return end('needs-you', report.summary);
    if (report) {
      const verdict = await verify(report.summary);
      if (verdict.reached) return end('done', report.summary);
      if (mission.check === undefined && ++doubts >= MAX_DOUBTS) return end('needs-you', `The agents say that the goal is reached, but the second look has doubts: ${verdict.missing || 'the proof is missing.'} Look at the result, and say what is missing or that it is fine.`);
      prompt = nextRound(mission, verdict.missing || 'the proof is missing.');
      idle = 0;
      continue;
    }
    doubts = 0;
    idle = usedTools ? 0 : idle + 1;
    if (idle >= MAX_IDLE) return end('needs-you', 'The agents stopped making progress. Tell them what to do next.');
    prompt = nextRound(mission, 'you stopped without a report.');
  }
}

interface Current {
  chat: Chat;
  run: Run;
  reply: ChatMessage;
  prompts: Map<string, UserPrompt>;
}

type Listener = (event: MissionEvent) => void;

export interface Desk {
  deps: () => Dependencies;
  save: (chat: Chat) => Promise<void>;
  log: ActionLog;
  /** Everything between these belongs to the agents, because there is only one model. */
  onStart: (chat: Chat, run: Run) => void;
  onEnd: () => void;
  /** Something needs the user: a question, or the end of the work. */
  onCall: (reason: 'asks' | 'needs-you' | 'done' | 'paused', isStillOpen?: () => boolean) => void;
  extraTools?: (run: Run, chat: Chat) => Tool[];
}

/** Runs the missions of agents mode, one at a time. They go on when no page is open. */
export class Missions {
  private current?: Current;
  private readonly listeners = new Set<Listener>();

  constructor(private readonly desk: Desk) {}

  get activeId(): string | undefined {
    return this.current?.chat.id;
  }

  /** A question of the agents is open. */
  get asks(): boolean {
    return (this.current?.prompts.size ?? 0) > 0;
  }

  /** Watches the mission that runs now. Returns how to stop watching. */
  watch(id: string, listener: Listener): (() => void) | undefined {
    if (this.current?.chat.id !== id) return undefined;
    listener({ type: 'now', reply: structuredClone(this.current.reply), prompts: [...this.current.prompts.values()] });
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Starts working, or goes on after the user said something. Returns at once. */
  start(chat: Chat, text: string): void {
    const { mission } = chat;
    if (!mission) throw new HttpError(400, 'This is not a mission');
    const reply: ChatMessage = { role: 'assistant', parts: [] };
    const prompts = new Map<string, UserPrompt>();
    let savedAt = Date.now();
    const run = new Run((event) => {
      if (this.current?.run !== run) return; // stopped, but still winding down
      applyEvent(reply, event);
      if (event.type === 'usage') chat.contextUsed = event.contextUsed;
      if (event.type === 'prompt') {
        prompts.set(event.prompt.id, event.prompt);
        const { id } = event.prompt;
        this.desk.onCall('asks', () => prompts.has(id) && this.current?.run === run);
      }
      if (event.type === 'prompt_closed') prompts.delete(event.id);
      this.tell(event);
      // A crash or power cut should not cost hours of work.
      if (event.type === 'tool_result' && Date.now() - savedAt > SAVE_MS) {
        savedAt = Date.now();
        void this.desk.save(chat).catch(() => undefined);
      }
    });
    const isFirst = chat.messages.length === 0;
    chat.messages.push({ role: 'user', parts: [{ type: 'text', text }] }, reply);
    this.current = { chat, run, reply, prompts };
    this.desk.onStart(chat, run);
    noteTradingRisk(text, chat.messages, run);
    void this.work(chat, mission, run, reply, isFirst ? undefined : text);
  }

  private tell(event: MissionEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  private async work(chat: Chat, mission: Mission, run: Run, reply: ChatMessage, message: string | undefined): Promise<void> {
    const deps = this.desk.deps();
    const undo = new UndoPoints(chat.id, chat.folder);
    const policy = new AgentPolicy(() => loadSettings().agents);
    policy.isWary = mission.isWary ?? false;
    policy.hasReadWeb = chat.messages.some((m) => m.parts.some((p) => (p.type === 'tool' && /web_|browser/.test(p.call.name)) || (p.type === 'helper' && p.helper.kind === 'research')));
    const browser = new AgentBrowser(
      (title, body, options, warning) => run.ask(title, body, options, warning),
      async (page) => {
        const name = creationName(`browser ${new URL(page.url()).hostname}`, 'jpg');
        const file = path.join(PREVIEWS_DIR, chat.id, name);
        await mkdir(path.dirname(file), { recursive: true });
        await page.screenshot({ path: file, type: 'jpeg', quality: 60, timeout: 5_000 });
        run.emit({ type: 'media', kind: 'image', name, prompt: `Browser at ${await page.title()}`, source: page.url() });
      },
    );
    let canUndo = true;
    try {
      const setUp = this.mainAgent(chat, run, deps, policy, browser);
      const today = new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
      const known = deps.settings.memory ? deps.memory.about(mission.goal, isLowSpec(deps.settings) ? KNOWN_CHARS / 3 : KNOWN_CHARS) : '';
      const hint = isLowSpec(deps.settings) ? toolHint(mission.goal, ['web_search', 'web_fetch']) : '';
      const first = message === undefined ? firstRound(mission, chat.folder, today) + known + hint : `The user says: ${message}\n\nThe goal:\n${mission.goal}`;
      await run.untilStopped(() => pursue(mission, first, {
        round: async (prompt) => {
          const isSaved = await undo.save(`Before round ${mission.round}`).catch(() => false);
          if (!isSaved && canUndo) run.emit({ type: 'notice', text: 'This folder is too large to keep copies of, or git is missing, so the changes of the agents cannot be undone.' });
          canUndo = isSaved;
          return setUp(prompt);
        },
        verify: (summary) => this.verify(mission, chat, run, deps, summary),
        maxRounds: () => loadSettings().agents.maxRounds,
        onChange: async (next) => {
          this.tell({ type: 'mission', mission: { ...next } });
          await this.desk.save(chat);
        },
      }));
    } catch (error) {
      const wasStopped = run.abort.signal.aborted;
      Object.assign(mission, { state: 'paused', note: wasStopped ? 'Stopped.' : errorText(error) });
      run.emit(wasStopped ? { type: 'notice', text: 'Stopped.' } : { type: 'error', message: errorText(error) });
    } finally {
      await browser.close();
      await undo.save('After the last round').catch(() => false);
      chat.updatedAt = Date.now();
      await this.desk.save(chat).catch((error: unknown) => console.error('Could not save the mission', error));
      this.current = undefined;
      this.desk.onEnd();
      this.tell({ type: 'mission', mission: { ...mission } });
      this.tell({ type: 'done' });
      if (mission.state !== 'working' && !run.abort.signal.aborted) this.desk.onCall(mission.state);
      this.listeners.clear();
    }
  }

  /** Prepares the main agent with its tools. The result lets it work for one round. */
  private mainAgent(chat: Chat, run: Run, deps: Dependencies, policy: AgentPolicy, browser: AgentBrowser): (prompt: string) => Promise<RoundResult> {
    const isLight = isLowSpec(deps.settings);
    const canBrowse = !isLight && hasBrowser();
    const limit = helperLimit(deps.settings);
    let result: RoundResult = { usedTools: false };
    const onOutside = (text: string, source: string): string => {
      policy.hasReadWeb = true;
      if (givesOrders(text) && !policy.isWary) {
        policy.isWary = true;
        if (chat.mission) chat.mission.isWary = true;
        run.emit({ type: 'notice', text: `A website contains text that tries to give the agents orders: ${source}. To be safe, every action of this mission asks you from now on.` });
      }
      return wrapOutside(text, source);
    };
    const onDecided = (who: string) => (tool: string, input: Record<string, unknown>, isAllowed: boolean) => {
      if (tool === `${PREFIX}report`) return;
      const target = textOf(input.file_path ?? input.command ?? input.url ?? input.query ?? input.pattern ?? input);
      noteTradingRisk(target, chat.messages, run);
      this.desk.log.record({ who, tool: tool.replace(PREFIX, ''), target, decision: isAllowed ? 'allowed' : 'refused' });
    };
    const report = define(
      'report',
      'End your work. "reached": the goal is reached, and summary names the proof for every part. "needs_user": you cannot go on without the user, and summary says exactly what you need.',
      { status: z.enum(['reached', 'needs_user']), summary: z.string().min(1).max(4_000) },
      async (input) => {
        result.report = input;
        return Promise.resolve(ok('Noted. Stop here with one short sentence.'));
      },
    );
    const browse = define(
      'browser',
      'Use a real browser window, one step at a time. open (url), read, click (ref), type (ref, text), choose (ref, text), press (text: a key), scroll (text: up or down), back, login (the user signs in). Returns the page as a list with refs such as e12. Refs change with every step.',
      { action: z.enum(['open', 'read', 'click', 'type', 'choose', 'press', 'scroll', 'back', 'login']), url: z.string().optional(), ref: z.string().optional(), text: z.string().optional(), part: z.number().int().min(1).default(1) },
      async (input) => {
        const { text, source } = await browser.use(input);
        return ok(onOutside(textPart(text, input.part, PAGE_CHARS), source));
      },
    );
    // Every tool costs a weak computer time at the start, so it only gets what it needs.
    const extra = [...(limit > 0 ? [delegateTool({ chatId: chat.id, folder: chat.folder, run, deps, policy, limit, onOutside, onDecided })] : []), report, ...(canBrowse ? [browse] : []), ...(this.desk.extraTools?.(run, chat) ?? [])];
    const server = createTools({
      run, memory: deps.settings.memory ? deps.memory : undefined, library: deps.library, chats: deps.chats, chatId: chat.id, messages: chat.messages, llama: deps.llama, onOutside, extra,
      switches: { read: () => ({ web: 'ask', files: 'ask', commands: 'ask' }), change: () => undefined },
      only: ['web_search', 'web_fetch', ...(isLight ? [] : ['chat_search', 'remember'])], ...(isLight ? { direct: [] } : {}),
    });
    const role = { systemPrompt: mainPrompt(limit, canBrowse), tools: ['Read', 'Write', 'Edit', 'Glob', ...(isLight ? [] : ['Grep']), 'Bash'], server, policy, isKept: true, onDecided: onDecided('Main agent') };
    return async (prompt) => {
      result = { usedTools: false };
      let failures = 0;
      // A run of its own, so that a round can end without ending the mission.
      const round = run.helper('', (event) => {
        if (event.type === 'tool') result.usedTools = true;
        if (event.type === 'error') result.error = event.message;
        if (event.type === 'tool_result') failures = event.isError ? failures + 1 : 0;
        run.emit(event);
        if (failures >= MAX_FAILURES) round.abort.abort();
      });
      try {
        await relay(query({ prompt, options: agentOptions(chat, round, deps, role) }), round, (id) => (chat.sessionId = id), undefined, () => result.report !== undefined);
      } catch (error) {
        if (run.abort.signal.aborted || failures < MAX_FAILURES) throw error;
      } finally {
        run.release(round);
      }
      if (failures >= MAX_FAILURES) result.error = `${MAX_FAILURES} actions in a row failed`;
      return result;
    };
  }

  private async verify(mission: Mission, chat: Chat, run: Run, deps: Dependencies, summary: string): Promise<Verdict> {
    if (mission.check) {
      run.emit({ type: 'progress', text: `Checking with: ${mission.check}` });
      const env = agentEnv(deps.llama, deps.llama.contextTokens ?? CONTEXT.min, deps.settings);
      const safe = Object.fromEntries(Object.entries(env).filter(([name]) => name !== 'ANTHROPIC_AUTH_TOKEN'));
      const { isGood, output } = await runCheck(mission.check, chat.folder, safe, run.abort.signal);
      run.abort.signal.throwIfAborted();
      run.emit({ type: 'notice', text: `The check "${mission.check}" ${isGood ? 'succeeded' : 'failed'}.`, ...(output ? { details: output } : {}) });
      if (!isGood) return { reached: false, missing: `the command "${mission.check}" failed:\n${output}` };
    }
    run.emit({ type: 'progress', text: 'Checking whether the goal is reached' });
    try {
      const verdict = await judge(deps.llama, mission.goal, summary, proofOf(chat.messages), run.abort.signal);
      run.emit({ type: 'notice', text: verdict.reached ? 'A second look confirmed that the goal is reached.' : `A second look found something missing: ${verdict.missing}` });
      return verdict;
    } catch (error) {
      run.abort.signal.throwIfAborted();
      run.emit({ type: 'notice', text: `The goal could not be checked a second time: ${errorText(error)}` });
      // A command that succeeded is proof enough. Without one, the word of the agent is not.
      return { reached: mission.check !== undefined, missing: 'the proof could not be checked. Look at the result once more and report again.' };
    }
  }
}

/** The check runs without asking again, so it must be harmless. */
export function assertHarmless(check: string): void {
  if (judgeCommand(check).kind !== 'normal') throw new HttpError(400, 'The check command must not delete, move or change things. Use one that only tests, such as "npm test".');
}
