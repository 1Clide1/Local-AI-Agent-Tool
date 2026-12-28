import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { CanUseTool } from '@anthropic-ai/claude-agent-sdk';
import type { PromptOption } from '../../shared/types.js';
import { formatMinutes } from '../../shared/duration.js';
import { ROOT } from '../config.js';
import { featuresOf, type Switches } from './features.js';
import { isOrdinaryOutside, isReallyInside, judgeCommand, onlyMakesFiles, mayHoldSecrets, runsHarmfulScript, withoutNewFiles } from './guardrails.js';
import { PREFIX, realCall } from './moreTools.js';
import type { Run } from './run.js';
import { isOwnSkill } from './skills.js';
import type { TimedPass } from './timedPass.js';
import { textOf } from '../../shared/textOf.js';
import { hook } from './hook.js';
import { YESES_FOR_GOOD } from '../../shared/agents.js';
import { programsHitBy, stopsTheApp } from '../agents/ownPrograms.js';
import { ACTION_NAMES, type AgentPolicy } from '../agents/policy.js';
import { strayHint, strayPlace } from '../agents/stray.js';

const TITLES: Record<string, string> = {
  mcp__harness__create_media: 'Make a picture or video?',
  Write: 'Create a file?',
  Edit: 'Edit a file?',
  Bash: 'Run a command?',
  Read: 'Read a file?',
  Glob: 'Look for files?',
  Grep: 'Search in files?',
  Skill: 'Use a skill?',
  mcp__harness__library_search: 'Search your saved pages?',
  mcp__harness__library_read: 'Read a saved page?',
  mcp__harness__chat_search: 'Search your other chats?',
  mcp__harness__browser: 'Use the browser?',
  mcp__harness__make_media: 'Make a picture or video? The agents pause for one to two minutes.',
};

const ONCE: PromptOption = { value: 'allow', label: 'Allow once' };
const DENY: PromptOption = { value: 'deny', label: 'Deny' };

const LOOKING = { Read: true, Glob: true, Grep: true };
const SECRETS = 'This may show passwords or keys to the model.';

/** The input of a tool as readable lines for a question. */
function describe(input: Record<string, unknown>): string {
  return Object.entries(input)
    .map(([key, value]) => `${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`)
    .join('\n');
}

interface Question {
  title: string;
  /** Set for anything risky. These questions are never skipped, unless `isOutside` is set. */
  warning?: string;
  /** Only a new file or a small edit in an ordinary place outside the chosen folder. This has a timed permission of its own. */
  isOutside?: true;
  /** An existing file inside the chosen folder that would lose its content. */
  replaces?: string;
}

/** An edit can swap out nearly everything in a file, which is a replacement in all but name. */
async function replacesMost(file: string, input: Record<string, unknown>): Promise<boolean> {
  const old = textOf(input.old_string);
  const text = await readFile(file, 'utf8').catch(() => '');
  const count = input.replace_all && old ? text.split(old).length - 1 : 1;
  return old.length * count > text.length / 2;
}

/** The title, text and warning of the question that the user sees before a tool runs. */
async function questionFor(tool: string, input: Record<string, unknown>, folder: string): Promise<Question> {
  const title = TITLES[tool] ?? `Use ${tool}?`;
  if (tool === 'Bash') {
    const command = textOf(input.command);
    // A script that deletes comes first, whatever else the command does.
    if (await runsHarmfulScript(folder, command)) {
      return { title, warning: 'This script contains code that deletes files or changes the system.' };
    }
    const verdict = judgeCommand(withoutNewFiles(command, folder));
    if (verdict.kind !== 'normal' && !(await onlyMakesFiles(command, folder))) return { title, warning: verdict.reason };
    return { title, warning: mayHoldSecrets(input) ? SECRETS : undefined };
  }
  if (tool in LOOKING && mayHoldSecrets(input)) return { title, warning: SECRETS };
  if (tool === 'Write' || tool === 'Edit') {
    const target = textOf(input.file_path);
    const file = path.resolve(folder, target);
    const isOutside = !(await isReallyInside(folder, target));
    const where = isOutside ? ' It is outside the chosen folder.' : '';
    if (tool === 'Write' && existsSync(file)) return { title: 'Replace a file?', warning: `What is in ${path.basename(file)} now will be deleted, and this replaces everything in it.${where}`, ...(isOutside ? {} : { replaces: file }) };
    if (tool === 'Edit' && (await replacesMost(file, input))) return { title, warning: `Most of what is in ${path.basename(file)} now will be deleted and replaced.${where}`, ...(isOutside ? {} : { replaces: file }) };
    if (isOutside) {
      if (await isOrdinaryOutside(folder, target, ROOT)) return { title, warning: 'This file is outside the chosen folder.', isOutside };
      return { title, warning: 'This file is outside the chosen folder, in a place that needs care.' };
    }
  }
  return { title };
}

