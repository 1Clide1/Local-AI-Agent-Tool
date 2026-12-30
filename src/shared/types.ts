import type { AgentSettings, Helper, Mission, MissionState } from './agents.js';
import type { MarketChart } from './market.js';
import type { Phase, Turn } from './turn.js';
import type { Reliability, ModelTestStatus } from './reliability.js';
import type { SkillKind } from './skillKind.js';
import type { WeatherChoice } from './weather.js';
import type { EngineId, MediaChoice, MediaKind, MediaSettings } from './media.js';

/** Types shared by the server and the browser client. */

/** SAM is a speaking program from 1982 that runs in the browser. The others need the voice model. */
export type WelcomeScene = 'auto' | 'snow' | 'holiday' | 'weather' | 'calm';
export type VoiceKind = 'female' | 'male' | 'sam';
/** What turns text into speech. SAM needs none of them. */
export type VoiceModel = 'kokoro' | 'kitten';
export const VOICE_MODELS: Record<VoiceModel, { name: string; detail: string; download: string }> = {
  kokoro: { name: 'Kokoro, the most human', detail: 'Sounds like a person, with natural emphasis. Speaks about two to three times faster than it takes to listen, and needs 0.6 GB of RAM while it speaks.', download: '360 MB' },
  kitten: { name: 'Kitten, the lightest', detail: 'Simpler and a bit flatter. Needs 0.2 GB of RAM and little of the processor, so it is good for weak computers.', download: '28 MB' },
};
export const VOICE_NAMES: Record<VoiceKind, string> = { female: 'Female', male: 'Male', sam: 'SAM, the robot from 1982' };

/** What the models remember about the user. */
export interface MemoryInfo {
  /** Newest first. `from` is the chat it comes from. */
  notes: { id: string; text: string; from: string; date: string; /** Always applies, and is not only used where it fits. */ kind?: 'rule' | undefined; /** Only for this project. */ folder?: string | undefined }[];
  /** Chats that were deleted for good, of which the user's own words are kept in short form. */
  pastChats: number;
  bytes: number;
}

/** Parts of the agent the user can turn off. */
export type Feature = 'web' | 'files' | 'commands';

export interface Settings {
  theme: 'dark' | 'light';
  /** Named colours for the whole app. Main Squeeze is the original purple. */
  colorScheme: 'squeeze' | 'blush' | 'tide' | 'grove' | 'ember' | 'pink';
  /** Shows the chat as plain lines, like a classic terminal. */
  terminalStyle: boolean;
  /** The look of the app: neobrutalism or Y2K. Terminal is a setting of its own. */
  design: 'neo' | 'y2k';
  /** Greeting and moving pictures on the welcome screen on holidays. */
  /** The app asked whether to put it on the desktop. */
  desktopAsked: boolean;
  /** The version whose changes the user has seen. Empty if they come from a version that did not remember it. */
  seenVersion: string;
  /** Animations on the welcome screen: for holidays, and quiet ones on other days. */
  holidayAnimations: boolean;
  /** Which animation plays: "auto" takes snow or pictures on holidays, then the weather, and else the quiet ones. */
  welcomeScene: WelcomeScene;
  /** The weather for the greeting, if the user wants it. */
  weather: WeatherChoice;
  /** Pictures per second of the background animation. 0 follows the monitor. */
  animationFps: number;
  /** Saves work everywhere: small models, fewer tools at once, lighter animations. "auto" looks at the computer. */
  lowSpec: 'auto' | 'on' | 'off';
  /** Drives that the user moved models to, such as "D:\\". */
  modelDrives: string[];
  /** Folders anywhere that the user moved models to. */
  modelFolders: string[];
  /** What the app found out about this computer, for recommending models. */
  computer?: Computer;
  /** Links to search on Google, Bing and Yandex. The first search asks whether the user wants them. */
  browserLinks: 'ask' | 'on' | 'off';
  /** Hide pictures and videos with mature content until they are clicked. Asked once, and then remembered. */
  /** The app keeps a part of the graphics card, the processor and the RAM free, and agents rest in between. Off means full power. */
  limitsPower: boolean;
  /** Moving light behind the mouse, and a cursor of its own. */
  cursorEffects: boolean;
  /** Phones on the same Wi-Fi may open the app. Only the computer itself can change this. */
  wifi: boolean;
  /** The app offered its use on a phone. */
  phoneAsked: boolean;
  blurMature: 'ask' | 'on' | 'off';
  /** The model that looks at photos for those that cannot see. Empty or missing: the best one that is there. */
  eyes?: string;
  pictures: {
    /** Work out what a description means before making a picture, and ask if something important is open. */
    interpret: boolean;
    /** Ask for reference pictures first. */
    askReference: boolean;
    /** Ask before every picture which of the installed models make it, one after the other. */
    askModels: boolean;
    /** The next words-only picture in a chat starts from the last one. */
    continueFromLast: boolean;
  };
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
  /** Answers to spoken messages are read aloud. `isAsked`: the app offered it once. */
  speaker: { isOn: boolean; voice: VoiceKind; model: VoiceModel; isAsked: boolean };
  /** Chats and agents share notes about the user. */
  memory: boolean;
  /** `off` lists the skills the user turned off. New ones start turned on. */
  skills: { isOn: boolean; off: string[]; /** What the user says a skill is for, if the app guessed wrong. */ kinds?: Record<string, SkillKind> };
  /** Nothing can be allowed for good. Only the timed permission skips questions. */
  features: { web: 'ask' | 'off'; files: 'ask' | 'off'; commands: 'ask' | 'off' };
  /** Agents mode has rules of its own. */
  agents: AgentSettings;
}

