import { closeSync, mkdirSync, openSync, readSync, writeFileSync } from 'node:fs';
import { open } from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR } from '../config.js';

const KEY = 'tokenizer.chat_template';
/** The template comes after the word list, which takes up to about 20 MB. */
const SEARCH_BYTES = 48 * 1024 * 1024;
/** Key, value type (4 bytes) and text length (8 bytes) come before the text. */
const TYPE_BYTES = 4;
const LENGTH_BYTES = 8;
const TEXT_TYPE = 8;

/** Finds the template inside the start of a model file. It says how messages are written for the model. */
export function findTemplate(data: Buffer): string | undefined {
  const key = data.indexOf(KEY);
  const type = key + KEY.length;
  const start = type + TYPE_BYTES + LENGTH_BYTES;
  if (key < 0 || start > data.length || data.readUInt32LE(type) !== TEXT_TYPE) return undefined;
  const end = start + Number(data.readBigUInt64LE(type + TYPE_BYTES));
  return end <= data.length ? data.toString('utf8', start, end) : undefined;
}

const REFUSES_LATER_INSTRUCTIONS = /\{\{-? *raise_exception\('System message must be at the beginning\.?'\) *-?\}\}/;

/**
 * The agent also sends instructions in the middle of a conversation. Qwen 3.5 and models made from it stop with an
 * error then, so this writes them like any other turn, which is what Qwen 4 does. Undefined if nothing has to change.
 */
export function allowLaterInstructions(template: string): string | undefined {
  if (!REFUSES_LATER_INSTRUCTIONS.test(template) || !template.includes('<|im_start|>')) return undefined;
  return template.replace(REFUSES_LATER_INSTRUCTIONS, () => String.raw`{{- '<|im_start|>system\n' + content + '<|im_end|>\n' }}`);
}

const STEP_BYTES = 4 * 1024 * 1024;
const known = new Map<string, boolean>();

/** Whether the template of a model has a place for tools. Looked up once for each file, because the word list before it is long. */
export async function knowsTools(modelFile: string): Promise<boolean> {
  const before = known.get(modelFile);
  if (before !== undefined) return before;
  const handle = await open(modelFile);
  try {
    let data = Buffer.alloc(0);
    let template: string | undefined;
    while (template === undefined && data.length < SEARCH_BYTES) {
      const { buffer, bytesRead } = await handle.read(Buffer.alloc(STEP_BYTES), 0, STEP_BYTES, data.length);
      if (bytesRead === 0) break;
      data = Buffer.concat([data, buffer.subarray(0, bytesRead)]);
      template = findTemplate(data);
    }
    const isAble = template !== undefined && /\btools?\b/.test(template);
    known.set(modelFile, isAble);
    return isAble;
  } finally {
    await handle.close();
  }
}

/** Writes a corrected template next to the app's data and returns its path, if the model needs one. */
export function correctedTemplate(id: string, modelFile: string): string | undefined {
  const data = Buffer.alloc(SEARCH_BYTES);
  const handle = openSync(modelFile, 'r');
  let bytes: number;
  try {
    bytes = readSync(handle, data, 0, SEARCH_BYTES, 0);
  } finally {
    closeSync(handle);
  }
  const template = findTemplate(data.subarray(0, bytes));
  const corrected = template && allowLaterInstructions(template);
  if (!corrected) return undefined;
  const file = path.join(DATA_DIR, 'templates', `${id}.jinja`);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, corrected);
  return file;
}
