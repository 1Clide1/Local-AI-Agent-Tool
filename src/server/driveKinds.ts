import { execFile } from 'node:child_process';
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import type { DriveKind } from '../shared/drives.js';
import { SYSTEM } from './platform.js';

const run = promisify(execFile);
const TIMEOUT_MS = 20_000;
/** Asked again after this, because a drive can be plugged in later. */
const KEEP_MS = 10 * 60_000;

/** Which disk each letter is on, and what kind of disk that is. Reading this needs no rights of an administrator. */
const LOOK = `$ErrorActionPreference = 'SilentlyContinue'
$disks = @{}
Get-PhysicalDisk | ForEach-Object { $disks[[string]$_.DeviceId] = [string]$_.MediaType }
ConvertTo-Json -Compress @(Get-Partition | Where-Object DriveLetter | ForEach-Object { @{ letter = [string]$_.DriveLetter; type = [string]$disks[[string]$_.DiskNumber] } })`;

const answerSchema = z.array(z.object({ letter: z.string().regex(/^[A-Z]$/i), type: z.string() }));

/** Drives whose kind Windows does not know, such as some USB cases, are left out. */
export function readKinds(answer: string): Record<string, DriveKind> {
  const parsed = answerSchema.safeParse(JSON.parse(answer.trim() || '[]'));
  if (!parsed.success) return {};
  return Object.fromEntries(parsed.data.flatMap(({ letter, type }) => (type === 'SSD' || type === 'HDD' ? [[`${letter.toUpperCase()}:\\`, type === 'SSD' ? 'ssd' : 'hdd'] as const] : [])));
}

let latest: Record<string, DriveKind> | undefined;
let known: { at: number; kinds: Promise<Record<string, DriveKind>> } | undefined;
/** Whether each drive is an SSD or a hard disk. Takes some seconds the first time. Empty on systems other than Windows, where models do not move between drives. */
export function driveKinds(): Promise<Record<string, DriveKind>> {
  if (SYSTEM !== 'windows') return Promise.resolve({});
  if (known && Date.now() - known.at < KEEP_MS) return known.kinds;
  const kinds = run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', LOOK], { windowsHide: true, timeout: TIMEOUT_MS })
    .then(({ stdout }) => (latest = readKinds(stdout)))
    .catch(() => {
      known = undefined; // the next look at the list tries again
      // A failed look must not count as "every drive is an SSD".
      return latest ?? {};
    });
  known = { at: Date.now(), kinds };
  return kinds;
}

/** The drive that a file really is on, also if it was only linked. */
function rootOf(file: string): string {
  try {
    return path.parse(realpathSync(file)).root.toUpperCase();
  } catch {
    return path.parse(file).root.toUpperCase(); // gone meanwhile, and the engine says so
  }
}

/** The hard disk that one of the files is on, such as "D:". Undefined on an SSD, and if nobody knows what the drive is. */
export async function hardDiskOf(files: string[]): Promise<string | undefined> {
  const kinds = latest ?? (await driveKinds());
  return files.map(rootOf).find((root) => kinds[root] === 'hdd')?.replace(/\\$/, '');
}
