import { isLowSpec, isSmallEnough } from './lowSpec.js';
import { leavesRam } from './load.js';
import { ENOUGH, accuracyOf, chanceOf } from './reliability.js';
import type { Attachment, ModelInfo, Settings } from './types.js';

/** What the agents of agents mode may do. Each can be asked for, allowed for good, or turned off. */
export type AgentAction = 'read' | 'files' | 'commands' | 'web' | 'browser' | 'media';
export type AgentPermission = 'ask' | 'allow' | 'off';

export interface AgentSettings {
  permissions: Record<AgentAction, AgentPermission>;
  /** After this many rounds without reaching the goal, the agents pause. */
  maxRounds: number;
  /** Model that the agents work with. Without one, the app picks an accurate one that can lead the most sub-agents. */
  model?: string;
  /** Sub-agents at the same time. */
  helpers?: number;
  /** Model of the sub-agents, if it is not the one of the main agent. */
  helperModel?: string;
  /** How often the user said yes to a kind of action. After a few times it stays allowed. */
  yeses?: Partial<Record<AgentAction, number>>;
  /** The user has chosen the permissions once. */
  isSetUp: boolean;
  /** Goals that the end of the app interrupted go on by themselves at the next start. */
  goesOn: boolean;
}

/** So many times yes means yes for good. Critical actions ask anyway. */
export const YESES_FOR_GOOD = 3;

export const DEFAULT_AGENTS: AgentSettings = {
  permissions: { read: 'ask', files: 'ask', commands: 'ask', web: 'ask', browser: 'ask', media: 'ask' },
  maxRounds: 50,
  isSetUp: false,
  goesOn: true,
};

const STRONG_GPU_GB = 8;
/**
 * Measured on an RTX 3070 with Qwen 3.5 4B, when every agent has read 9,400 tokens: four at once write 46 tokens per second each and
 * 173 together, five 40 and 186, six 35 and 196. After that, more agents only wait for each other and remember too little.
 */
export const MAX_HELPERS = 5;
export const DEFAULT_HELPERS = 2;

/** Why something does not work on a weak computer, in a few words. */
export const LOW_SPEC_REASONS = {
  browser: 'Needs a larger model and more memory than this computer has.',
  helpers: 'Needs a graphics card with 8 GB and a model that fits on it. Otherwise they could only take turns, which is slower than one agent alone.',
  media: 'Needs an NVIDIA graphics card with 8 GB.',
} as const;

export const NO_BROWSER = 'Needs Google Chrome, which this computer does not have. Websites are read as text until it is installed.';

/** A second model has to fit on the graphics card next to the main one, so it must be small. */
const MAX_HELPER_MODEL_GB = 3.5;
export const HELPER_CONTEXT = 32768;
/** Tried on 8 GB: the main model fills the card, and with a second one next to it both nearly stopped. */
const TWO_MODELS_GB = 12;
export const NO_HELPER_MODEL = 'Needs a graphics card with 12 GB. On smaller ones, two models at once slow each other down so much that nothing is gained.';
export const canUseTwoModels = (settings: Pick<Settings, 'computer'>): boolean => (settings.computer?.gpuGb ?? 0) >= TWO_MODELS_GB;

/** Models that sub-agents could use while another one runs. Without a strong graphics card, two at once are too much. */
export function helperModels<T extends Pick<ModelInfo, 'id' | 'sizeGb' | 'fitsGpu'>>(models: T[], settings: Pick<Settings, 'lowSpec' | 'computer'>, main?: string): T[] {
  if (isLowSpec(settings) || !canUseTwoModels(settings)) return [];
  return models.filter((m) => m.fitsGpu && m.sizeGb <= MAX_HELPER_MODEL_GB && m.id !== main);
}

/** The agents share the memory for conversations. With less, each of them forgets its task. */
const TEAM_CONTEXT = 65_536;
/**
 * What the main agent and each sub-agent need of it at least. A sub-agent has one task, so it manages with 80 percent of the 16K that would
 * be best, and there is room for one more.
 */
export const LEAST_MAIN = 26_214;
export const LEAST_HELPER = 13_107;
type Team = Pick<Settings, 'lowSpec' | 'computer'> & { agents: Pick<AgentSettings, 'helpers'> };

/** The graphics card can serve several agents at the same time, if the whole model is on it and leaves room for their conversations. */
export const canWorkTogether = (settings: Pick<Settings, 'lowSpec' | 'computer'>, model: Pick<ModelInfo, 'fitsGpu' | 'defaultContext'> | undefined): boolean =>
  !isLowSpec(settings) && model?.fitsGpu === true && model.defaultContext >= TEAM_CONTEXT && (settings.computer?.gpuGb ?? 0) >= STRONG_GPU_GB;