/** A state of a mission's folder that the user can go back to. */
export interface UndoPoint {
  id: string;
  time: string;
  label: string;
}

/** What a page that watches a mission gets. "now" comes first, with everything so far. */
export type MissionEvent = RunEvent | { type: 'mission'; mission: Mission } | { type: 'now'; reply: ChatMessage; prompts: UserPrompt[] };

/** The text of a notification. */
export interface Notice {
  title: string;
  body: string;
}

/** One line of the action log. */
export interface LoggedAction {
  time: string;
  /** "Main agent" or the title of a sub-agent. */
  who: string;
  tool: string;
  target: string;
  decision: 'allowed' | 'refused';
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
  /** How much it writes on this computer: measured once it was used, and estimated before. */
  tokensPerSecond: number;
  isMeasured: boolean;
  /** Its way of writing messages knows tools. Without them it can only talk: no files, no web, no skills and no agents. */
  canUseTools: boolean;
  /** It can look at photos. */
  canSee?: boolean;
  /** How often it did what was asked, in tests and on this computer. */
  reliability: Reliability;
  speed: Speed;
}

/** With less, agents had to summarise after every few files, and read the same ones again and again. */
const LEAST_FOR_AGENTS = 65_536;

/**
 * The context size for a model: the user's choice, or the model's default. Agents need more than a chat, also if the model then writes
 * slower. Without a graphics card, reading that much would take too long.
 */
export function contextFor(model: Pick<ModelInfo, 'id' | 'defaultContext' | 'maxContext'>, settings: Settings, isForAgents = false): number {
  const usual = isForAgents && (settings.computer?.gpuGb ?? 0) > 0 ? Math.max(model.defaultContext, LEAST_FOR_AGENTS) : model.defaultContext;
  return Math.min(settings.contexts[model.id] ?? usual, model.maxContext);
}

export interface DownloadStatus {
  /** Tells two downloads apart. A small one can start and end between two looks at the status. */
  id: number;
  /** A move copies the files and then checks them, so it counts every byte twice. An install covers several files. */
  action: 'download' | 'move' | 'install';
  name: string;
  /** The model's ID on Hugging Face. */
  repo?: string;
  /** What the model is called in this app once it is here. */
  modelId?: string;
  /** How quickly it goes on right now. */
  bytesPerSecond?: number;
  state: 'running' | 'done' | 'cancelled' | 'error';
  receivedBytes: number;
  totalBytes: number;
  error?: string;
}

export type PackId = 'chat' | 'voice' | 'speaker' | 'speakerLight' | 'eyes' | 'image' | 'reference' | 'silentVideo' | 'soundVideo';

