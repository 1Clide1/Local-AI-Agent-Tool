import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Settings } from '../shared/types.js';

/** Both `npm run dev` and `npm start` run from the project root. */
export const ROOT = process.cwd();
export const DATA_DIR = path.join(ROOT, '.harness');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
/** Working folder for chats where the user has not chosen one. */
export const WORKSPACE_DIR = path.join(DATA_DIR, 'workspace');
export const CHATS_DIR = path.join(DATA_DIR, 'chats');
/** Keeps the agent's sessions apart from the user's own Claude Code setup. */
export const AGENT_CONFIG_DIR = path.join(DATA_DIR, 'agent');

export const APP_PORT = Number(process.env.PORT ?? 4317);
export const LLAMA_PORT = Number(process.env.LLAMA_PORT ?? 4318);
export const MODEL_ALIAS = 'qwen4';

for (const dir of [WORKSPACE_DIR, UPLOADS_DIR, CHATS_DIR, AGENT_CONFIG_DIR]) mkdirSync(dir, { recursive: true });

export function llamaServerPath(): string {
  if (process.env.LLAMA_SERVER) return process.env.LLAMA_SERVER;
  return path.join(ROOT, 'vendor/llama.cpp/build/bin/Release/llama-server.exe');
}

/** First shard of the model; llama.cpp finds the remaining shards itself. */
export function modelPath(): string | undefined {
  if (process.env.MODEL_PATH) return process.env.MODEL_PATH;
  const dir = path.join(ROOT, 'models');
  if (!existsSync(dir)) return undefined;
  const file = readdirSync(dir).find((f) => /^Qwen4.*-00001-of-\d+\.gguf$/i.test(f));
  return file && path.join(dir, file);
}

/** Optional vision projector. Images can only be understood when it is present. */
export function visionPath(): string | undefined {
  const dir = path.join(ROOT, 'models');
  if (!existsSync(dir)) return undefined;
  const file = readdirSync(dir).find((f) => /^mmproj.*\.gguf$/i.test(f));
  return file && path.join(dir, file);
}

const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const DEFAULTS: Settings = { contextTokens: 65536, thinking: false };
export const CONTEXT_CHOICES = [32768, 65536, 98304, 131072];

export function loadSettings(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(readFileSync(SETTINGS_FILE, 'utf8')) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(settings: Settings): void {
  writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2));
}
