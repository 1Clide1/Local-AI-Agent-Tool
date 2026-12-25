import type { EngineId, MediaKind, MediaSettings } from './media.js';

/** Types shared by the server and the browser client. */

/** Parts of the agent the user can turn off. */
export type Feature = 'web' | 'files' | 'commands';

export interface Settings {
  theme: 'dark' | 'light';
  /** Shows the chat as plain lines, like a classic terminal. */
  terminalStyle: boolean;
  /** Greeting and moving pictures on the welcome screen on holidays. */
  /** The app asked whether to put it on the desktop. */
  desktopAsked: boolean;
  /** Animations on the welcome screen: for holidays, and quiet ones on other days. */
  holidayAnimations: boolean;
  /** Pictures per second of the background animation. 0 follows the monitor. */
  animationFps: number;
  /** Saves work everywhere: small models, fewer tools at once, lighter animations. "auto" looks at the computer. */
  lowSpec: 'auto' | 'on' | 'off';
  /** Drives that the user moved models to, such as "D:\\". */
  modelDrives: string[];
  /** What the app found out about this computer, for recommending models. */
  computer?: Computer;
  /** Links to search on Google, Bing and Yandex. The first search asks whether the user wants them. */
  browserLinks: 'ask' | 'on' | 'off';
  /** Shape and length of pictures and videos. */
  media: MediaSettings;
  /** Context size chosen for each model, in tokens. */
  contexts: Record<string, number>;
  /** Model used last time, offered first at startup. */
  lastModel?: string;
  /** Models used most recently, newest first. Deleted ones stay in the list. */
  recentModels: { id: string; usedAt: string }[];
  /** Let the model reason before it answers. Slower, better on hard tasks. */
  thinking: boolean;
  /** How many minutes "allow everything, then ask again" lasts. 0 means every action asks. */
  allowMinutes: number;
  /** Voice input. Slows the model's writing while speech is turned into text. */
  voice: boolean;
  /** `off` lists the skills the user turned off. New ones start turned on. */
  skills: { isOn: boolean; off: string[] };
  /** Nothing can be allowed for good. Only the timed permission skips questions. */
  features: { web: 'ask' | 'off'; files: 'ask' | 'off'; commands: 'ask' | 'off' };
}

/** Range of the context slider. Above the maximum, an 8 GB card becomes too slow to use. */
export const CONTEXT = { min: 32768, max: 262144, step: 16384 };

const TESTED_CONTEXT = 131072;

/**
 * How full the context gets before older messages are summarised. Small windows need the rest for the next answer
 * and tool result. Qwen 4 still found every detail in a chat of 111K tokens. Larger windows were not tested, and models
 * can lose track of details in them, so they fill up less: 98K tokens fit at 128K, and 144K at 256K.
 */
export function compactAtPercent(contextTokens: number): number {
  if (contextTokens < TESTED_CONTEXT) return 70;
  return Math.round(75 - 20 * Math.log2(contextTokens / TESTED_CONTEXT));
}

export type ModelState = 'stopped' | 'starting' | 'ready' | 'error';

export interface ModelInfo {
  id: string;
  sizeGb: number;
  /** Small enough to run entirely on the graphics card, which is much faster. */
  fitsGpu: boolean;
  maxContext: number;
  defaultContext: number;
  /** Outside the app's own folder, so other programs may use it too. */
  isShared: boolean;
}

/** The context size for a model: the user's choice, or the model's default. */
export function contextFor(model: ModelInfo, settings: Settings): number {
  return Math.min(settings.contexts[model.id] ?? model.defaultContext, model.maxContext);
}

export interface DownloadStatus {
  /** Tells two downloads apart. A small one can start and end between two looks at the status. */
  id: number;
  /** A move copies the files and then checks them, so it counts every byte twice. An install covers several files. */
  action: 'download' | 'move' | 'install';
  name: string;
  state: 'running' | 'done' | 'cancelled' | 'error';
  receivedBytes: number;
  totalBytes: number;
  error?: string;
}

export type PackId = 'chat' | 'voice' | 'image' | 'silentVideo' | 'soundVideo';

/** One feature with everything that has to be downloaded for it. */
export interface SetupPack {
  id: PackId;
  name: string;
  detail: string;
  /** Rough size of the downloads. */
  sizeGb: number;
  /** Needs an NVIDIA card with about this much memory. */
  gpuGb?: number;
  /** Why it cannot be downloaded here, with a link to the official instructions. */
  blocked?: { reason: string; url: string };
  licenses: { name: string; url: string }[];
  isInstalled: boolean;
}

export interface Computer {
  /** Name of the operating system. */
  system: string;
  /** The graphics chip uses the RAM. */
  isShared?: boolean;
  gpu?: string;
  gpuGb: number;
  ramGb: number;
  cpu: string;
}

export interface SetupInfo {
  computer: Computer;
  freeGb: number;
  /** There is no chat model on this computer yet. */
  needsModel: boolean;
  packs: SetupPack[];
}

export type Speed = 'fast' | 'medium' | 'slow';

/** A quantized model on Hugging Face that runs on this computer. Its download link was checked. */
export interface FoundModel {
  repo: string;
  file: string;
  bytes: number;
  speed: Speed;
  /** The person or group on Hugging Face that made this smaller version. */
  quantizedBy: string;
  /** Its page on Hugging Face. */
  page: string;
  /** Number of parameters, or 0 if unknown. */
  parameters: number;
  downloads: number;
  /** Year and month. */
  uploaded: string;
  /** The model that it was made smaller from. */
  original?: string;
  license?: string;
  /** The words of the user's description that its name or topics contain. */
  matches?: string[];
}

