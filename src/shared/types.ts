import type { EngineId, MediaKind, MediaSettings } from './media.js';

/** Types shared by the server and the browser client. */

/** Parts of the agent the user can turn off. */
export type Feature = 'web' | 'files' | 'commands';

export interface Settings {
  theme: 'dark' | 'light';
  /** Greeting and moving pictures on the welcome screen on holidays. */
  holidayAnimations: boolean;
  /** Drives that the user moved models to, such as "D:\\". */
  modelDrives: string[];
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

/**
 * How full the context gets before older messages are summarised. Larger windows
 * are compressed sooner, because models lose track of details in very long
 * contexts. The working space still grows with the window: about 23K tokens at
 * 32K, 79K at 128K and 144K at 256K.
 */
export function compactAtPercent(contextTokens: number): number {
  const doublings = Math.log2(contextTokens / CONTEXT.min);
  return Math.round(70 - 5 * doublings);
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

export function contextFor(model: ModelInfo, settings: Settings): number {
  return Math.min(settings.contexts[model.id] ?? model.defaultContext, model.maxContext);
}

export interface DownloadStatus {
  /** A move copies the files and then checks them, so it counts every byte twice. */
  action: 'download' | 'move';
  name: string;
  state: 'running' | 'done' | 'cancelled' | 'error';
  receivedBytes: number;
  totalBytes: number;
  error?: string;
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
  mediaInstalled: Record<MediaKind, boolean>;
  /** `id` is the model that is loaded or loading. */
  model: { state: ModelState; id?: string; contextTokens?: number; detail?: string };
  models: ModelInfo[];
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
  | { type: 'media'; kind: MediaKind; name: string; prompt: string; hasSound?: boolean; saved?: boolean }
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
  | { type: 'media'; kind: MediaKind; name: string; prompt: string; hasSound?: boolean }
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
