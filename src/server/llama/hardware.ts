import { execFile } from 'node:child_process';
import os from 'node:os';
import { promisify } from 'node:util';
import type { Status } from '../../shared/types.js';

const run = promisify(execFile);

export function readRam(): Status['ram'] {
  const gb = 1024 ** 3;
  return { usedGb: (os.totalmem() - os.freemem()) / gb, totalGb: os.totalmem() / gb };
}

/** Windows counts two for each core of nearly every processor. */
export const physicalCores = (): number => Math.max(2, Math.ceil(os.cpus().length / 2));

/** What engines may use of the processor and the graphics card at most. The rest keeps the computer stable and usable. */
export const MOST_USED = 0.75;
/** Graphics memory that stays free for other programs next to a model that also needs the RAM. Everything on the card makes such a model faster. */
export const CARD_FREE_MB = 1024;
/**
 * Threads for an engine: as many as it likes, but never the whole processor, however small it is. With full power, one stays free, so that
 * the computer still reacts.
 */
export const threadsFor = (wish: number, all = os.cpus().length, limitsPower = true): number => Math.max(1, Math.min(wish, limitsPower ? Math.floor(all * MOST_USED) : all - 1));

interface CpuTimes {
  busy: number;
  total: number;
}

function readCpuTimes(): CpuTimes {
  const times = os.cpus().map((c) => c.times);
  const total = times.reduce((sum, t) => sum + t.user + t.nice + t.sys + t.irq + t.idle, 0);
  return { busy: total - times.reduce((sum, t) => sum + t.idle, 0), total };
}

/** Percentage of the processor in use between two readings. */
export function cpuShare(before: CpuTimes, after: CpuTimes): number {
  const total = after.total - before.total;
  return total > 0 ? Math.round(((after.busy - before.busy) / total) * 100) : 0;
}

const CPU_SAMPLE_MS = 1000;
let lastTimes = readCpuTimes();
let lastReadAt = Date.now();
let lastShare = 0;

/** Processor use since the previous call. Several open windows share one reading. */
export function readCpu(): Status['cpu'] {
  if (Date.now() - lastReadAt >= CPU_SAMPLE_MS) {
    const times = readCpuTimes();
    lastShare = cpuShare(lastTimes, times);
    lastTimes = times;
    lastReadAt = Date.now();
  }
  return { utilization: lastShare };
}

/** Part of the memory that macOS lets the graphics chip of an Apple processor use. */
const APPLE_GRAPHICS_SHARE = 0.7;

export interface Graphics {
  name: string;
  gb: number;
  /** Uses the same memory as the processor. */
  isShared: boolean;
}

/** The graphics chip that models can use. Cards by AMD and Intel work too, but do not tell how much memory they have. */
export async function readGraphics(): Promise<Graphics | undefined> {
  if (process.platform === 'darwin' && process.arch === 'arm64') {
    return { name: os.cpus()[0]?.model ?? 'Apple processor', gb: (os.totalmem() / 1024 ** 3) * APPLE_GRAPHICS_SHARE, isShared: true };
  }
  const gpu = await readGpu();
  return gpu && { name: gpu.name, gb: gpu.totalMb / 1024, isShared: false };
}

/** All callers within `ms` share one reading, also while it is still on its way. */
export function shareReading<T>(read: () => Promise<T>, ms: number, now: () => number = Date.now): () => Promise<T> {
  let latest: { at: number; reading: Promise<T> } | undefined;
  return () => {
    if (!latest || now() - latest.at >= ms) latest = { at: now(), reading: read() };
    return latest.reading;
  };
}

/** Each reading starts a program, so several open windows share one, and it does not happen every time that a page asks. */
const GPU_SAMPLE_MS = 5_000;

let isToolMissing = false;

/** Asks NVIDIA's own tool about the graphics card. Returns nothing without an NVIDIA card. */
export const readGpu = shareReading(askNvidia, GPU_SAMPLE_MS);

/** Without waiting for the next shared reading, for a look right before and after a model starts. */
export async function askNvidia(): Promise<Status['gpu']> {
  if (isToolMissing) return undefined;
  try {
    const { stdout } = await run(
      'nvidia-smi',
      ['--query-gpu=name,memory.used,memory.total,utilization.gpu', '--format=csv,noheader,nounits'],
      { timeout: 3000, windowsHide: true },
    );
    const [name = '', used, total, load] = (stdout.trim().split('\n')[0] ?? '').split(', ');
    return { name, usedMb: Number(used), totalMb: Number(total), utilization: Number(load) };
  } catch (error) {
    // The status is read every two seconds, so a computer without the tool is only asked once.
    isToolMissing = (error as NodeJS.ErrnoException).code === 'ENOENT';
    return undefined;
  }
}
