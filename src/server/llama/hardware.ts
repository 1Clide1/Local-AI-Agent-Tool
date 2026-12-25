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

/** Asks NVIDIA's own tool about the graphics card. Returns nothing without an NVIDIA card. */
export async function readGpu(): Promise<Status['gpu']> {
  try {
    const { stdout } = await run(
      'nvidia-smi',
      ['--query-gpu=name,memory.used,memory.total,utilization.gpu', '--format=csv,noheader,nounits'],
      { timeout: 3000, windowsHide: true },
    );
    const [name, used, total, load] = stdout.trim().split('\n')[0]!.split(', ');
    return { name: name!, usedMb: Number(used), totalMb: Number(total), utilization: Number(load) };
  } catch {
    return undefined;
  }
}