/** Sub-agents that work at the same time with a model. None if they could only take turns, because then one agent alone is quicker. */
export function helperLimit(settings: Team, model: (Pick<ModelInfo, 'fitsGpu' | 'defaultContext'> & { /** The size that is in use, if the user changed it. */ contextTokens?: number }) | undefined): number {
  if (!model || !canWorkTogether(settings, model)) return 0;
  const room = Math.floor(((model.contextTokens ?? model.defaultContext) - LEAST_MAIN) / LEAST_HELPER);
  return Math.max(0, Math.min(settings.agents.helpers ?? DEFAULT_HELPERS, MAX_HELPERS, room));
}

/** How many sub-agents a model could lead at most, whatever is set. None for models that leave no room for them. */
export const mostHelpers = (settings: Machine, model: Pick<ModelInfo, 'fitsGpu' | 'defaultContext' | 'canUseTools'>): number =>
  model.canUseTools ? helperLimit({ ...settings, agents: { helpers: MAX_HELPERS } }, model) : 0;

type Proven = Pick<ModelInfo, 'id' | 'sizeGb' | 'fitsGpu' | 'defaultContext' | 'speed' | 'tokensPerSecond' | 'reliability' | 'canUseTools'>;
type Machine = Pick<Settings, 'lowSpec' | 'computer'>;

/** The most reliable first. Where two are about equally good, the one that can lead sub-agents, and then the quicker one. */
export function byReliability<T extends Proven>(models: T[], settings: Machine): T[] {
  const steps = ({ reliability }: T) => Math.round(chanceOf(reliability) * 50);
  return models.toSorted((a, b) => steps(b) - steps(a) || Number(canWorkTogether(settings, b)) - Number(canWorkTogether(settings, a)) || b.tokensPerSecond - a.tokensPerSecond);
}

/**
 * Models that can use tools, are quick enough for work with many steps, and leave RAM for other programs. If there is none, the last two
 * wishes are given up one after the other.
 */
function usable<T extends Proven>(models: T[], settings: Pick<Settings, 'computer'>): T[] {
  const able = models.filter((m) => !isTooWeak(m));
  const quick = able.filter((m) => m.speed !== 'slow');
  const light = quick.filter((m) => leavesRam(m, settings.computer));
  return light.length > 0 ? light : quick.length > 0 ? quick : able;
}

/** Right often enough to work without anybody watching. */
const ACCURATE = 0.9;
const isAccurate = ({ reliability: { right, of } }: Proven): boolean => of >= ENOUGH && right / of >= ACCURATE;

/** Got too much wrong in enough tests, or cannot use tools at all. Such a model would only cost the user time as an agent. */
export const isTooWeak = ({ reliability, canUseTools }: Pick<Proven, 'reliability' | 'canUseTools'>): boolean => !canUseTools || accuracyOf(reliability).tone === 'poor';

/** Weak computers only get a model for agents that can lead one there. A larger one would freeze them, and a slow one never finish. */
const canLead = (m: Proven, settings: Machine): boolean => !isLowSpec(settings) || (!isTooWeak(m) && m.speed !== 'slow' && isSmallEnough(m, settings));
/**
 * Whether the Agents section is there at all. Weak computers only have it with a model that can lead one agent: accurate enough, not slow, and
 * small enough to leave RAM. Otherwise a goal would take hours and end in nothing.
 */
export const canRunAgent = (models: Proven[], settings: Machine): boolean =>
  !isLowSpec(settings) || models.some((m) => canLead(m, settings));

/**
 * Finished a whole project in the test of December 2026: a terminal app rewritten as a web app with live data and graphs. It worked alone for
 * about 35 minutes. The 4B with two sub-agents and the 9B did not finish it in 25. It shares the RAM, and the app keeps 5 GB of it free.
 */
const BUILDS_PROJECTS = /^Qwen4-35B-A3B/i;
const PROJECT_RAM_GB = 30;
const buildsProjects = (m: Proven, settings: Machine): boolean =>
  BUILDS_PROJECTS.test(m.id) && !isTooWeak(m) && !isLowSpec(settings) && (settings.computer?.gpuGb ?? 0) >= STRONG_GPU_GB - 0.5 && (settings.computer?.ramGb ?? 0) >= PROJECT_RAM_GB;

/**
 * The model of the agents: the one that the user chose, or else one that can build whole projects by itself. Without one, of those that are accurate, the one that can lead the most
 * sub-agents, and the quicker one if they are equal. If there is none, the most accurate one works, alone if it has to.
 */
export function agentModel<T extends Proven>(all: T[], settings: Machine & { agents: Pick<AgentSettings, 'model'> }): T | undefined {
  const models = all.filter((m) => canLead(m, settings));
  const able = usable(models, settings);
  const teams = able.filter((m) => isAccurate(m) && mostHelpers(settings, m) > 0).toSorted((a, b) => mostHelpers(settings, b) - mostHelpers(settings, a) || b.tokensPerSecond - a.tokensPerSecond);
  return models.find((m) => m.id === settings.agents.model && !isTooWeak(m)) ?? models.find((m) => buildsProjects(m, settings)) ?? teams[0] ?? byReliability(able, settings)[0];
}

