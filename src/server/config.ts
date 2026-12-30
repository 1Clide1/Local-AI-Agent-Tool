import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DEFAULT_AGENTS } from '../shared/agents.js';
import { DEFAULT_MEDIA } from '../shared/media.js';
import { VOICE_NAMES, type Settings } from '../shared/types.js';
import { programName } from './platform.js';

/** Both `npm run dev` and `npm start` run from the project root. */
export const ROOT = process.cwd();
/** The only place with the version is package.json. */
export const VERSION = (JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as { version: string }).version;
export const DATA_DIR = path.join(ROOT, '.harness');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
/** Working folder for chats where the user has not chosen one. */
export const WORKSPACE_DIR = path.join(DATA_DIR, 'workspace');
export const CHATS_DIR = path.join(DATA_DIR, 'chats');
/** What was heard through the microphone button. */
export const VOICE_LOG = path.join(DATA_DIR, 'voice-log.json');
/** Pictures and videos as the engine made them, in one folder per chat. They go when the chat is deleted for good. */
export const PREVIEWS_DIR = path.join(DATA_DIR, 'previews');
/** Pictures and videos the user saved. They stay when a chat is deleted. */
export const CREATIONS_DIR = path.join(ROOT, 'creations');
/** Skills the user added from GitHub, one folder per repository. */
export const SKILLS_DIR = path.join(DATA_DIR, 'skills');
/** Holds the app's web address while it runs, for the desktop shortcut. */
export const ADDRESS_FILE = path.join(DATA_DIR, 'address');
/** Fingerprint of the password, and the addresses the app may be reached at. */
export const LOGIN_FILE = path.join(DATA_DIR, 'login.json');
export const ACTION_LOG = path.join(DATA_DIR, 'actions.jsonl');
/** The agents' browser keeps its own cookies here, apart from the user's browser. */
export const BROWSER_DIR = path.join(DATA_DIR, 'browser');
/** Notes about the user, shared by chats and agents. */
export const MEMORY_FILE = path.join(DATA_DIR, 'memory', 'memory.json');
/** Keys and devices for notifications. */
export const PUSH_FILE = path.join(DATA_DIR, 'push.json');
export const TLS_DIR = path.join(DATA_DIR, 'tls');
/** Keeps the agent's sessions apart from the user's own Claude Code setup. */
export const AGENT_CONFIG_DIR = path.join(DATA_DIR, 'agent');

export const APP_PORT = Number(process.env.PORT ?? 4317);
export const LLAMA_PORT = Number(process.env.LLAMA_PORT ?? 4318);
export const MEDIA_PORT = Number(process.env.MEDIA_PORT ?? 4319);
/** For the second, small model that sub-agents can use. */
export const HELPER_PORT = Number(process.env.HELPER_PORT ?? LLAMA_PORT + 2);
export const MODEL_ALIAS = 'local-model';

for (const dir of [WORKSPACE_DIR, UPLOADS_DIR, CHATS_DIR, AGENT_CONFIG_DIR]) mkdirSync(dir, { recursive: true });

/** A build made on this computer comes before the ready-made one that the app downloads. */
function builtOrDownloaded(engine: string, program: string): string {
  // Visual Studio puts programs in a folder of their own.
  const built = ['build/bin/Release', 'build/bin'].map((dir) => path.join(ROOT, 'vendor', engine, dir, program)).find((file) => existsSync(file));
  return built ?? path.join(ROOT, 'vendor', engine, 'bin', program);
}

/** llama.cpp's program for running chat models. */
export function llamaServerPath(): string {
  return process.env.LLAMA_SERVER ?? builtOrDownloaded('llama.cpp', programName('llama-server'));
}

/** stable-diffusion.cpp's program for making pictures and videos. */
export function mediaServerPath(): string {
  return process.env.SD_SERVER ?? path.join(ROOT, 'vendor/stable-diffusion.cpp/bin', programName('sd-server'));
}

/** The picture and video engine needs this program to put sound in a video. */
export function ffmpegPath(): string {
  return process.env.FFMPEG_PATH ?? path.join(ROOT, 'vendor/ffmpeg/bin', programName('ffmpeg'));
}

/** whisper.cpp's program for turning speech into text. */
export function whisperPath(): string {
  return process.env.WHISPER_CLI ?? builtOrDownloaded('whisper.cpp', programName('whisper-cli'));
}

export const MODELS_DIR = process.env.MODELS_DIR ?? path.join(ROOT, 'models');

const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const DEFAULTS: Settings = {
  theme: 'dark',
  colorScheme: 'squeeze',
  terminalStyle: false,
  design: 'neo',
  desktopAsked: false,
  // A new installation has no news.
  seenVersion: VERSION,
  holidayAnimations: true,
  welcomeScene: 'auto',
  weather: { isOn: false, isAsked: false },
  animationFps: 60,
  lowSpec: 'auto',
  modelDrives: [],
  modelFolders: [],
  browserLinks: 'ask',
  limitsPower: true,
  cursorEffects: true,
  wifi: false,
  phoneAsked: false,
  blurMature: 'ask',
  pictures: { interpret: true, askReference: false, askModels: true, continueFromLast: true },
  media: DEFAULT_MEDIA,
  contexts: {},
  recentModels: [],
  thinking: false,
  voice: true,
  speaker: { isOn: false, voice: 'female', model: 'kokoro', isAsked: false },
  memory: true,
  allowMinutes: 10,
  skills: { isOn: true, off: [] },
  features: { web: 'ask', files: 'ask', commands: 'ask' },
  agents: DEFAULT_AGENTS,
};

/** Reads the settings. Missing or damaged values fall back to the defaults. */
export function loadSettings(): Settings {
  try {
    const saved = JSON.parse(readFileSync(SETTINGS_FILE, 'utf8')) as Partial<Settings>;
    const settings = { ...DEFAULTS, seenVersion: '', ...saved, features: { ...DEFAULTS.features, ...saved.features }, pictures: { ...DEFAULTS.pictures, ...saved.pictures }, agents: { ...DEFAULT_AGENTS, ...saved.agents, permissions: { ...DEFAULT_AGENTS.permissions, ...saved.agents?.permissions } } };
    // Older versions could allow the web for good.
    if (settings.features.web !== 'off') settings.features.web = 'ask';
    settings.speaker = { ...DEFAULTS.speaker, ...settings.speaker };
    // A voice that the app no longer has.
    if (!(settings.speaker.voice in VOICE_NAMES)) settings.speaker = { ...settings.speaker, voice: 'female' };
    if ((saved.colorScheme as string | undefined) === 'dusk') settings.colorScheme = 'pink';
    if (!['squeeze', 'blush', 'tide', 'grove', 'ember', 'pink'].includes(settings.colorScheme)) settings.colorScheme = 'squeeze';
    if (settings.design !== 'y2k') settings.design = 'neo';
    return settings;
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(settings: Settings): void {
  writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2));
}