/** One feature with everything that has to be downloaded for it. */
export interface SetupPack {
  id: PackId;
  /** The main model's ID on Hugging Face. */
  modelId?: string;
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

/** Fast means at least 80 tokens per second. */
export type Speed = 'fast' | 'medium' | 'slow';

/** A quantized model on Hugging Face that runs on this computer. Its download link was checked. */
export interface FoundModel {
  repo: string;
  file: string;
  bytes: number;
  /** About how much it writes on this computer. */
  tokensPerSecond: number;
  speed: Speed;
  /** Tokens that it was made to keep in mind. */
  context?: number;
  /** Nobody tried this type of model in the app. */
  isUntested?: boolean;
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

/** A model on Hugging Face that cannot be used here. */
export interface OtherModel {
  repo: string;
  page: string;
  downloads: number;
  /** What it makes. */
  purpose: string;
  /** Why it cannot be downloaded. */
  reason: string;
  isMature?: boolean;
}

export interface SuggestedModel extends FoundModel {
  /** Why the app offers it. Only for the app's own choices. */
  note?: string;
  /** For weak computers. Easily overwhelmed by large projects. */
  isSmall?: boolean;
  /** The name that the model has once it is installed. */
  modelId?: string;
  /** How often it was right here and in the tests of the app. */
  reliability?: Reliability;
}

export interface Skill {
  /** Name of the source and the skill, such as "my-skills:review". */
  id: string;
  name: string;
  description: string;
  /** Which kind of model uses it. */
  kind: SkillKind;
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
  /** The folder that it is in. */
  folder: string;
  /** Its ID on Hugging Face, if the app downloaded it and the fingerprint was right. */
  source?: string;
}

export interface ModelList {
  models: ListedModel[];
  drives: { root: string; freeGb: number }[];
  /** Drives that a model can move to. */
  targets: { root: string; freeGb: number }[];
  /** Folders anywhere whose models the app reads, besides its own. */
  folders: string[];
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
  /** The user picked a model for this in the menu. Not set while a text model only has something made in between. */
  pickedMedia?: MediaKind;
  /** The engine for chat models is on this computer. */
  chatInstalled: boolean;
  mediaInstalled: Record<MediaKind, boolean>;
  /** Models for pictures and videos that are on this computer. */
  mediaModels: MediaChoice[];
  /** `id` is the model that is loaded or loading. */
  model: { state: ModelState; id?: string; contextTokens?: number; detail?: string; isShortOfMemory?: true };
  models: ModelInfo[];
  /** Version of the app, such as 1.0.0. */
  version: string;
  /** Where the user can put more models. */
  modelsFolder: string;
  settings: Settings;
  /** How quickly the agents write right now, together. */
  live?: { tokensPerSecond: number; writing: number };
  /** Id of the mission that the agents work on now. */
  mission?: string;
  /** Goals that wait until the model is free. */
  waitingGoals: number;
  /** Id of the chat that is being answered now, on any device. */
  answering?: string;
  /** The latest request in Chat or Agents, and where the model is with it. */
  turn?: Turn;
  /** The agents wait for an answer of the user. */
  missionAsks?: boolean;
  /** The test of a model that runs, or the last one. */
  modelTest?: ModelTestStatus;
  /** Folder used by chats where the user has not chosen one. */
  defaultFolder: string;
  /** Google Chrome is on this computer. Without one, the agents only read websites as text. */
  hasBrowser: boolean;
  /** Voice input is installed. The user can still have it turned off. */
  speech: boolean;
  /** The voice model for spoken answers is installed. */
  speaker: boolean;
  /** The chosen voice model is in memory, so it speaks without loading first. */
  isVoiceLoaded: boolean;
  /** The voice models that are here. */
  voiceModels: VoiceModel[];
  ram: { usedGb: number; totalGb: number };
  /** Percentage of the whole processor in use. */
  cpu: { utilization: number };
  gpu?: { name: string; usedMb: number; totalMb: number; utilization: number };
}

/** How the app can be reached from other devices. */
export interface Access {
  /** There is a password. */
  isOn: boolean;
  /** Signing in also needs a code from an authenticator app. */
  needsCode: boolean;
  /** Addresses of the private tunnel or proxy. */
  hosts: string[];
  /** The link for phones on the same Wi-Fi. */
  wifi: { isOn: boolean; url?: string; problem?: string; /** Name of a network that is not private, where the user has to allow the link first. */ asksFor?: string };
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
  /** `isAnswer` is a message of the main agent to the user: before it starts, or as a reply while it works. */
  | { type: 'text'; text: string; isAnswer?: boolean }
  | { type: 'thinking'; text: string }
  | { type: 'tool'; call: ToolCall }
  /** `saved` is missing until the user has answered whether to save it. */
  /** `source` is the address of the web page if this is a screenshot. `isBlurred` hides it until the user clicks on it. */
  | { type: 'media'; kind: MediaKind; name: string; prompt: string; hasSound?: boolean; source?: string; isBlurred?: boolean; /** The models that made it, in their order. */ madeBy?: string[]; saved?: boolean; isGood?: boolean }
  | { type: 'helper'; helper: Helper }
  | { type: 'market'; chart: MarketChart }
  /** What the user said while the agents worked. */
  | { type: 'said'; text: string }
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
  /** Kept at the top of the list by the user. */
  isPinned?: true;
  /** Set for work of agents mode, which is listed on its own page. */
  missionState?: MissionState;
  /** The app was closed, or the computer crashed, in the middle of the work. */
  isInterrupted?: true;
}

/** How long deleted chats can still be restored. */
export const RECYCLE_HOURS = 48;

export interface RecycledChat {
  id: string;
  title: string;
  /** From the Agents section. */
  isMission: boolean;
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
  /** An answer is being written. If this is still there at the next start, the app was closed meanwhile. */
  isAnswering?: boolean;
  mission?: Mission;
  messages: ChatMessage[];
}

export interface PromptOption {
  value: string;
  label: string;
  detail?: string;
  /** Opens a window to choose pictures. Their files are added to the answer. */
  picksPictures?: boolean;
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
  /** Ticked from the start. */
  ticked?: string[];
  /** The order of the ticks matters, so the window numbers them. */
  isOrdered?: boolean;
  /** Any words are an answer too, typed or said. */
  takesText?: boolean;
}

export type RunEvent =
  | { type: 'text'; text: string }
  | { type: 'thinking'; text: string }
  | { type: 'tool'; call: ToolCall }
  | { type: 'tool_result'; id: string; result: string; isError: boolean }
  /** The main agent says something to the user, apart from its work. */
  | { type: 'answer'; text: string }
  /** What the user said while the agents work. */
  | { type: 'said'; text: string }
  /** A sub-agent started, did something or ended. */
  | { type: 'helper'; helper: Helper }
  /** Numbers that the agents watched on a page. */
  | { type: 'market'; chart: MarketChart }
  | { type: 'prompt'; prompt: UserPrompt }
  | { type: 'prompt_closed'; id: string }
  /** The user picked another voice for spoken answers. */
  | { type: 'voice'; voice: VoiceKind }
  | { type: 'notice'; text: string; details?: string }
  | { type: 'media'; kind: MediaKind; name: string; prompt: string; hasSound?: boolean; source?: string; isBlurred?: boolean; madeBy?: string[] }
  /** What is happening right now. Not kept in the chat. */
  | { type: 'progress'; text: string; share?: number }
  /** Loading, checking and so on. What follows from other events is worked out by the app. */
  | { type: 'phase'; phase: Phase }
  /** `step` says what the model read anew, what it still knew from before, and what it wrote. */
  | { type: 'usage'; contextUsed: number; step?: { id: string; read: number; reused: number; written: number } }
  /** Older messages were summarised. Not kept in the chat, only in the analytics. */
  | { type: 'compressed'; before: number; after: number; seconds: number }
  | { type: 'error'; message: string }
  | { type: 'done' };

export interface LibraryHit {
  id: string;
  title: string;
  url: string;
  file: string;
  snippet: string;
  hits: number;
}
