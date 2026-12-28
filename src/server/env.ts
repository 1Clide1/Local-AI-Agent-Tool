import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import util from 'node:util';

/** Everything that can be set in the .env file. Each one is explained in .env.example. */
export const ENV_SETTINGS = [
  'PORT', 'LLAMA_PORT', 'MEDIA_PORT', 'HELPER_PORT', 'LLAMA_SERVER', 'SD_SERVER', 'FFMPEG_PATH', 'WHISPER_CLI',
  'MODELS_DIR', 'HF_HOME', 'START_FOLDER', 'APP_BROWSER', 'NO_OPEN', 'LOAD_MODEL',
];

/** Whether a setting such as LOAD_MODEL is on. Somebody who writes 0 or false wants it off. */
export const isOn = (value: string | undefined): boolean => value !== undefined && !/^\s*(?:0|false|no|off)?\s*$/i.test(value);

/** Other programs must not see keys that happen to be in the environment. */
const SECRET_NAME = /(^|_)(API_?KEY|AUTH_?KEY|ACCESS_?KEY|PRIVATE_?KEY|KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIALS?|PAT)(_|$)/i;

export function withoutSecrets(env: NodeJS.ProcessEnv): Record<string, string> {
  return Object.fromEntries(Object.entries(env).filter((entry): entry is [string, string] => entry[1] !== undefined && !SECRET_NAME.test(entry[0])));
}

/** Other programs know this one, too, and may need it. */
const SHARED = ['HF_HOME', 'FFMPEG_PATH'];
/**
 * The environment for commands and programs of agents, without keys and without the settings of this app. With them, a web server that reads
 * PORT started on the port of the app, and an agent then wanted to stop the app to make room.
 */
export const forCommands = (env: NodeJS.ProcessEnv): Record<string, string> =>
  Object.fromEntries(Object.entries(withoutSecrets(env)).filter(([name]) => SHARED.includes(name) || !ENV_SETTINGS.includes(name)));

/** Reads the app's own settings from a .env file. Anything else in there, such as a key, is left alone. The terminal comes first. */
export function readEnvFile(file: string, env: NodeJS.ProcessEnv): void {
  if (!existsSync(file)) return;
  const values = util.parseEnv(readFileSync(file, 'utf8'));
  for (const name of ENV_SETTINGS) {
    const value = values[name];
    if (value) env[name] ??= value;
  }
}

// Runs before any other file of the server reads a setting, because platform.ts imports this one first.
readEnvFile(path.join(process.cwd(), '.env'), process.env);