export interface SuggestedModel extends FoundModel {
  /** Why the app offers it. Only for the app's own choices. */
  note?: string;
  /** For weak computers. Easily overwhelmed by large projects. */
  isSmall?: boolean;
}

export interface Skill {
  /** Name of the source and the skill, such as "my-skills:review". */
  id: string;
  name: string;
  description: string;
}

/** Skills that came together, for example from one GitHub repository. */
export interface SkillSource {
  id: string;
  name: string;
  /** Missing for the project's own plugin, which cannot be removed here. */
  url?: string;
  skills: Skill[];
}

/** One model in the list in Settings. */
export type ModelKind = 'chat' | 'image' | 'video' | 'voice';

export interface ListedModel {
  id: string;
  name: string;
  use: string;
  kind: ModelKind;
  /** Outside the app's own folders, so other programs may use it too. */
  isShared: boolean;
  sizeGb: number;
  /** Such as "C:\\". */
  drive: string;
}

export interface ModelList {
  models: ListedModel[];
  drives: { root: string; freeGb: number }[];
  /** Drives that a model can move to. */
  targets: { root: string; freeGb: number }[];
}

/** Whether a model is loaded or loading, so that its files cannot move or go away. */
export function isInUse({ kind, name }: Pick<ListedModel, 'kind' | 'name'>, { engine, model }: Pick<Status, 'engine' | 'model'>): boolean {
  return engine === kind && model.state !== 'stopped' && (kind !== 'chat' || model.id === name);
}

export interface Status {
  /** The latest model download, if there was one. */
  download?: DownloadStatus;
  /** The engine that `model` belongs to. */
  engine: EngineId;
  /** The engine for chat models is on this computer. */
  chatInstalled: boolean;
  mediaInstalled: Record<MediaKind, boolean>;
  /** `id` is the model that is loaded or loading. */
  model: { state: ModelState; id?: string; contextTokens?: number; detail?: string; isShortOfMemory?: true };
  models: ModelInfo[];
  /** Version of the app, such as 1.0.0. */
  version: string;
  /** Where the user can put more models. */
  modelsFolder: string;
  settings: Settings;
  /** Folder used by chats where the user has not chosen one. */
  defaultFolder: string;
  /** Voice input is installed. The user can still have it turned off. */
  speech: boolean;
  ram: { usedGb: number; totalGb: number };
  /** Percentage of the whole processor in use. */
  cpu: { utilization: number };
  gpu?: { name: string; usedMb: number; totalMb: number; utilization: number };
}

export interface Attachment {
  name: string;
  /** Path the model can read. PDFs and Word files are converted to text. */
  path: string;
  size: number;
}

export interface ToolCall {
  id: string;
  name: string;
  input: unknown;
  result?: string;
  isError?: boolean;
}

export type MessagePart =
  | { type: 'text'; text: string }
  | { type: 'thinking'; text: string }
  | { type: 'tool'; call: ToolCall }
  /** `saved` is missing until the user has answered whether to save it. */
  /** `source` is the address of the web page if this is a screenshot. `isBlurred` hides it until the user clicks on it. */
  | { type: 'media'; kind: MediaKind; name: string; prompt: string; hasSound?: boolean; source?: string; isBlurred?: boolean; saved?: boolean }
  | { type: 'notice'; text: string; details?: string; isError?: boolean };

export interface ChatMessage {
  role: 'user' | 'assistant';
  parts: MessagePart[];
  attachments?: Attachment[];
}

export interface ChatSummary {
  id: string;
  title: string;
  folder: string;
  updatedAt: number;
}

/** How long deleted chats can still be restored. */
export const RECYCLE_HOURS = 48;

export interface RecycledChat {
  id: string;
  title: string;
  deletedAt: number;
  /** When it is removed for good. */
  removedAt: number;
}

export interface RecycleBin {
  chats: RecycledChat[];
  /** Space taken by the chats and the files uploaded to them. */
  bytes: number;
}

export interface Chat extends ChatSummary {
  /** Agent SDK session, used to resume the conversation. */
  sessionId?: string;
  contextUsed?: number;
  /** Messages before this one belong to an earlier session, which the model cannot see. */
  visibleFrom?: number;
  messages: ChatMessage[];
}

export interface PromptOption {
  value: string;
  label: string;
  detail?: string;
}

/** A question the user must answer before a run can continue. */
export interface UserPrompt {
  id: string;
  title: string;
  body: string;
  /** Shown prominently when the action could do harm. */
  warning?: string;
  options: PromptOption[];
  /** The user may tick several options. */
  multiple?: boolean;
}

export type RunEvent =
  | { type: 'text'; text: string }
  | { type: 'thinking'; text: string }
  | { type: 'tool'; call: ToolCall }
  | { type: 'tool_result'; id: string; result: string; isError: boolean }
  | { type: 'prompt'; prompt: UserPrompt }
  | { type: 'prompt_closed'; id: string }
  | { type: 'notice'; text: string; details?: string }
  | { type: 'media'; kind: MediaKind; name: string; prompt: string; hasSound?: boolean; source?: string; isBlurred?: boolean }
  /** What is happening right now. Not kept in the chat. */
  | { type: 'progress'; text: string; share?: number }
  | { type: 'usage'; contextUsed: number }
  | { type: 'error'; message: string }
  | { type: 'done' };

export interface FileEntry {
  name: string;
  path: string;
  isDirectory: boolean;
  size: number;
}

export interface LibraryHit {
  id: string;
  title: string;
  url: string;
  file: string;
  snippet: string;
  hits: number;
}