const DENIED =
  'The user did not allow this. Do not try another way to do it. Continue without it if you can, otherwise ask them what they want instead.';

const CRITICAL_DENIED =
  'The user said no to this critical action, so it stays undone. Do not reach the same result in another way, such as with another command, a script or another tool. Go on with what does not need it. If the goal cannot be reached without it, stop and tell the user exactly that.';
const ALREADY_DENIED = 'The user already said no to exactly this, and was not asked again. ' + CRITICAL_DENIED;

const DELETES = /\b(?:rm|rmdir|rd|del|erase|unlink|shred|remove-item|ri|rimraf)\b([^;&|\n]*)/gi;
/**
 * What a critical action does, so that the same one is recognised when it comes again, also in other words. One model tried to stop a program
 * in three ways after a no: with the words the other way round, and with something harmless in front.
 */
function actionKeys(tool: string, input: Record<string, unknown>, folder: string): string[] {
  if (tool !== 'Bash') return [typeof input.file_path === 'string' ? `${tool === 'Read' ? 'read' : 'change'} ${path.resolve(folder, input.file_path).toLowerCase()}` : `${tool} ${JSON.stringify(input)}`];
  const command = textOf(input.command).replace(/\s+/g, ' ').trim();
  const deleted = [...command.matchAll(DELETES)].flatMap(([, words = '']) => (words.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map((word) => word.replace(/^["']|["']$/g, '')).filter((word) => word !== '' && !/^(?:-|\d?>)/.test(word)));
  const named = [...command.matchAll(/\b(?:pkill|killall)\s+(?:-\S+\s+)*("[^"]*"|'[^']*'|[^\s;&|]+)/gi)].map(([, name = '']) => `stop ${name.replace(/^["']|["']$/g, '')}`);
  return [command, ...named, ...programsHitBy(command).map((number) => `stop ${number}`), ...deleted.map((name) => `delete ${path.resolve(folder, name)}`)];
}

/** Small models sometimes ask for the same thing forever. After this many refusals in a row, the answer is stopped. */
const MAX_REFUSALS = 4;
const MOST_STRAYS = 6;

export interface Asking {
  run: Run;
  folder: string;
  switches: Switches;
  pass: TimedPass;
  /** For new files and small edits outside the chosen folder. */
  outsidePass: TimedPass;
  /** Where the files are that the user added to this chat. Adding one is a yes to reading it. */
  added?: string;
  /** Only in agents mode, where the user can allow kinds of actions for good. */
  policy?: AgentPolicy;
  onDecided?: (tool: string, input: Record<string, unknown>, isAllowed: boolean) => void;
  /** Whether a command would stop this app. */
  stopsApp?: (command: string) => Promise<boolean>;
  /** The keys that the user gave in this chat. */
  keys?: { usedBy: (command: string) => string[]; lend: (command: string) => string; isGone: (command: string) => boolean };
}

/** Turns the agent's permission requests into questions in the chat window. */
export function askForPermission({ run, folder, switches, pass, outsidePass, added, policy, onDecided, keys, stopsApp = stopsTheApp }: Asking): CanUseTool {
  /** Set when the user does not want the web for now, so that they are not asked again in this reply. */
  let webRefused = false;
  let refusals = 0;
  /** Critical actions that the user said no to. They are not asked again until the user says something new. */
  const denied = policy?.denied ?? new Set<string>();
  const isStopped = (): boolean => run.abort.signal.aborted;
  const refuse = (): void => {
    if (++refusals !== MAX_REFUSALS || isStopped()) return;
    run.emit({ type: 'notice', text: `The model kept asking after ${MAX_REFUSALS} refusals, so the app stopped it. Tell it what you want instead.` });
    policy?.onRefusedOften?.();
    run.abort.abort();
  };
  /** Questions wait for each other, because the answer to the first may cover the rest. */
  let queue: Promise<unknown> = Promise.resolve();

  const timedOption = (minutes: number, detail: string): PromptOption[] =>
    minutes > 0 ? [{ value: 'timed', label: `Ask again in ${formatMinutes(minutes)}`, detail }] : [];

  const askOutside = async (title: string, body: string, warning: string): Promise<boolean> => {
    if (outsidePass.isValid()) return true;
    const timed = timedOption(outsidePass.minutes(), 'Allows new files and small edits outside the chosen folder until then. Replacing, deleting and protected folders still ask.');
    const answer = await run.ask(title, body, [...timed, ONCE, DENY], warning);
    if (answer === 'timed') outsidePass.give();
    return answer === 'timed' || answer === 'allow';
  };

  const ask = async (title: string, body: string, isWeb: boolean): Promise<boolean> => {
    if (pass.isValid()) return true;
    if (isWeb && (webRefused || switches.read().web === 'off')) return false;
    const timed = timedOption(pass.minutes(), 'Allows web, folders, files and commands until then. Deleting and other risky actions still ask.');
    const forWeb = [{ value: 'off', label: 'Turn web access off' }];
    const answer = await run.ask(title, body, [...timed, ONCE, ...(isWeb ? forWeb : []), DENY]);
    if (answer === 'timed') pass.give();
    if (answer === 'off') switches.change({ web: 'off' });
    const allowed = answer === 'timed' || answer === 'allow';
    if (isWeb && !allowed) webRefused = true;
    return allowed;
  };

  /** Agents ask once for a kind of action, and the answer can cover the rest of the work. */
  const askForKind = async (rules: AgentPolicy, title: string, tool: string, input: Record<string, unknown>): Promise<boolean> => {
    if (rules.decide(tool, input).permission === 'allow') return true; // answered while this one waited
    const label = rules.grantLabel(tool, input);
    const answer = await run.ask(title, describe(input), [...(label ? [{ value: 'grant', label, detail: 'Deleting, installing and other critical actions still ask.' }] : []), ONCE, DENY]);
    if (answer !== 'grant' && answer !== 'allow') return false;
    if (answer === 'grant') rules.grant(tool, input);
    const forGood = rules.countYes(tool, input).map((action) => ACTION_NAMES[action].toLowerCase());
    if (forGood.length > 0) run.emit({ type: 'notice', text: `You said yes ${YESES_FOR_GOOD} times, so this stays allowed from now on: ${forGood.join(', ')}. Critical actions still ask. You can change it in Settings > Agents.` });
    return true;
  };

  return async (name, given) => {
    const { tool, input } = realCall(name, given);
    // Permanent rule: while a critical question is open, nobody goes on, also no sub-agent. Only the user ends this, never the time.
    await run.untilDecided();
    await policy?.hold?.();
    if (isStopped()) return { behavior: 'deny', message: DENIED };
    if (ASKS_ITSELF.includes(tool)) return { behavior: 'allow', updatedInput: given };
    if (tool === 'Skill' && isOwnSkill(textOf(input.skill))) return { behavior: 'allow', updatedInput: given };
    // The folder only exists once something was added.
    if (tool === 'Read' && added && existsSync(added) && (await isReallyInside(added, textOf(input.file_path)))) return { behavior: 'allow', updatedInput: given };
    // Corrected at once a few times. After that it is no mistake, and the user decides.
    const stray = policy && policy.strays < MOST_STRAYS ? strayPlace(tool, input, folder) : undefined;
    if (policy && stray) {
      policy.strays++;
      onDecided?.(tool, input, false);
      return { behavior: 'deny', message: strayHint(stray, folder) };
    }
    const { title, warning: found, isOutside, replaces } = await questionFor(tool, input, folder);
    const decided = policy?.decide(tool, input);
    // Permanent rule: replacing a file is like deleting it, so it asks. Only what the agents made during this work is their own.
    const isSafe = replaces !== undefined && policy !== undefined && (policy.ownFiles.isUntouched(replaces) || (decided?.permission === 'allow' && (await policy.isMadeNow(replaces)) && (await policy.keepCopies?.([replaces])) === true));
    const usual = isSafe ? undefined : found;
    if (decided?.off) {
      onDecided?.(tool, input, false);
      return { behavior: 'deny', message: `The user turned this off for agents: ${ACTION_NAMES[decided.off]}. Do not look for a way around it. Continue without it, or report that you need it.` };
    }
    const isOwnServer = usual !== undefined && tool === 'Bash' && policy !== undefined && (await policy.stopsOwn(textOf(input.command)));
    if (tool === 'Bash' && (await stopsApp(textOf(input.command)))) {
      onDecided?.(tool, input, false);
      return { behavior: 'deny', message: 'This program is this app itself or a part of it, so it is never stopped: all your work would end. Your own server is another program. Look up which one uses the port of your project.' };
    }
    if (name === 'Bash' && keys?.isGone(textOf(input.command))) return { behavior: 'deny', message: 'The app was closed since the user gave this key, so nobody has it any more. Ask the user to write it again.' };
    // Only for a command itself, because its text is replaced below.
    const lent = name === 'Bash' ? (keys?.usedBy(textOf(input.command)) ?? []) : [];
    const usesKey = lent.length > 0 ? `This uses what you gave as ${lent.map((key) => `$${key}`).join(' and ')}. Check where it goes.` : undefined;
    const warning = isOwnServer && !usesKey ? undefined : [usesKey, usual, policy?.risk(tool, input, folder)].filter(Boolean).join(' ') || undefined;
    const isWeb = tool !== 'Bash' && featuresOf(tool, input).includes('web');
    const acts = warning ? actionKeys(tool, input, folder) : [];
    if (acts.some((act) => denied.has(act))) {
      onDecided?.(tool, input, false);
      refuse();
      return { behavior: 'deny', message: ALREADY_DENIED };
    }
    let allowed: Promise<boolean>;
    if (warning && isOutside) {
      allowed = queue.then(() => askOutside(title, describe(input), warning));
      queue = allowed.catch(() => undefined);
    } else if (warning) {
      // Permanent rule: critical actions always ask. Never let a setting or an earlier answer skip this.
      allowed = run.ask(title, describe(input), [ONCE, DENY], warning).then((answer) => answer === 'allow');
    } else if (decided?.permission === 'allow') {
      allowed = Promise.resolve(true);
    } else if (policy) {
      allowed = queue.then(() => askForKind(policy, isWeb ? 'Search and read the web?' : title, tool, input));
      queue = allowed.catch(() => undefined);
    } else {
      allowed = queue.then(() => ask(isWeb ? 'Use the web to help with this?' : title, describe(input), isWeb));
      queue = allowed.catch(() => undefined);
    }
    const isYes = await allowed;
    // Another agent may have asked something critical meanwhile.
    if (isYes) await run.untilDecided();
    const isAllowed = isYes && !isStopped();
    onDecided?.(tool, input, isAllowed);
    if (isAllowed) {
      refusals = 0;
      if (tool === 'Bash') policy?.noteStart(textOf(input.command));
      if (tool === 'Write' || tool === 'Edit') policy?.ownFiles.note(tool, path.resolve(folder, textOf(input.file_path)), input);
      return { behavior: 'allow', updatedInput: keys && lent.length > 0 ? { ...given, command: keys.lend(textOf(input.command)) } : given };
    }
    // A question that ended because the work was stopped was never answered.
    if (!isStopped()) for (const act of acts) denied.add(act);
    refuse();
    return { behavior: 'deny', message: warning ? CRITICAL_DENIED : DENIED };
  };
}

/** These show their own question before they do anything. Turning a feature off needs none. */
export const ASKS_ITSELF = ['web_scrape', 'image_save', 'model_download', 'model_delete', 'model_move', 'change_feature', 'remember', 'change_voice'].map((name) => PREFIX + name);

/** Sends every other tool to `askForPermission`. Without this, reading inside the chosen folder would never ask. */
export const alwaysAsk = hook((input) => {
  if (input.hook_event_name !== 'PreToolUse' || ASKS_ITSELF.includes(realCall(input.tool_name, input.tool_input).tool)) return {};
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask' } };
});

/** Refuses commands that could ruin the computer, before any permission rule is looked at. */
export const blockDangerousCommands = hook((input) => {
  if (input.hook_event_name !== 'PreToolUse' || input.tool_name !== 'Bash') return {};
  const verdict = judgeCommand(textOf((input.tool_input as { command?: unknown }).command));
  if (verdict.kind !== 'blocked') return {};
  return {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: `Local AI Agent never runs this command because it ${verdict.reason}. Tell the user.`,
    },
  };
});