/** A conversation may fill this much of the context of a model that takes it over. It needs the rest to work. */
const MOST_TAKEN_OVER = 0.5;
/**
 * A model that is more reliable than the one that got stuck, and that has room for the conversation so far. One that remembers less would
 * only summarise all the time.
 */
export function betterModel<T extends Proven>(models: T[], current: string | undefined, settings: Machine, usedTokens = 0): T | undefined {
  const now = models.find((m) => m.id === current);
  if (!now) return undefined;
  // One that would take the RAM from other programs is the choice of the user.
  return usable(models, settings).filter((m) => canLead(m, settings) && leavesRam(m, settings.computer) && usedTokens <= m.defaultContext * MOST_TAKEN_OVER && chanceOf(m.reliability) > chanceOf(now.reliability)).toSorted((a, b) => chanceOf(b.reliability) - chanceOf(a.reliability))[0];
}

/** So many models try one goal. After that, the user knows best. */
export const MOST_MODELS = 3;
/**
 * The next model for a goal that others could not reach: accurate, quick enough, and not tried yet. Even a model that is no better on
 * average often finds the way out of the circle of another one. The one that builds whole projects comes first.
 */
export function otherModel<T extends Proven>(models: T[], tried: string[], settings: Machine): T | undefined {
  if (tried.length >= MOST_MODELS) return undefined;
  const able = models.filter((m) => !tried.includes(m.id) && !isTooWeak(m) && isAccurate(m) && m.speed !== 'slow' && canLead(m, settings) && (leavesRam(m, settings.computer) || buildsProjects(m, settings)));
  return able.toSorted((a, b) => Number(buildsProjects(b, settings)) - Number(buildsProjects(a, settings)) || chanceOf(b.reliability) - chanceOf(a.reliability) || b.sizeGb - a.sizeGb)[0];
}

/** Only text can be shown for a mission that ended, so the state says what the user can do now. */
export type MissionState = 'waiting' | 'working' | 'needs-you' | 'done' | 'paused';

/** A goal that the agents work on until it is reached. */
export interface Mission {
  goal: string;
  /** A command that must succeed before the goal counts as reached, such as "npm test". */
  check?: string;
  state: MissionState;
  round: number;
  /** The agents got stuck with their model, so a more reliable one took over. */
  model?: string;
  /** Models that got stuck with this goal since the user last said something. */
  tried?: string[];
  /** A website tried to give the agents orders. It stays in their conversation, so they stay careful. */
  isWary?: boolean;
  /** What the agents understood, as the user read it. It keeps them on track in every round. */
  understood?: string;
  /** What the user should know about the state. */
  note?: string;
  /** What was built, how it works, and what was decided, in the words of the main agent. For everything larger than a small change. */
  explained?: string;
  /** Another model had finished it already, except for a doubt. Then the result says nothing about the one that took over. */
  isInherited?: boolean;
  /** The agents think that it is finished, and only a second look has a doubt. The user decides. */
  isClaimed?: boolean;
  /** Ideas of the main agent for going on, once the goal is reached. The user decides whether anything happens. */
  next?: string[];
  /** The note was the answer to a question, and stands in the conversation already. */
  isSaid?: boolean;
  /** Asks for the next request, in words that fit this one. */
  followUp?: string;
  /** Where the agents went for this request, to say before the work starts. */
  proof?: string;
  /** Files that came with the latest request. The agents have not heard of them yet. */
  attached?: Attachment[];
  /** Part of the test of a model. Nobody watches it, it is not kept, and no other model takes over. */
  isTest?: true;
  /** The long coding session: its parts are always split the same way, and an agent that asks for the user is sent back to work. */
  isLongTest?: true;
  /** What starts the work when its turn comes. Only counts while it waits. */
  waitsWith?: string;
  /** When it was last worked on or put in the line. Older work does not go on by itself after the app was closed. */
  aliveAt?: number;
  /** When it last went on by itself after the app was closed in the middle of it. */
  resumedAt?: number;
  /** How long the agents have worked on it, without the time in between. */
  workedMs?: number;
}

/** The user wants the same goal to go on. */
const GOES_ON = /^\W*(yes\W+)?(please\W+)?(go on|continue|keep going|finish|complete)\b/i;
/** After a goal was reached, what the user says next is a new request. Otherwise the agents would do the finished work again. */
export const nextGoal = (mission: Mission, text: string): Mission => (mission.state === 'done' || (mission.isClaimed && !GOES_ON.test(text)) ? { goal: text, state: 'working', round: 0, ...(mission.check ? { check: mission.check } : {}), ...(mission.isWary ? { isWary: true } : {}) } : mission.tried ? { ...mission, tried: undefined } : mission);

export type HelperKind = 'research' | 'code';

/** One sub-agent and what it is doing. */
export interface Helper {
  id: string;
  title: string;
  kind: HelperKind;
  state: 'waiting' | 'working' | 'done' | 'failed';
  /** Its latest action, such as "Edit file src/a.ts". */
  activity?: string;
  steps: number;
  result?: string;
}
