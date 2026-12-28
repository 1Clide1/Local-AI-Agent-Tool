import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { ENV_SETTINGS, readEnvFile, withoutSecrets, isOn, forCommands } from '../src/server/env.js';

test('the .env file sets the app up, the terminal comes first, and keys stay out', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'env-'));
  const file = path.join(dir, '.env');
  const env: NodeJS.ProcessEnv = { PORT: '5000' };
  readEnvFile(file, env);
  assert.deepEqual(env, { PORT: '5000' });
  writeFileSync(file, 'PORT=6000\nMODELS_DIR=D:\\models\nLLAMA_PORT=\n# NO_OPEN=1\nHF_TOKEN=abc\nNODE_OPTIONS=--inspect\n');
  readEnvFile(file, env);
  rmSync(dir, { recursive: true });
  assert.deepEqual(env, { PORT: '5000', MODELS_DIR: 'D:\\models' });
});

test('engines and commands do not see keys from the environment', () => {
  assert.deepEqual(withoutSecrets({ PATH: 'x', HF_TOKEN: 'a', OPENAI_API_KEY: 'b', TS_AUTHKEY: 'c', DB_PASSWORD: 'd', KEYBOARD: 'us', EMPTY: undefined }), { PATH: 'x', KEYBOARD: 'us' });
});

test('every setting is explained in .env.example', () => {
  const explained = [...readFileSync('.env.example', 'utf8').matchAll(/^# ([A-Z_]+)=/gm)].map((found) => found[1]);
  assert.deepEqual(explained.toSorted(), ENV_SETTINGS.toSorted());
});

const git = (...args: string[]): string => execFileSync('git', args, { encoding: 'utf8' });

test('Git gets no .env file, private data or key', { skip: !existsSync('.git') }, () => {
  for (const file of ['.env', '.env.local', '.harness/login.json', 'server.key', 'creations/a.png', 'models/a.gguf']) assert.equal(git('check-ignore', file).trim(), file);
  const KEYS = /hf_[A-Za-z0-9]{30,}|sk-(ant|proj)-[\w-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{30,}|tskey-[a-z]+-\w{10,}|AKIA[0-9A-Z]{16}|AIza[\w-]{35}|-----BEGIN [A-Z ]*PRIVATE KEY-----\s+\w{20}/;
  const files = git('ls-files', '-co', '--exclude-standard', '-z').split('\0').filter((file) => file && existsSync(file));
  assert.ok(files.length > 100);
  assert.deepEqual(files.filter((file) => KEYS.test(readFileSync(file, 'latin1'))), []);
});

test('a switch in the .env file can also be turned off with 0 or false', () => {
  assert.deepEqual(['1', 'true', 'yes', '0', 'false', 'No', '', ' ', undefined].map(isOn), [true, true, true, false, false, false, false, false, false]);
});

test('commands do not get the settings of the app, so that a server of the user never starts on its port', () => {
  assert.deepEqual(forCommands({ PORT: '4317', LLAMA_PORT: '4318', NO_OPEN: '1', MY_API_KEY: 'x', HF_HOME: 'D:/hf', PATH: '/bin' }), { HF_HOME: 'D:/hf', PATH: '/bin' });
});
