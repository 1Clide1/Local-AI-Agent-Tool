import { execFile } from 'node:child_process';
import os from 'node:os';
import { promisify } from 'node:util';
import type { Status } from '../../shared/types.js';

const run = promisify(execFile);

export function readRam(): Status['ram'] {
  const gb = 1024 ** 3;
  return { usedGb: (os.totalmem() - os.freemem()) / gb, totalGb: os.totalmem() / gb };
}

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
