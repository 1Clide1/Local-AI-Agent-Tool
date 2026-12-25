import { isLowSpec } from './lowSpec.js';
import type { ModelInfo, Settings } from './types.js';

/** What the agents of agents mode may do. Each can be asked for, allowed for good, or turned off. */
export type AgentAction = 'read' | 'files' | 'commands' | 'web' | 'browser' | 'media';
export type AgentPermission = 'ask' | 'allow' | 'off';

export interface AgentSettings {
  permissions: Record<AgentAction, AgentPermission>;
  /** After this many rounds without reaching the goal, the agents pause. */
  maxRounds: number;
  /** Model of the sub-agents, if it is not the one of the main agent. */
  helperModel?: string;
  /** The user has chosen the permissions once. */
  isSetUp: boolean;
}

export const DEFAULT_AGENTS: AgentSettings = {
  permissions: { read: 'ask', files: 'ask', commands: 'ask', web: 'ask', browser: 'ask', media: 'ask' },
  maxRounds: 50,
  isSetUp: false,
};

const STRONG_GPU_GB = 8;
/**
 * Measured with Qwen 4 on an RTX 3070: 1 to 4 agents at once get about 40 tokens per second together. So more agents do not write
 * more, but while some wait for websites and commands, others can write. All use the same model, so nothing is lost in quality.
 */
export const MAX_HELPERS = 3;

/** Why something does not work on a weak computer, in a few words. */
export const LOW_SPEC_REASONS = {
  browser: 'Needs a larger model and more memory than this computer has.',
  helpers: 'This computer is only fast enough for the main agent.',
  media: 'Needs an NVIDIA graphics card with 8 GB.',
} as const;

export const NO_BROWSER = 'Needs Chrome or Edge, which this computer does not have. Websites are read as text.';

/** A second model has to fit on the graphics card next to the main one, so it must be small. */
const MAX_HELPER_MODEL_GB = 3.5;
export const HELPER_CONTEXT = 32768;

/** Models that sub-agents could use while another one runs. Without a strong graphics card, two at once are too much. */
export function helperModels<T extends Pick<ModelInfo, 'id' | 'sizeGb' | 'fitsGpu'>>(models: T[], settings: Pick<Settings, 'lowSpec' | 'computer'>, main?: string): T[] {
  if (helperLimit(settings) < MAX_HELPERS) return [];
  return models.filter((m) => m.fitsGpu && m.sizeGb <= MAX_HELPER_MODEL_GB && m.id !== main);
}

/** Sub-agents that may work at the same time on this computer. */
export function helperLimit(settings: Pick<Settings, 'lowSpec' | 'computer'>): number {
  // Every sub-agent makes a laptop read for most of a minute before it can start, and small models hand out work badly.
  if (isLowSpec(settings)) return 0;
  return (settings.computer?.gpuGb ?? 0) >= STRONG_GPU_GB ? MAX_HELPERS : 2;
}

/** Only text can be shown for a mission that ended, so the state says what the user can do now. */
export type MissionState = 'working' | 'needs-you' | 'done' | 'paused';

/** A goal that the agents work on until it is reached. */
export interface Mission {
  goal: string;
  /** A command that must succeed before the goal counts as reached, such as "npm test". */
  check?: string;
  state: MissionState;
  round: number;
  /** A website tried to give the agents orders. It stays in their conversation, so they stay careful. */
  isWary?: boolean;
  /** What the user should know about the state. */
  note?: string;
}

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
