import { open } from 'node:fs/promises';

/** Bytes per GGUF value type; strings (8) and arrays (9) vary in length. */
const FIXED_SIZE: Record<number, number> = { 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8 };
const HEADER_BYTES = 1024 * 1024;

export interface ModelFacts {
  /** Longest context the model was trained for. */
  trainedContext?: number;
  /** Has a built-in module that predicts the next few tokens. */
  predictsAhead: boolean;
}

/** Reads facts that sit near the start of a model file. */
export async function readModelFacts(file: string): Promise<ModelFacts> {
  const handle = await open(file);
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(HEADER_BYTES), 0, HEADER_BYTES, 0);
    return parseFacts(buffer.subarray(0, bytesRead));
  } finally {
    await handle.close();
  }
}

/** Reads the facts at the start of a model file, without loading the model. */
function parseFacts(data: Buffer): ModelFacts {
  const facts: ModelFacts = { predictsAhead: false };
  if (data.toString('latin1', 0, 4) !== 'GGUF') throw new Error('This is not a GGUF model file');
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
      if (key.endsWith('.context_length') && type === 4) facts.trainedContext = u32();
      else if (key.endsWith('.nextn_predict_layers') && type === 4) facts.predictsAhead = u32() > 0;
      else skip(type);
    }
  } catch (error) {
    if (!(error instanceof RangeError)) throw error; // ran past the part that was read
  }
  return facts;
}
