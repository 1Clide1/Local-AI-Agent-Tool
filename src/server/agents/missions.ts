import { mkdir, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { helperLimit, type AgentSettings, type Mission } from '../../shared/agents.js';
import { errorText } from '../../shared/errors.js';
import { noteTradingRisk } from '../agent/riskNote.js';
import { hasBrowser } from '../platform.js';
import { isLowSpec } from '../../shared/lowSpec.js';
import { tooWeakFor } from '../../shared/requirements.js';
import { textOf } from '../../shared/textOf.js';
import { applyEvent } from '../../shared/transcript.js';
import type { Attachment, Chat, ChatMessage, MissionEvent, RunEvent, UserPrompt } from '../../shared/types.js';
import type { ActionLog } from '../actionLog.js';
import { agentEnv, agentOptions, ask, type Dependencies, knownAbout, relay } from '../agent/agent.js';
import { judgeCommand } from '../agent/guardrails.js';
import { LOW_SPEC_AGENT } from '../agent/lowSpecPrompts.js';
import { PREFIX } from '../agent/moreTools.js';
import { Repeating } from '../agent/repetition.js';
import { toolHint } from '../agent/toolHint.js';
import { Run } from '../agent/run.js';
import { createTools, define, ok, textPart, type Tool } from '../agent/tools.js';
import { CONTEXT } from '../../shared/types.js';
import { PREVIEWS_DIR, loadSettings, saveSettings } from '../config.js';
import { HttpError } from '../httpError.js';
import { creationName } from '../media/creations.js';
import { Breather } from './breather.js';
import { collectTool } from './collect.js';
import { COIN_SOURCE, lookUpCoins } from './coins.js';
import { isWorkplace } from './goTo.js';
import { namedFolders } from './namedFolders.js';
import { AgentBrowser } from './browser.js';
import { attachedText, picturesOf } from './attached.js';
import { TeamLead, sharesOf } from './helpers.js';
import { LEAD, TeamBoard } from './teamBoard.js';
import { usableKinds } from '../media/mediaModels.js';
import { activeSkills } from '../agent/skills.js';
import { knowHowFor } from './knowHow.js';
import { downloadWish } from '../../shared/downloadWish.js';
import { askForModel } from '../hub/askForModel.js';
import { handOverFirst, isCodingSession, isDocument, missingFor, savePicture } from './handover.js';
import { fixPage, pageOf, wrongWithPage } from './pageCheck.js';
import { fixedListIn, needsRealData, pickFromAll, useRealData } from './madeUp.js';
import { filesNow, withMadeUp, withTrialsLeft } from './filesNow.js';
import { mayHaveParts, PACMAN_PARTS, planParts, safeParts } from './plan.js';
import { judge, proofOf, runCheck, workOn, type Verdict } from './judge.js';
import { AgentPolicy } from './policy.js';
import { sameError } from './bugHunt.js';
import type { GoalResult } from '../statistics.js';
import { KEY_NOTE, hasHiddenKey } from '../../shared/keys.js';
import { keyRing } from '../keys.js';
import { Patience } from './patience.js';
import { askInstead, withQuestion } from './questions.js';
import { fixTests, hasOwnTests, lacksTests, QUIET_MS, strengthenTests, testedProof, testedText, TIMES, tryTests, weakTests, writeTests } from './ownTests.js';
import { numbersNote } from '../../shared/shortNumbers.js';
import { fixInstall, wrongWithInstall } from './installCheck.js';
import { stopHangingTests } from './ownPrograms.js';
import { firstRound, mainPrompt, nextRound } from './prompts.js';
import { answerMeanwhile, filesLine, filesOf, followUp, namesIn, needsExisting, opening } from './talk.js';
import { programsHere } from './programs.js';
import { UndoPoints } from './undo.js';
import { hardlyTried, tidyFirst, tryItFirst, untriedCode } from './tried.js';
import { givesOrders, wrapOutside } from './untrusted.js';

/** Rounds in a row in which the agent only talked, or failed. */
const MAX_IDLE = 3;
/** The second time, the model will not find the way out either. */
const MAX_CIRCLES = 2;
/** The same thing is still missing after so many tries, so another one would not help either. */
const MAX_SAME = 4;
/** The model neither writes nor uses a tool. Reading a long conversation takes a minute, and on weak computers much longer. */
const SILENCE_MS = 4 * 60_000;
const LIGHT_SILENCE_MS = 20 * 60_000;
const LOOK_MS = 5_000;
const DECIDE = 'decide';
const ANSWER_MS = 2 * 60_000;
const MAX_ERRORS = 3;
/** The second look can be wrong too. If the same doubt comes twice, the user decides. A check command is never wrong, so it counts on. */
const MAX_DOUBTS = 2;
/** A new doubt after a solved one is progress. After this many, the user decides all the same. */
const MOST_FINDINGS = 4;
/** One model hid two values that looked wrong, although the calculation of all of them was. */
const FIND_CAUSE = 'Look for the cause first, and correct that. If a value is wrong or does not fit, do not hide it or filter it out: compare how it is calculated with what its source means.';
const STOPPED_REPEATING = 'you wrote the same thoughts again and again without deciding anything. Maybe the fault that you were looking for is not there at all: check it with one command, and if you cannot prove it, leave it and go on with the goal, or report';
/** Failed or refused actions in a row before a round ends. The next one starts with a fresh hint. */
const MAX_FAILURES = 8;
const SAVE_MS = 5_000;
const PAGE_CHARS = 12_000;
/** Steps in the browser that can follow the first one in a single call. */
const MAX_STEPS = 8;

/** What the main agent reported in a round, if anything. */
interface Report {
  status: 'reached' | 'needs_user';
  summary: string;
  next?: string[];
}

/** What one round of the main agent led to. */
export interface RoundResult {
  report?: Report;
  usedTools: boolean;
  error?: string;
  /** What the agent said at the end, if it did not report. For a question, this is the answer. */
  said?: string;
  /** It did the same again and again, or nothing at all, and was stopped. */
  isCircling?: boolean;
  /** Its tests failed so often in a row that another model should go on. */
  isLost?: boolean;
  /** Every step of this round was already made in an earlier one, word for word. */
  isRepeat?: boolean;
  /** The agent kept asking for what the user does not allow. */
  isRefused?: boolean;
  /** The work goes on in another folder. */
  hasMoved?: boolean;
}

/** The agent neither did nor said anything. Then it has not read its task: a note about an old program that is gone can end a round before that. */
export const isUnheard = ({ usedTools, said, report, error }: RoundResult): boolean => !usedTools && !said && report === undefined && error === undefined;

/** What is missing, without numbers, so that the same problem is recognised in every try. */
const problemOf = (missing: string): string => (sameError(missing) ?? missing.replace(/\d+/g, '').replace(/\s+/g, ' ').slice(0, 200)).toLowerCase();

export interface Steps {
  /** Lets the main agent work until it stops by itself. */
  round: (prompt: string) => Promise<RoundResult>;
  /** Looks for proof that the goal is reached. `earlier` is what the look before found. */
  verify: (summary: string, earlier?: string) => Promise<Verdict>;
  /** What the user said meanwhile and nobody has read yet. */
  takeNews?: () => string | undefined;
  maxRounds: () => number;
  /** It takes too long, and a more capable model could go on. */
  isTooLong?: () => boolean;
  onChange: (mission: Mission) => Promise<void>;
}

/**
 * Goes round after round until the goal is reached, only the user can help, or nothing moves on. The agent's word is not
 * enough for "reached". Knows nothing about models, so it can be tested without one.
 */
export async function pursue(mission: Mission, prompt: string, { round, verify, maxRounds, takeNews = () => undefined, isTooLong = () => false, onChange }: Steps): Promise<'ended' | 'stuck' | 'moved'> {
  let idle = 0;
  let errors = 0;
  let doubts = 0;
  let findings = 0;
  let finding: string | undefined;
  let circles = 0;
  let problem = '';
  let tries = 0;
  const end = async (state: Mission['state'], note: string): Promise<'ended'> => {
    Object.assign(mission, { state, note });
    await onChange(mission);
    return 'ended';
  };
  /** Another model could do better from here. */
  const stuck = async (state: Mission['state'], note: string): Promise<'stuck'> => {
    await end(state, note);
    return 'stuck';
  };
  Object.assign(mission, { state: 'working', note: undefined, next: undefined, isClaimed: undefined, isSaid: undefined, followUp: undefined });
  for (let count = 1; ; count++) {
    if (count > maxRounds()) return end('paused', `Paused after ${count - 1} rounds. Continue if it should go on.`);
    mission.round++;
    await onChange(mission);
    const { report, said, usedTools, error, isCircling, isLost, isRepeat, isRefused, hasMoved } = await round(prompt);
    if (hasMoved) {
      Object.assign(mission, { state: 'waiting', note: undefined });
      return 'moved';
    }
    const news = report ? takeNews() : undefined;
    if (news !== undefined) {
      prompt = news;
      continue;
    }
    // The user said no several times, so only they know how it should go on.
    if (!report && isRefused) return end('needs-you', 'I stopped, because I kept asking for something that you do not want. Tell me what I should do instead, or that I should go on without it.');
    if (!report && isLost) return stuck('needs-you', 'The tests failed again and again, and I could not find the reason by myself.');
    if (!report && (isCircling || isRepeat) && ++circles >= MAX_CIRCLES) return stuck('needs-you', 'I went in circles or got stuck at the same step, and could not get further by myself.');
    if (!report && isTooLong()) return stuck('paused', 'The goal was not reached in time.');
    errors = error === undefined ? 0 : errors + 1;
    if (errors >= MAX_ERRORS) return stuck('paused', `Paused after ${MAX_ERRORS} errors in a row: ${error ?? ''}`);
    if (error !== undefined) {
      prompt = nextRound(mission, `the last round ended early: ${error}. Do not try the same again. Use another tool or another way, in smaller steps.`);
      continue;
    }
    if (report?.status === 'needs_user') {
      // Nobody is there to answer in the long coding session. The small jobs also test whether a model asks without need, so there it ends.
      if (mission.isLongTest) {
        prompt = nextRound(mission, 'Nobody is here to answer. This folder is the right one, and it may start empty. Do not ask where files are. Write the code yourself, install packages in this folder if you need them, and report reached only when the goal is done.');
        continue;
      }
      return end('needs-you', report.summary);
    }
    if (report) {
      const verdict = await verify(report.summary, finding);
      const late = takeNews();
      if (late !== undefined) {
        prompt = late;
        continue;
      }
      if (verdict.reached) {
        mission.next = report.next;
        return end('done', report.summary);
      }
      if (!verdict.isReminder) {
        doubts = verdict.wasSolved ? 1 : doubts + 1;
        findings++;
        finding = verdict.missing || undefined;
      }
      if (mission.check === undefined && !verdict.isReminder && (doubts >= MAX_DOUBTS || findings >= MOST_FINDINGS)) {
        mission.isClaimed = true;
        return stuck('needs-you', `${report.summary}\n\nI think that this is finished, but a second look has a doubt: ${verdict.missing || 'the proof is missing.'}`);
      }
      const now = problemOf(verdict.missing);
      tries = now === problem ? tries + 1 : 1;
      problem = now;
      if (now !== '' && tries >= MAX_SAME) return stuck('needs-you', `I tried ${MAX_SAME} times, and the same thing is still not right: ${verdict.missing}`);
      prompt = nextRound(mission, verdict.missing ? (verdict.isReminder ? verdict.missing : `${verdict.missing}\n${FIND_CAUSE}`) : 'the proof is missing.');
      idle = 0;
      continue;
    }
    doubts = 0;
    // A question is answered with words, without any report.
    let reason = 'you stopped without a report.';
    if (said) {
      const verdict = await verify(said);
      if (verdict.reached) {
        mission.isSaid = true;
        return end('done', said);
      }
      if (verdict.missing) reason = verdict.missing;
    }
    idle = usedTools ? 0 : idle + 1;
    if (idle >= MAX_IDLE) return stuck('needs-you', 'The agents stopped making progress. Tell them what to do next.');
    prompt = nextRound(mission, reason);
  }
}

interface Current {
  chat: Chat;
  run: Run;
  reply: ChatMessage;
  prompts: Map<string, UserPrompt>;
  breather: Breather;
  /** The round that runs now. */
  round?: Run;
  /** Carries what the user says to the main agent while it works. */
  board: TeamBoard;
  /** The folder in which this work started. */
  place: string;
  /** What the user allowed and refused during this work. */
  policy?: AgentPolicy;
  /** The work goes on in another folder, with these words for the main agent. */
  moved?: string;
  /** The model gave no sign of life, so its round was ended. */
  isSilent?: boolean;
  /** The model or a tool did something at this time. */
  signAt: number;
  /** Tools that run now, with their names. They can take long, and have limits of their own. */
  running: Map<string, string>;
  patience: Patience;
}

type Listener = (event: MissionEvent) => void;

const MOST_INVENTED = 2;
const ALL_ALLOWED: AgentSettings['permissions'] = { read: 'allow', files: 'allow', commands: 'allow', web: 'allow', browser: 'off', media: 'off' };
/** How often the agents may repair a page that does not work, before the user hears about it. */
const MOST_REPAIRS = 4;
/** How often the agents are sent back to explain their work. */
const MOST_HANDOVERS = 2;
export interface Desk {
  deps: () => Dependencies;
  save: (chat: Chat) => Promise<void>;
  log: ActionLog;
  /** Everything between these belongs to the agents, because there is only one model. */
  onStart: (chat: Chat, run: Run) => void;
  /** Everything that happens, to know in which phase the work is. */
  onEvent?: (event: RunEvent) => void;
  onEnd: (wasStopped: boolean) => void;
  /** A more reliable model than the present one could take over this goal. */
  hasStronger: (chat: Chat) => Promise<boolean>;
  /** The model got nowhere with a goal. Returns true if a more reliable one goes on with it. */
  onStuck: (chat: Chat) => Promise<boolean>;
  /** The mission has another folder now. Starts it again there, with these words for the main agent. */
  onMoved: (chat: Chat, text: string) => Promise<boolean>;
  /** A goal was reached, or the model got nowhere with it. */
  onResult: (result: Pick<GoalResult, 'isRight' | 'isCoding' | 'rounds' | 'minutes'>) => void;
  /** Something needs the user: a question, or the end of the work. */
  onCall: (reason: 'asks' | 'needs-you' | 'done' | 'paused', isStillOpen?: () => boolean) => void;
  extraTools?: (run: Run, chat: Chat) => Tool[];
  /** Looks at pictures and videos and says what is on them. Undefined if no model here can see. */
  look?: (files: Attachment[], run: Run) => Promise<string | undefined>;
}

/** Runs the missions of agents mode, one at a time. They go on when no page is open. */
export class Missions {
  private current?: Current;
  private team?: TeamLead;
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

  /** The user says something while the agents work: an answer to the open question, an addition, a correction, or another folder. */
  say(text: string, folder?: string): void {
    const { current } = this;
    if (!current) throw new HttpError(409, 'These agents do not work right now');
    const { run, chat } = current;
    run.emit({ type: 'said', text });
    const heard = run.hear(text);
    if (heard === 'answered') return;
    if (heard === 'waiting' || heard === 'needs-click') {
      run.emit({ type: 'answer', text: heard === 'waiting' ? 'Take your time. Tell me when you are done.' : 'Something could be lost here, so please click your answer in the question.' });
      return;
    }
    // They may have changed their mind. Critical actions then ask once more.
    current.policy?.denied.clear();
    if (folder) {
      this.moveTo(chat, folder, text);
      return;
    }
    current.board.order(LEAD, `${text}${numbersNote(text)}`);
    if (heard === 'answered-and-more') return;
    // The agents wait for the user right now, so nothing would happen until the question is answered.
    if (run.openPrompt()) {
      run.emit({ type: 'answer', text: 'I will do that. I still wait for your answer to the question first, and then go on.' });
      return;
    }
    // The work can take a while until its next step, so the answer comes on its own.
    const { llama } = this.desk.deps();
    void answerMeanwhile(llama, text, { goal: chat.mission?.goal ?? '', folder: chat.folder, messages: chat.messages }, run.abort.signal).then((answer) => {
      if (!run.abort.signal.aborted) run.emit({ type: 'answer', text: answer });
    });
  }

  /** While the user does something in the browser, all agents wait, also those that do not use it. */
  private async whileUserActs(run: Run): Promise<void> {
    while (!run.abort.signal.aborted && [...(this.current?.prompts.values() ?? [])].some(({ options }) => options.length === 0)) await new Promise((resolve) => setTimeout(resolve, 300));
  }

  /** Starts working, or goes on after the user said something. Returns at once. */
  start(chat: Chat, text: string): void {
    const { mission } = chat;
    if (!mission) throw new HttpError(400, 'This is not a mission');
    const reply: ChatMessage = { role: 'assistant', parts: [] };
    const prompts = new Map<string, UserPrompt>();
    let savedAt = Date.now();
    const run = new Run((given) => {
      if (this.current?.run !== run) return; // stopped, but still winding down
      const event = given.type === 'tool_result' ? { ...given, result: keyRing.mask(chat.id, given.result) } : given;
      applyEvent(reply, event);
      if (event.type === 'usage') chat.contextUsed = event.contextUsed;
      if (event.type === 'prompt') {
        prompts.set(event.prompt.id, event.prompt);
        const { id } = event.prompt;
        if (!mission.isTest) this.desk.onCall('asks', () => prompts.has(id) && this.current?.run === run);
      }
      if (event.type === 'prompt_closed') prompts.delete(event.id);
      if (event.type === 'tool') current.running.set(event.call.id, event.call.name);
      if (event.type === 'tool_result') {
        if (!event.isError && ['Write', 'Edit'].includes(current.running.get(event.id) ?? '')) current.patience.sawProgress();
        current.running.delete(event.id);
      }
      current.signAt = Date.now();
      this.desk.onEvent?.(event);
      this.tell(event);
      // A crash or power cut should not cost hours of work.
      if (event.type === 'tool_result' && Date.now() - savedAt > SAVE_MS) {
        savedAt = Date.now();
        mission.aliveAt = savedAt;
        void this.desk.save(chat).catch(() => undefined);
      }
    });
    const isFirst = chat.messages.length === 0;
    mission.aliveAt = Date.now();
    chat.messages.push({ role: 'user', parts: [{ type: 'text', text }], ...(mission.attached?.length ? { attachments: mission.attached } : {}) }, reply);
    const board = new TeamBoard(chat.folder);
    board.join(LEAD, 'Main agent', 'Works on the goal');
    const current: Current = { chat, run, reply, prompts, board, breather: new Breather(Date.now, loadSettings().limitsPower), place: chat.folder, signAt: Date.now(), running: new Map(), patience: new Patience() };
    this.current = current;
    this.desk.onStart(chat, run);
    noteTradingRisk(text, chat.messages, run);
    const { memory, settings } = this.desk.deps();
    const rule = settings.memory ? memory.hearRule(text, chat.folder, 'an agent') : undefined;
    if (rule) run.emit({ type: 'notice', text: rule });
    if (mission.proof) run.emit({ type: 'answer', text: mission.proof });
    mission.proof = undefined;
    void this.work(chat, mission, current, isFirst ? undefined : text);
  }

  private tell(event: MissionEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  private async work(chat: Chat, mission: Mission, current: Current, message: string | undefined): Promise<void> {
    const deps = this.desk.deps();
    const { run } = current;
    const undo = new UndoPoints(chat.id, chat.folder);
    // A test gives every model the same rights, and may not change what the user allows.
    const policy = mission.isTest ? new AgentPolicy(() => ({ ...loadSettings().agents, permissions: ALL_ALLOWED })) : new AgentPolicy(() => loadSettings().agents, (agents) => saveSettings({ ...loadSettings(), agents }));
    current.policy = policy;
    policy.hold = () => this.whileUserActs(run);
    policy.keepCopies = (files) => undo.keepCopies(files).catch(() => false);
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
      undefined, undefined, undefined,
      (chart) => run.emit({ type: 'market', chart }),
    );
    // With a more reliable model in reserve, there is no point in trying forever.
    const silence = isLowSpec(deps.settings) ? LIGHT_SILENCE_MS : SILENCE_MS;
    const time = { isUp: false };
    const clock = setInterval(() => {
      if (current.prompts.size > 0 || !current.round) {
        // The user thinks, or nothing has started.
        current.signAt = Date.now();
        return;
      }
      if (current.patience.passed(LOOK_MS) && !time.isUp) {
        // Asked only now, because the other model needs room for everything that was said so far.
        void this.desk.hasStronger(chat).catch(() => false).then((hasReserve) => {
          if (!hasReserve || current.prompts.size > 0 || !current.round) return;
          time.isUp = true;
          current.round.abort.abort();
        });
      }
      if (current.running.size === 0 && Date.now() - current.signAt > silence) {
        current.signAt = Date.now();
        current.isSilent = true;
        current.round.abort.abort();
      }
    }, LOOK_MS);
    let canUndo = true;
    const startedAt = Date.now();
    const outcome: { end: 'ended' | 'stuck' | 'moved' } = { end: 'ended' };
    let start: string | undefined;
    let hasReminded = false;
    let hasTidied = false;
    let inventions = 0;
    let repairs = 0;
    let handovers = 0;
    let testRepairs = 0;
    let hasStrengthened = false;
    let hasAskedForTests = false;
    let hasSeenLists = false;
    let hasTriedInstall = false;
    /** The state of the folder that the second look found right. */
    let confirmedAt: string | undefined;
    let picture: string | undefined;
    try {
      const setUp = this.mainAgent(chat, run, deps, policy, browser);
      const today = new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
      const known = deps.settings.memory ? await knownAbout(deps, mission.goal, chat.id) : '';
      const hint = isLowSpec(deps.settings) ? toolHint(mission.goal, ['web_search', 'web_fetch']) : '';
      const first = message === undefined ? `${firstRound(mission, chat.folder, today)}\n(${await programsHere()})${known}${hint}` : message === mission.goal && chat.sessionId ? `What was asked before is finished. The next request of the user:\n${message}\n\n(The chosen folder is ${chat.folder}.)` : `${message === mission.goal ? '' : `The user says: ${message}\n\n`}${chat.sessionId ? `The goal:\n${mission.goal}` : `${firstRound(mission, chat.folder, today)}\n(${await programsHere()})`}`;
      await run.untilStopped(async () => {
        const isStart = message === undefined;
        if (isStart && needsExisting(mission.goal) && (await namesIn(chat.folder)).length === 0) {
          Object.assign(mission, { state: 'needs-you', note: `I did not start yet. Your goal speaks of something that is there already, but this folder is empty: ${chat.folder}. Tell me the right one, such as "go to the folder my-app" or its whole path, or write "start from nothing".` });
          return;
        }
        // Said at once on a weak computer, instead of trying what can never work there.
        const tooWeak = isStart || message === mission.goal ? tooWeakFor(mission.goal, deps.settings) : undefined;
        if (tooWeak) {
          run.emit({ type: 'answer', text: tooWeak });
          Object.assign(mission, { state: 'needs-you', note: 'This computer is not powerful enough for that. Give me another goal, and I start right away.' });
          return;
        }
        const wanted = isStart || message === mission.goal ? downloadWish(mission.goal) : undefined;
        if (wanted) {
          const answer = await askForModel(wanted, run, true);
          run.emit({ type: 'answer', text: answer });
          Object.assign(mission, { state: 'done', note: answer, isSaid: true });
          return;
        }
        const files = mission.attached ?? [];
        mission.attached = undefined;
        const pictures = picturesOf(files);
        const seen = pictures.length > 0 ? await this.desk.look?.(pictures, run) : undefined;
        if (seen) run.emit({ type: 'notice', text: `I looked at what you attached: ${pictures.map(({ name }) => name).join(', ')}.`, details: seen });
        if (hasHiddenKey(message ?? mission.goal)) run.emit({ type: 'notice', text: KEY_NOTE });
        const know = isStart || message === mission.goal ? knowHowFor(mission.goal) : { titles: [], text: '' };
        if (know.titles.length > 0) run.emit({ type: 'notice', text: `I use what I know about: ${know.titles.join(', ')}.`, details: know.text.trim() });
        const attached = `${attachedText(files, seen)}${numbersNote(message ?? mission.goal)}`;
        // The user hears first what the agent understood, and where it works.
        const facts = { goal: `${mission.goal}${attached}`, folder: chat.folder, messages: chat.messages };
        const isNew = isStart || message === mission.goal;
        const answer = isNew ? await opening(deps.llama, { ...facts, messages: chat.messages.slice(0, -2) }, run.abort.signal) : await answerMeanwhile(deps.llama, message, facts, run.abort.signal);
        run.emit({ type: 'answer', text: answer });
        if (isNew) mission.understood = answer;
        const parts = isNew ? await this.handOut(mission, `${mission.goal}${attached}${know.text}`, chat.folder, run, deps) : '';
        outcome.end = await pursue(mission, isNew ? `${first}\n\nYou told the user how you understood it: ${answer}\nStay with that until the goal is reached.${attached}${know.text}${parts}${deps.settings.memory ? deps.memory.reminder(chat.folder) : ''}` : `${first}${attached}`, {
        round: async (prompt) => {
          if (current.moved !== undefined) return { usedTools: false, hasMoved: true };
          const isSaved = await undo.save(`Before round ${mission.round}`).catch(() => false);
          start ??= await undo.latest().catch(() => undefined);
          if (!isSaved && canUndo) run.emit({ type: 'notice', text: 'This folder is too large to keep copies of, or git is missing, so the changes of the agents cannot be undone.' });
          canUndo = isSaved;
          return setUp(prompt);
        },
        verify: async (summary, earlier) => {
          const own = chat.messages.slice(-1);
          // Code that never ran is always sent back. Another round for unusual input takes a laptop about a minute, and confuses small models.
          const untried = hasReminded ? [] : [...new Set([...untriedCode(own), ...(isLowSpec(deps.settings) ? [] : hardlyTried(own))])];
          if (untried.length > 0) {
            hasReminded = true;
            run.emit({ type: 'notice', text: `I try the code with unusual input before I finish: ${untried.join(', ')}.` });
            return { reached: false, missing: tryItFirst(untried), isReminder: true };
          }
          const isKept = await undo.save(`After round ${mission.round}`).catch(() => false);
          const names = isKept && start ? await undo.changedSince(start).catch(() => undefined) : undefined;
          const changed = names ?? filesOf(own, chat.folder);
          const invented = needsRealData(mission.goal) ? await withMadeUp(chat.folder, changed) : [];
          if (invented.length > 0 && inventions < MOST_INVENTED) {
            inventions++;
            run.emit({ type: 'notice', text: `There is still made-up data in ${invented.map(({ file }) => file).join(', ')}. I replace it with real data before I finish.` });
            return { reached: false, missing: useRealData(invented), isReminder: true };
          }
          if (invented.length > 0) return { reached: false, missing: useRealData(invented) };
          const fixed = hasSeenLists ? [] : await withMadeUp(chat.folder, changed, (file, text) => fixedListIn(mission.goal, file, text));
          if (fixed.length > 0) {
            hasSeenLists = true;
            run.emit({ type: 'notice', text: `${fixed.map(({ file }) => file).join(', ')} always takes the same entries from a list in the code. I let it choose from all of them before I finish.` });
            return { reached: false, missing: pickFromAll(fixed), isReminder: true };
          }
          const page = pageOf(mission.goal);
          let shown = '';
          if (page && hasBrowser()) {
            run.emit({ type: 'progress', text: `Looking at ${page}` });
            const { wrong, picture: shot, text: visible } = await wrongWithPage(mission.goal, run.abort.signal);
            if (visible) shown = `\n\nWhat a visitor of ${page} reads right now, from the app itself. Compare it with every part of the goal, also the values, their order and their signs:\n${visible}`;
            if (wrong.length > 0) {
              run.emit({ type: 'notice', text: `I opened ${page} and it does not work yet: ${wrong.join('; ')}.` });
              return { reached: false, missing: fixPage(page, wrong), isReminder: repairs++ < MOST_REPAIRS };
            }
            if (shot && isCodingSession(changed)) {
              const isFirst = picture === undefined;
              picture = await savePicture(chat.folder, shot, picture).catch(() => undefined);
              if (picture && isFirst) run.emit({ type: 'notice', text: `I saved a picture of the app for the README: ${picture}.` });
            }
          }
          const untidy = hasTidied ? [] : await withTrialsLeft(chat.folder, changed);
          if (untidy.length > 0) {
            hasTidied = true;
            run.emit({ type: 'notice', text: `I remove my trial lines before I finish: ${untidy.join(', ')}.` });
            return { reached: false, missing: tidyFirst(untidy), isReminder: true };
          }
          if (!hasTriedInstall && !isLowSpec(deps.settings)) {
            hasTriedInstall = true;
            const wrong = await wrongWithInstall(chat.folder, changed, (command) => runCheck(command, chat.folder, safeEnv(deps), run.abort.signal));
            run.abort.signal.throwIfAborted();
            if (wrong) {
              run.emit({ type: 'notice', text: 'A plain "npm install" fails in this project, because its packages do not fit together. I correct that.', details: wrong });
              return { reached: false, missing: fixInstall(wrong), isReminder: true };
            }
          }
          if (mission.check === undefined && !hasAskedForTests && !isLowSpec(deps.settings) && isCodingSession(changed) && (await lacksTests(mission.goal, chat.folder, chat.messages))) {
            hasAskedForTests = true;
            run.emit({ type: 'notice', text: 'This project has no unit tests yet, so nothing proves that it works. I write them before I finish.' });
            return { reached: false, missing: writeTests, isReminder: true };
          }
          // The word of the agent is not enough here either: tests that passed once can fail the next time.
          if (mission.check === undefined && (await hasOwnTests(chat.folder, chat.messages))) {
            const weak = hasStrengthened ? [] : await weakTests(chat.folder, changed);
            if (weak.length > 0) {
              hasStrengthened = true;
              run.emit({ type: 'notice', text: `These tests only look for words in the code: ${weak.join(', ')}. I replace them with ones that check what the program really does.` });
              return { reached: false, missing: strengthenTests(weak), isReminder: true };
            }
            run.emit({ type: 'progress', text: 'Running the tests of the project' });
            const env = safeEnv(deps);
            const tested = await tryTests(() => runCheck('npm test', chat.folder, env, run.abort.signal, QUIET_MS), isLowSpec(deps.settings) ? 1 : TIMES);
            run.abort.signal.throwIfAborted();
            if (tested.failed > 0) {
              run.emit({ type: 'notice', text: testedText(tested), ...(tested.output ? { details: tested.output } : {}) });
              return { reached: false, missing: fixTests(tested), isReminder: testRepairs++ < MOST_REPAIRS };
            }
            run.emit({ type: 'notice', text: testedText(tested) });
            shown += testedProof(tested);
          }
          // Only words changed since the work was confirmed, such as the README. Another look would find something else to doubt.
          const since = confirmedAt === undefined ? undefined : await undo.changedSince(confirmedAt).catch(() => undefined);
          const isConfirmed = since?.every(isDocument) ?? false;
          const verdict = isConfirmed ? { reached: true, missing: '' } : await this.verify(mission, chat, run, deps, summary, changed, shown, earlier);
          confirmedAt = verdict.reached && isKept ? (isConfirmed ? confirmedAt : await undo.latest().catch(() => undefined)) : undefined;
          // Weak computers write only a short report, because every round takes them minutes.
          if (!verdict.reached || isLowSpec(deps.settings) || !isCodingSession(changed)) return verdict;
          const missing = await missingFor(chat.folder, mission.explained, picture);
          if (missing.length === 0) return verdict;
          if (handovers++ < MOST_HANDOVERS) {
            run.emit({ type: 'notice', text: 'The work is checked. I still explain it and complete the README.' });
            return { reached: false, missing: handOverFirst(missing), isReminder: true };
          }
          run.emit({ type: 'notice', text: `The app works, but the explanation is not complete: ${missing.join('; ')}.` });
          return verdict;
        },
        takeNews: () => current.moved ?? (current.board.hasOrders(LEAD) ? current.board.newsFor(LEAD) : undefined),
        maxRounds: () => loadSettings().agents.maxRounds,
        isTooLong: () => time.isUp,
        onChange: async (next) => {
          // The end is told once everything belongs to it: the files, and the question for the next request.
          if (next.state === 'working') this.tell({ type: 'mission', mission: { ...next } });
          await this.desk.save(chat);
        },
        });
      });
    } catch (error) {
      const wasStopped = run.abort.signal.aborted;
      Object.assign(mission, { state: 'paused', note: wasStopped ? 'Stopped.' : errorText(error) });
      run.emit(wasStopped ? { type: 'notice', text: 'Stopped.' } : { type: 'error', message: errorText(error) });
    } finally {
      clearInterval(clock);
      await this.team?.stopAll();
      this.team = undefined;
      await browser.close();
      await stopHangingTests(chat.folder, startedAt).catch(() => undefined);
      const isKept = await undo.save('After the last round').catch(() => false);
      const changed = isKept && start ? await undo.changedSince(start).catch(() => undefined) : undefined;
      if (mission.state === 'done') mission.followUp = await followUp(deps.llama, { ...mission, messages: chat.messages }, run.abort.signal);
      if (!mission.isTest && !mission.isClaimed && !mission.isInherited && (mission.state === 'done' || outcome.end === 'stuck')) {
        // After another model got stuck, only the time since then belongs to this one.
        const worked = (mission.tried?.length ? 0 : (mission.workedMs ?? 0)) + Date.now() - startedAt;
        this.desk.onResult({ isRight: mission.state === 'done', isCoding: isCodingSession(changed ?? filesOf(chat.messages.slice(-1), chat.folder)), rounds: mission.round, minutes: worked / 60_000 });
      }
      chat.updatedAt = Date.now();
      // Every end is an answer: what came out, and where it is.
      if (mission.state !== 'working' && mission.note !== undefined && !mission.note.includes('Files written in') && !(mission.isSaid && !changed?.length)) mission.note = `${mission.note}\n\n${filesLine(chat.messages.slice(-1), current.place, changed)}`;
      mission.workedMs = (mission.workedMs ?? 0) + Date.now() - startedAt;
      await this.desk.save(chat).catch((error: unknown) => console.error('Could not save the mission', error));
      this.current = undefined;
      const goesOn = !run.abort.signal.aborted && (outcome.end === 'moved' ? await this.desk.onMoved(chat, current.moved ?? 'Go on.').catch(() => false) : outcome.end === 'stuck' && (await this.desk.onStuck(chat).catch(() => false)));
      this.desk.onEnd(run.abort.signal.aborted);
      this.tell({ type: 'mission', mission: { ...mission } });
      this.tell({ type: 'done' });
      if (mission.state !== 'working' && mission.state !== 'waiting' && !run.abort.signal.aborted && !goesOn && !mission.isTest) this.desk.onCall(mission.state);
      this.listeners.clear();
    }
  }

  /** Lets sub-agents start on parts that do not need each other. Returns what the main agent has to know about it. */
  private async handOut({ isLongTest }: Mission, goal: string, folder: string, run: Run, deps: Dependencies): Promise<string> {
    const { team } = this;
    if (!team || !mayHaveParts(goal)) return '';
    run.emit({ type: 'progress', text: 'Looking for parts that can be done at the same time' });
    // Without a plan, the main agent does it alone or hands out work by itself.
    const parts = isLongTest ? safeParts(PACMAN_PARTS, folder) : await planParts(deps.llama, goal, folder, await namesIn(folder), run.abort.signal).catch(() => []);
    run.abort.signal.throwIfAborted();
    if (parts.length === 0) return '';
    const names = parts.map(({ title }) => `"${title}"`).join(', ');
    run.emit({ type: 'answer', text: `This has ${parts.length} parts that do not need each other, so sub-agents work on them at the same time: ${names}. I check everything at the end.` });
    team.hand(parts.map(({ title, files, task }) => ({ title, kind: 'code' as const, files, task: `${task}\n\nThe whole goal, only so that you know what your part belongs to:\n${goal}` })));
    return `\n\nSub-agents have already done these parts, and their reports are above: ${names}. Do not do them again. Look at their files, run them to check them, correct what is wrong, and do what is still missing. Then report.`;
  }

  private async confirmFolder(run: Run, folder: string): Promise<boolean> {
    const inside = (await namesIn(folder)).slice(0, 25).join(', ') || 'nothing, it is empty';
    return (await run.ask('Is this the right folder?', `${folder}\n\nIn it: ${inside}\n\nWith yes, the agents read, create and change files there.`, [{ value: 'yes', label: 'Yes, work here' }, { value: 'no', label: 'No' }])) === 'yes';
  }

  /** The conversation of the model belongs to a folder, so it starts a new one there. Nothing that the user said gets lost. */
  private moveTo(chat: Chat, folder: string, text: string): void {
    const { current } = this;
    if (!current) return;
    const open = current.board.hasOrders(LEAD) ? `\n${current.board.newsFor(LEAD) ?? ''}` : '';
    current.moved = `${text}${open}`;
    chat.folder = folder;
    chat.sessionId = undefined;
    current.round?.abort.abort();
  }

  /** Prepares the main agent with its tools. The result lets it work for one round. */
  private mainAgent(chat: Chat, run: Run, deps: Dependencies, policy: AgentPolicy, browser: AgentBrowser): (prompt: string) => Promise<RoundResult> {
    const isLight = isLowSpec(deps.settings);
    const canBrowse = !isLight && hasBrowser();
    const limit = helperLimit(deps.settings, deps.helperLlama?.model ?? (deps.llama.model && { ...deps.llama.model, ...(deps.llama.contextTokens ? { contextTokens: deps.llama.contextTokens } : {}) }));
    // This agent writes the descriptions for pictures itself, so it also gets the skills for those that it can make.
    const skills = isLight ? undefined : activeSkills(deps.settings.skills, usableKinds());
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
    /** It wanted to end for a question once, and was sent back. */
    let hasAsked = false;
    const report = define(
      'report',
      'End your work. "reached": the goal is reached, and summary names the proof for every part. "needs_user": you cannot go on without the user, and summary says exactly what you need, with the question itself.',
      { status: z.enum(['reached', 'needs_user']), summary: z.string().min(1).max(4_000), explanation: z.string().max(8_000).optional().describe('Needed after you built or changed a program: for the user, in plain words and short paragraphs, what you built, how it works, what you decided and why, what went wrong and how you solved it, what you tested, and what does not work yet'), next: z.array(z.string().max(120)).max(3).optional().describe('Up to 3 short ideas how the user could improve or extend the result, written as requests to you') },
      async (input) => {
        if (board.hasOrders(LEAD)) return ok(`${board.newsFor(LEAD) ?? ''}\nDo this first. Then report.`);
        const busy = team?.busy ?? [];
        if (busy.length > 0) return ok(`Your sub-agents are still working: ${busy.map(({ title }) => title).join(', ')}. Use team with "wait" and check their results first, or stop them.`);
        // Small models rather report a login than hand it over, so the app does it for them.
        if (input.status === 'needs_user' && (await browser.needsUser())) {
          const { text, source } = await browser.use({ action: 'login' });
          return ok(`${onOutside(textPart(text, 1, PAGE_CHARS), source)}\nThe user was asked and is done. Go on with the goal now.`);
        }
        const instead = input.status === 'needs_user' && !isLight ? askInstead(input, { hasAsked, isRefused: policy.denied.size > 0 }) : undefined;
        if (instead) {
          hasAsked = true;
          return ok(instead);
        }
        if (input.explanation && chat.mission) chat.mission.explained = input.explanation;
        result.report = input.status === 'needs_user' ? { ...input, summary: withQuestion(input.summary, input.explanation) } : input;
        return ok('Noted. Stop here with one short sentence.');
      },
    );
    const step = { action: z.enum(['open', 'read', 'find', 'click', 'type', 'choose', 'press', 'scroll', 'back', 'login', 'watch']), url: z.string().optional(), ref: z.string().optional(), text: z.string().optional(), seconds: z.number().int().min(5).max(180).optional(), list: z.string().optional() };
    const handsOut = { wasTold: false };
    const browserTool = (own: AgentBrowser) => define(
      'browser',
      'Use a real browser window. open (url), click (ref), type (ref, text), choose (ref, text), press (text: a key), scroll (text: up or down), back, find (text: shows lines with a word, also in long menus), read (the whole page again), login (the user signs in, or shows that a person is there), watch (seconds, list: heading of one list, text: name of a number such as MC): follows live prices for that time and calculates who moved most and who is rising fastest. ' +
        'Returns the page as a list with refs such as e12, and after an action on the same page only what changed. Put steps that you already know into "then", such as type and then press Enter, because that is much faster.',
      { ...step, then: z.array(z.object(step)).max(MAX_STEPS).optional(), part: z.number().int().min(1).default(1) },
      async ({ part, ...call }) => {
        // Several lists are quicker with several agents, and small models forget to hand them out.
        if (own === browser && call.action === 'watch' && limit > 1 && !handsOut.wasTold) {
          const lists = (await own.lists()).slice(0, limit);
          handsOut.wasTold = true;
          if (lists.length > 1) return ok(`This page has ${lists.length} lists: ${lists.join(', ')}. Do not watch them one after another. Call ${PREFIX}delegate now with one "research" task for each list, such as: Use the browser with action "watch", list "${lists[0] ?? ''}", seconds ${call.seconds ?? 60}, and report the names, values and changes exactly. The tabs of the sub-agents start on this page.`);
        }
        // Only a longer page is read in parts, so nothing is done twice.
        const { text, source, fromApp = '' } = part > 1 ? await own.use({ action: 'read' }) : await own.use(call);
        return ok(onOutside(textPart(text, part, PAGE_CHARS), source) + fromApp);
      },
    );
    const coinTool = define(
      'coins',
      'Crypto coins with market cap and price changes of the last 5 minutes, hour and day, already ranked, without a login. From the open data of DEX Screener. The user sees graphs. Use it for questions about coins, and when a trading website does not let you in.',
      { list: z.enum(['trending', 'new']).default('trending'), chain: z.string().regex(/^[a-z0-9-]{2,30}$/).default('solana') },
      async ({ list, chain }) => {
        const { text, chart } = await lookUpCoins(list, chain, run.abort.signal);
        if (chart) run.emit({ type: 'market', chart });
        return ok(onOutside(text, COIN_SOURCE));
      },
    );
    // A tab of its own, so that the page of the main agent stays where it is.
    const collecting = browser.tab((title, body, options, warning) => run.ask(title, body, options, warning));
    const collect = collectTool(chat.folder, (url) => collecting.openFor(url), onOutside);
    const findFolder = define(
      'find_folder',
      'Find a folder of the user on this computer by its name, also if it is written a bit differently, such as "top 10 money" for top-10-money. Returns the full paths and what is in them.',
      { name: z.string().min(2).max(120) },
      async ({ name }) => {
        const found = await namedFolders(`folder ${name}`);
        if (found.length === 0) return ok(`No folder called "${name}" was found in Documents, Desktop, Downloads or next to this app. Ask the user where it is.`);
        const lines = await Promise.all(found.map(async (folder) => `${folder}\n  in it: ${(await namesIn(folder)).slice(0, 25).join(', ') || 'nothing'}`));
        return ok(`${lines.join('\n')}\nTo work in one of them, call go_to_folder with its path. Now you are in ${chat.folder}.`);
      },
    );
    const goToFolder = define(
      'go_to_folder',
      'Go to another folder of the user to work there. Use it when the user names a folder or a path. Files can only be written in the folder where you are.',
      { path: z.string().min(1).max(400).describe('The whole path, such as one from find_folder') },
      async ({ path: wanted }) => {
        const folder = path.resolve(chat.folder, wanted.replace(/^~(?=[\\/]|$)/, os.homedir()));
        if (!(await stat(folder).then((s) => s.isDirectory(), () => false))) return ok(`There is no folder ${folder}. Look for it with find_folder.`);
        const names = await namesIn(folder);
        const inside = names.slice(0, 25).join(', ') || 'nothing, it is empty';
        if (path.resolve(folder) === path.resolve(chat.folder)) return ok(`You are in ${folder} already. In it: ${inside}`);
        if (chat.mission?.isTest) return ok(`This is a test. Stay in ${chat.folder} and write the files there. Do not go to another folder.`);
        if (!isWorkplace(folder)) return ok(`${folder} belongs to the system or holds everything of the user, so agents do not work there. You may read files in it. Ask for a folder further inside.`);
        // The user named it, so there is nothing to ask. A guess of the model has to be confirmed.
        const said = chat.messages.filter(({ role }) => role === 'user').flatMap(({ parts }) => parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])));
        const named = (await Promise.all([...said, chat.mission?.goal ?? ''].map((text) => namedFolders(text)))).flat();
        if (!named.some((name) => path.resolve(name) === folder) && !(await this.confirmFolder(run, folder))) return ok('This is not the right folder. Ask the user for the right one with report "needs_user".');
        this.moveTo(chat, folder, `Go on in ${folder}.`);
        return ok('Going there.');
      },
    );
    const askUser = define(
      'ask_user',
      'Ask the user one short question with 2 to 4 answers to click, and wait for the answer. Only for what changes the result and what you cannot find out yourself, best before the work starts.',
      { question: z.string().min(1).max(300), options: z.array(z.string().min(1).max(80)).min(2).max(4) },
      async ({ question, options }) => {
        // Anybody may answer with a click, in text or by voice. Without an answer, the work goes on.
        const { value, text } = await run.askFreely(question, 'Click an answer, or type or say one below. After 2 minutes, the main agent decides by itself.', [...options.map((option, i) => ({ value: String(i), label: option })), { value: DECIDE, label: 'You decide' }], ANSWER_MS);
        if (text !== undefined) return ok(`The user answered: ${text}`);
        return ok(value === undefined || value === DECIDE ? 'The user leaves it to you. Decide sensibly and go on. This is no permission: deleting, replacing, installing, publishing and paying still need a yes.' : `The user chose: ${options[Number(value)] ?? ''}`);
      },
    );
    // Every tool costs a weak computer time at the start, so it only gets what it needs.
    const board = this.current?.board ?? new TeamBoard(chat.folder);
    const breather = this.current?.breather ?? new Breather(Date.now, loadSettings().limitsPower);
    const team = limit > 0 ? new TeamLead({ breather, chatId: chat.id, folder: chat.folder, run, deps, policy, limit, mainTokens: () => chat.contextUsed ?? 0, onOutside, onDecided, ...(canBrowse ? { browse: (who: Run) => {
      const tab = browser.tab((title, body, options, warning) => who.ask(title, body, options, warning));
      return { tools: [browserTool(tab), coinTool], close: () => tab.close() };
    } } : {}) }, undefined, board) : undefined;
    this.team = team;
    const extra = [...(team?.tools() ?? []), report, ...(isLight ? [] : [askUser, findFolder, goToFolder, coinTool]), ...(canBrowse ? [browserTool(browser), collect] : []), ...(this.desk.extraTools?.(run, chat) ?? [])];
    const server = createTools({
      run, memory: deps.settings.memory ? deps.memory : undefined, library: deps.library, chats: deps.chats, chatId: chat.id, messages: chat.messages, llama: deps.llama, onOutside, extra,
      switches: { read: () => ({ web: 'ask', files: 'ask', commands: 'ask' }), change: () => undefined },
      only: ['web_search', 'web_fetch', ...(isLight ? [] : ['chat_search', 'remember', 'model_search', 'model_download', 'model_move', 'model_delete'])], ...(isLight ? { direct: [] } : {}),
    });
    const role = { systemPrompt: isLight ? LOW_SPEC_AGENT : mainPrompt(limit, canBrowse), tools: ['Read', 'Write', 'Edit', 'Glob', ...(isLight ? [] : ['Grep']), 'Bash', ...(skills?.ids.length ? ['Skill'] : [])], server, policy, isKept: true, breathe: breather.hook(run.abort.signal), onStuck: () => {
        result.isCircling = true;
        this.current?.round?.abort.abort();
      }, onLost: () => {
        result.isLost = true;
        this.current?.round?.abort.abort();
      }, ...(skills ? { skills } : {}),
      ...(limit > 0 ? { contextTokens: sharesOf(deps.llama.contextTokens ?? CONTEXT.min, limit).main } : {}), team: { guard: board.guard(LEAD), tell: board.tell(LEAD) }, onDecided: onDecided('Main agent') };
    /** Every step of the earlier rounds. */
    const before = new Set<string>();
    policy.onRefusedOften = () => (result.isRefused = true);
    return async (given) => {
      result = { usedTools: false };
      const steps: string[] = [];
      // It stopped while others were still working, so their reports come with the next round.
      const reports = team ? await team.wait() : '';
      const prompt = reports ? `${given}\n\nReports of your sub-agents:\n${reports}` : given;
      let failures = 0;
      // A run of its own, so that a round can end without ending the mission.
      const round = run.helper('', (event) => {
        if (event.type === 'tool') {
          result.usedTools = true;
          result.said = undefined;
          if (event.call.name !== `${PREFIX}report`) steps.push(JSON.stringify([event.call.name, event.call.input]));
        }
        if (event.type === 'text') result.said = `${result.said ?? ''}${event.text}`;
        if (event.type === 'error') result.error = event.message;
        if (event.type === 'tool_result') failures = event.isError ? failures + 1 : 0;
        run.emit(event);
        if (failures >= MAX_FAILURES) round.abort.abort();
      });
      if (this.current) this.current.round = round;
      try {
        const work = () => relay(ask(prompt, agentOptions(chat, round, deps, role)), round, (id) => (chat.sessionId = id), undefined, () => result.report !== undefined, deps.llama);
        await work();
        if (isUnheard(result) && !round.abort.signal.aborted) await work();
      } catch (error) {
        if (error instanceof Repeating) {
          // One attempt is over, not the work. The next one gets a hint, and after that another model goes on.
          result.isCircling = true;
          result.error = STOPPED_REPEATING;
          round.abort.abort();
          run.emit({ type: 'notice', text: 'The model wrote the same thoughts again and again, so the app stopped this attempt. It goes on in another way.' });
        }
        // Ended on purpose, because it failed too often or took too long.
        if (run.abort.signal.aborted || !round.abort.signal.aborted) throw error;
      } finally {
        run.release(round);
      }
      result.isRepeat = steps.length > 0 && steps.every((step) => before.has(step));
      for (const step of steps) before.add(step);
      if (this.current?.moved !== undefined) return { ...result, hasMoved: true };
      if (this.current?.isSilent) {
        this.current.isSilent = undefined;
        result.isCircling = true;
        result.error = 'you gave no sign of life for minutes';
      }
      if (result.isCircling && !result.report) result.error ??= 'you did the same step again and again';
      if (failures >= MAX_FAILURES) result.error = `${MAX_FAILURES} actions in a row failed`;
      return result;
    };
  }

  private async verify(mission: Mission, chat: Chat, run: Run, deps: Dependencies, summary: string, changed: string[], shown: string, earlier?: string): Promise<Verdict> {
    if (mission.check) {
      run.emit({ type: 'progress', text: `Checking with: ${mission.check}` });
      const { isGood, output } = await runCheck(mission.check, chat.folder, safeEnv(deps), run.abort.signal);
      run.abort.signal.throwIfAborted();
      run.emit({ type: 'notice', text: `The check "${mission.check}" ${isGood ? 'succeeded' : 'failed'}.`, ...(output ? { details: output } : {}) });
      if (!isGood) return { reached: false, missing: `the command "${mission.check}" failed:\n${output}` };
    }
    run.emit({ type: 'phase', phase: 'checking' });
    run.emit({ type: 'progress', text: 'Checking whether the goal is reached' });
    const work = workOn(mission.goal, chat.messages);
    try {
      const verdict = await judge(deps.llama, mission.understood ? `${mission.goal}\n(What the user means, as the agent said at the start: ${mission.understood})` : mission.goal, summary, proofOf(work) + (await filesNow(chat.folder, [...new Set([...filesOf(work, chat.folder), ...changed])])) + shown, `The agent works in the folder ${chat.folder}, and all its commands start there. In it now: ${(await namesIn(chat.folder)).slice(0, 60).join(', ') || 'nothing'}`, run.abort.signal, earlier);
      run.emit({ type: 'notice', text: verdict.reached ? 'A second look confirmed that the goal is reached.' : `A second look found something missing: ${verdict.missing}`, ...(verdict.parts?.length ? { details: proofList(verdict.parts) } : {}) });
      return verdict;
    } catch (error) {
      run.abort.signal.throwIfAborted();
      run.emit({ type: 'notice', text: `The goal could not be checked a second time: ${errorText(error)}` });
      // A command that succeeded is proof enough. Without one, the word of the agent is not.
      return { reached: mission.check !== undefined, missing: 'the proof could not be checked. Look at the result once more and report again.' };
    }
  }
}

/** Every part of the goal with its proof, for the user. */
const proofList = (parts: { part: string; proof: string; isDone: boolean }[]): string => parts.map(({ part, proof, isDone }) => `${isDone ? '✓' : '✗'} ${part}\n   ${proof || 'no proof'}`).join('\n');

/** For programs of the project that the app runs itself. They must not see the key of the engine. */
export const safeEnv = ({ llama, settings }: Pick<Dependencies, 'llama' | 'settings'>): Record<string, string> =>
  Object.fromEntries(Object.entries(agentEnv(llama, llama.contextTokens ?? CONTEXT.min, settings)).filter(([name]) => name !== 'ANTHROPIC_AUTH_TOKEN'));

/** The check runs without asking again, so it must be harmless. */
export function assertHarmless(check: string): void {
  if (judgeCommand(check).kind !== 'normal') throw new HttpError(400, 'The check command must not delete, move or change things. Use one that only tests, such as "npm test".');
}
