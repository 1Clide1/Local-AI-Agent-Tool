import { existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { YESES_FOR_GOOD, type AgentAction, type AgentSettings } from '../../shared/agents.js';
import { featuresOf } from '../agent/features.js';
import { PREFIX } from '../agent/moreTools.js';
import { textOf } from '../../shared/textOf.js';
import { onlyShows } from '../agent/guardrails.js';
import { OwnFiles } from './ownFiles.js';
import { startsIn, stopsOnlyOwn, type Start } from './ownPrograms.js';

export const ACTION_NAMES: Record<AgentAction, string> = {
  read: 'Reading files', files: 'Creating and editing files', commands: 'Running commands', web: 'Searching and reading the web', browser: 'Using the browser', media: 'Making pictures and videos',
};

/** What a tool call needs. A command that goes to the internet needs two. */
export function actionsOf(tool: string, input: Record<string, unknown>): AgentAction[] {
  if (tool === `${PREFIX}browser`) return ['browser'];
  if (tool === `${PREFIX}web_collect`) return ['browser', 'files'];
  if (tool === `${PREFIX}coins`) return ['web'];
  if (tool === `${PREFIX}make_media`) return ['media'];
  const features = featuresOf(tool, input);
  return features.length > 0 ? features : ['read'];
}

const INSTALLS = /\b(npm|pnpm|yarn|bun|pip[23x]?|uv|cargo|gem|go|composer|dotnet|apt(-get)?|dnf|brew)\s+(?:-\S+\s+(?:[^-\s]\S*\s+)?)*?(ci|i|install|add|get|tool install)\b|\b(pnpm\s+dlx|bunx|uvx)\b|\bpython[23]?\s+-m\s+pip\s+install\b/i;
const NPX = /\bnpx\s+(?:-\S+\s+)*([@\w./-]+)/gi;
const LOCAL_ADDRESS = /https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(?=[/\s"']|$)\S*/gi;
/** How curl is told what to show, such as the number of the answer. The sign in it could otherwise hide an address. */
const SHOWN_BY_CURL = /%\{(?:http_code|response_code|content_type|num_redirects|time_\w+|size_\w+|speed_\w+)\}/g;
/** A line of code that reads the answer. Its names, such as json.load, look like addresses. */
const READER = /\b(?:python\d?|node)\s+-(?:c|e|p)\s+("(?:[^"\\]|\\[\s\S])*"|'[^']*')/gi;
const withoutReaders = (command: string): string => command.replace(READER, (whole, code: string) => (onlyShows(code.slice(1, -1)) ? '' : whole));
const LONG_ADDRESS = 300;
const LOOKS_LIKE_ADDRESS = /:\/\/|[\w-]+\.[a-z]{2,}\b|\d+\.\d+\.\d+\.\d+|[$`%]/i;
const TO_INTERNET = /\b(curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod|start-bitstransfer|scp|sftp|ssh|ftp|nc|ncat|netcat|telnet)\b/i;

/** Extra reasons to ask, because agents work for a long time without anyone watching. */
export function riskOf(command: string, folder: string, hasReadWeb: boolean): string | undefined {
  const tools = [...command.matchAll(NPX)].map(([, name = '']) => name.replace(/(?<=.)@.*$/, ''));
  const isUnknown = tools.some((name) => !existsSync(path.join(folder, 'node_modules', '.bin', path.basename(name))));
  if (INSTALLS.test(command) || isUnknown) return 'This installs or downloads programs from the internet.';
  // Programs on this computer may be tried out, as long as no other address is involved.
  const rest = withoutReaders(command.replace(LOCAL_ADDRESS, '')).replace(SHOWN_BY_CURL, '').replace(/\bpython\d?\s+-m\s+json\.tool\b/gi, '');
  const isLocalOnly = rest !== command && !LOOKS_LIKE_ADDRESS.test(rest);
  if (hasReadWeb && !isLocalOnly && TO_INTERNET.test(command)) return 'The agents read websites before this, and the command contacts the internet. Check that it does what you want.';
  return undefined;
}

/** The rules for one mission. Shared by the main agent and its sub-agents. */
export class AgentPolicy {
  hasReadWeb = false;
  private readonly startedAt = Date.now();
  readonly ownFiles = new OwnFiles();
  /** Keeps copies of files before they are replaced, so that nothing is lost. */
  keepCopies?: (files: string[]) => Promise<boolean>;
  /** How often agents were corrected because they were about to work outside of the chosen folder. */
  strays = 0;
  /** A website tried to give orders. From then on, every action asks. */
  isWary = false;
  /** Kinds of actions that the user allowed until the work ends. */
  private readonly granted = new Set<AgentAction>();

  /** Critical actions that the user said no to during this work. A new message of the user clears them. */
  readonly denied = new Set<string>();
  /** The agents kept asking for what the user does not want. Then the work stops until the user says something. */
  onRefusedOften?: () => void;

  /** The command only stops what these agents started during this work, such as their test server. */
  stopsOwn = (command: string): Promise<boolean> => (this.isWary ? Promise.resolve(false) : stopsOnlyOwn(command, this.startedAt, this.starts));
  private readonly starts: Start[] = [];
  /** An allowed command begins now. */
  noteStart(command: string): void {
    const commands = startsIn(command);
    if (commands.length > 0) this.starts.push({ at: Date.now(), commands });
  }

  /** Ends when all agents may go on. They wait while the user does something in the browser. */
  hold?: () => Promise<void>;

  constructor(private readonly settings: () => AgentSettings, private readonly save?: (settings: AgentSettings) => void) {}

  /** What the user decided for a tool call: the strictest of everything that it needs. */
  decide(tool: string, input: Record<string, unknown>): { permission: 'ask' | 'allow' | 'off'; off?: AgentAction } {
    // Handing out work and reporting change nothing. What a sub-agent does is checked by itself.
    if (tool === `${PREFIX}delegate` || tool === `${PREFIX}team` || tool === `${PREFIX}report` || tool === `${PREFIX}ask_user` || tool === `${PREFIX}go_to_folder` || tool === `${PREFIX}remember`) return { permission: 'allow' };
    const { permissions } = this.settings();
    const actions = actionsOf(tool, input);
    const off = actions.find((action) => permissions[action] === 'off');
    if (off) return { permission: 'off', off };
    return { permission: !this.isWary && actions.every((action) => permissions[action] === 'allow' || this.granted.has(action)) ? 'allow' : 'ask' };
  }

  /** The file did not exist when this work began, such as one that "npm init" made. */
  async isMadeNow(file: string): Promise<boolean> {
    // The start is cut to a whole millisecond. A file from the same one may be older, and then it belongs to the user.
    return stat(file).then(({ birthtimeMs }) => birthtimeMs >= this.startedAt + 1, () => false);
  }

  /** One answer for a whole kind of action, so that the user is not asked for every single one. */
  grant(tool: string, input: Record<string, unknown>): void {
    for (const action of actionsOf(tool, input)) this.granted.add(action);
  }

  /** Counts a yes of the user. Returns what stays allowed for good from now on, because it was a yes often enough. */
  countYes(tool: string, input: Record<string, unknown>): AgentAction[] {
    if (this.isWary || !this.save) return [];
    const now = this.settings();
    const open = [...new Set(actionsOf(tool, input))].filter((action) => now.permissions[action] === 'ask');
    if (open.length === 0) return [];
    const yeses = { ...now.yeses };
    for (const action of open) yeses[action] = (yeses[action] ?? 0) + 1;
    const forGood = open.filter((action) => (yeses[action] ?? 0) >= YESES_FOR_GOOD);
    this.save({ ...now, yeses, permissions: { ...now.permissions, ...Object.fromEntries(forGood.map((action) => [action, 'allow' as const])) } });
    return forGood;
  }

  /** Such as "Allow running commands until this work ends". Not offered once a website tried to give orders. */
  grantLabel(tool: string, input: Record<string, unknown>): string | undefined {
    if (this.isWary) return undefined;
    return `Allow until this work ends: ${actionsOf(tool, input).map((action) => ACTION_NAMES[action].toLowerCase()).join(', ')}`;
  }

  risk(tool: string, input: Record<string, unknown>, folder: string): string | undefined {
    if (tool === 'Bash') return riskOf(textOf(input.command), folder, this.hasReadWeb);
    const url = textOf(input.url);
    // Searches on the web need far less. File content would need more.
    if (this.hasReadWeb && url.length > LONG_ADDRESS) return 'This address is unusually long and could carry your data to the website.';
    return undefined;
  }
}
