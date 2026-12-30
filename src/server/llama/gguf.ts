import { open, stat } from 'node:fs/promises';

/** Bytes per GGUF value type; strings (8) and arrays (9) vary in length. */
const FIXED_SIZE: Record<number, number> = { 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8 };
const HEADER_BYTES = 1024 * 1024;

export interface ModelFacts {
  /** Longest context the model was trained for. */
  trainedContext?: number;
  /** Has a built-in module that predicts the next few tokens. */
  predictsAhead: boolean;
  /** The type of the model, such as "qwen35". */
  architecture?: string;
  /** It is made of experts, of which every word only needs a few. */
  hasExperts?: boolean;
  /** Graphics memory that every token of the conversation takes, in bytes. Missing for models that count it differently in each layer. */
  bytesPerToken?: number;
}

/** The engine keeps the conversation with 8 bits for each number, and a bit more for every group of 32. */
const BYTES_PER_NUMBER = 34 / 32;

/** Works out how much memory a token takes from the shape of the model. */
function bytesPerToken(shape: Record<string, number>): number | undefined {
  const { block_count: blocks, head_count: heads, head_count_kv: kept = heads, embedding_length: width, full_attention_interval: interval = 1 } = shape;
  if (!blocks || !heads || !kept || !width) return undefined;
  const { key_length: key = width / heads, value_length: value = width / heads } = shape;
  // Some models only keep every token in some layers, and a short summary in the others.
  return Math.ceil(blocks / interval) * kept * (key + value) * BYTES_PER_NUMBER;
}
const SHAPE = /\.(?:attention\.)?(block_count|head_count|head_count_kv|embedding_length|key_length|value_length|full_attention_interval)$/;

/** Facts of a file that did not change, so the status poll does not read every model header again. */
const known = new Map<string, { mark: string; facts: ModelFacts }>();

/** Reads facts that sit near the start of a model file. */
export async function readModelFacts(file: string): Promise<ModelFacts> {
  const info = await stat(file);
  const mark = `${info.mtimeMs} ${info.size}`;
  const cached = known.get(file);
  if (cached?.mark === mark) return cached.facts;
  const handle = await open(file);
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(HEADER_BYTES), 0, HEADER_BYTES, 0);
    const facts = parseFacts(buffer.subarray(0, bytesRead));
    known.set(file, { mark, facts });
    return facts;
  } finally {
    await handle.close();
  }
}

/** Reads the facts at the start of a model file, without loading the model. */
function parseFacts(data: Buffer): ModelFacts {
  const facts: ModelFacts = { predictsAhead: false };
  if (data.toString('latin1', 0, 4) !== 'GGUF') throw new Error('This is not a GGUF model file');
  const shape: Record<string, number> = {};
  let isUneven = false;
  let offset = 24; // magic, version, tensor count, key count
  const u32 = () => data.readUInt32LE((offset += 4) - 4);
  const u64 = () => Number(data.readBigUInt64LE((offset += 8) - 8));
  const skip = (type: number): void => {
    const size = FIXED_SIZE[type];
    if (type === 8) {
      // Read the length first: `offset += u64()` would use the offset from before the read.
      const length = u64();
      offset += length;
    } else if (type === 9) {
      const item = u32();
      const count = u64();
      const itemSize = FIXED_SIZE[item];
      if (itemSize !== undefined) offset += itemSize * count;
      else for (let i = 0; i < count; i++) skip(item);
    } else if (size !== undefined) offset += size;
    else throw new RangeError(`Unknown GGUF type ${type}`);
  };
  try {
    const keys = Number(data.readBigUInt64LE(16));
    for (let i = 0; i < keys; i++) {
      const length = u64();
      const key = data.toString('utf8', offset, (offset += length));
      const type = u32();
      if (key === 'general.architecture' && type === 8) {
        const size = u64();
        facts.architecture = data.toString('utf8', offset, (offset += size));
      } else if (key.endsWith('.context_length') && type === 4) facts.trainedContext = u32();
      else if (key.endsWith('.expert_count') && type === 4) facts.hasExperts = u32() > 0;
      else if (key.endsWith('.nextn_predict_layers') && type === 4) facts.predictsAhead = u32() > 0;
      else {
        const name = SHAPE.exec(key)?.[1];
        if (name && type === 4) shape[name] = u32();
        else {
          if (name || key.endsWith('.sliding_window')) isUneven = true;
          skip(type);
        }
      }
    }
  } catch (error) {
    if (!(error instanceof RangeError)) throw error; // ran past the part that was read
  }
  const perToken = isUneven ? undefined : bytesPerToken(shape);
  return perToken ? { ...facts, bytesPerToken: perToken } : facts;
}
