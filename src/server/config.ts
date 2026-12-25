import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Settings } from '../shared/types.js';

/** Both `npm run dev` and `npm start` run from the project root. */
export const ROOT = process.cwd();
export const DATA_DIR = path.join(ROOT, '.harness');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
/** Working folder for chats where the user has not chosen one. */
export const WORKSPACE_DIR = path.join(DATA_DIR, 'workspace');
export const CHATS_DIR = path.join(DATA_DIR, 'chats');
/** What was heard through the microphone button. */
export const VOICE_LOG = path.join(DATA_DIR, 'voice-log.json');
export const TLS_DIR = path.join(DATA_DIR, 'tls');
/** Keeps the agent's sessions apart from the user's own Claude Code setup. */
export const AGENT_CONFIG_DIR = path.join(DATA_DIR, 'agent');

export const APP_PORT = Number(process.env.PORT ?? 4317);
export const LLAMA_PORT = Number(process.env.LLAMA_PORT ?? 4318);
export const MODEL_ALIAS = 'local-model';

for (const dir of [WORKSPACE_DIR, UPLOADS_DIR, CHATS_DIR, AGENT_CONFIG_DIR]) mkdirSync(dir, { recursive: true });

export function llamaServerPath(): string {
  if (process.env.LLAMA_SERVER) return process.env.LLAMA_SERVER;
  return path.join(ROOT, 'vendor/llama.cpp/build/bin/Release/llama-server.exe');
}

/** whisper.cpp's program for turning speech into text. */
export function whisperPath(): string {
  return process.env.WHISPER_CLI ?? path.join(ROOT, 'vendor/whisper.cpp/build/bin/Release/whisper-cli.exe');
}

export const MODELS_DIR = process.env.MODELS_DIR ?? path.join(ROOT, 'models');

const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const DEFAULTS: Settings = {
  contexts: {},
  recentModels: [],
  thinking: false,
  voice: true,
  allowMinutes: 10,
  features: { web: 'ask', files: 'ask', commands: 'ask' },
};

export function loadSettings(): Settings {
  try {
    const saved = JSON.parse(readFileSync(SETTINGS_FILE, 'utf8')) as Partial<Settings>;
    return { ...DEFAULTS, ...saved, features: { ...DEFAULTS.features, ...saved.features } };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(settings: Settings): void {
  writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2));
}
