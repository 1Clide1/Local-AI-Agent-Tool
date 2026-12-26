import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { promisify } from 'node:util';
import { SYSTEM } from './platform.js';

const run = promisify(execFile);
const TIMEOUT_MS = 120_000;
/** Windows deletes files with longer paths for good, without a word. */
const LONGEST_PATH = 255;

/** What became of files: in the recycle bin of the device, or untouched, because the bin cannot take them. */
export type Recycled = { isDone: true } | { isDone: false; reason: string };

/**
 * The largest file that the bin of each drive takes, in MB. Windows deletes larger ones for good, so this has to be known before. A drive
 * without a bin, such as some external ones, has no entry.
 */
const ROOM_SCRIPT = `
$volume = (Get-Volume -DriveLetter $env:RECYCLE_DRIVE).UniqueId
if ($volume -notmatch '(\\{[0-9a-f-]+\\})') { exit }
$bin = Get-ItemProperty "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\BitBucket\\Volume\\$($Matches[1])" -ErrorAction SilentlyContinue
if ($bin -and -not $bin.NukeOnDelete) { $bin.MaxCapacity }`;
const MOVE_SCRIPT = `
Add-Type -AssemblyName Microsoft.VisualBasic
foreach ($file in ($env:RECYCLE_FILES | ConvertFrom-Json)) { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($file, 'OnlyErrorDialogs', 'SendToRecycleBin') }`;

const powershell = async (script: string, env: Record<string, string>): Promise<string> =>
  (await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { env: { ...process.env, ...env }, timeout: TIMEOUT_MS, windowsHide: true })).stdout.trim();

/** Whether all of these fit into the bin. Exported for the tests. */
export function whyNot(files: { path: string; bytes: number }[], mostMb: number | undefined): string | undefined {
  if (mostMb === undefined || Number.isNaN(mostMb)) return 'This drive has no recycle bin.';
  const mb = files.reduce((sum, { bytes }) => sum + bytes, 0) / 1024 ** 2;
  if (mb >= mostMb) return `It is larger than the recycle bin of this drive takes (${(mb / 1024).toFixed(1)} of ${(mostMb / 1024).toFixed(1)} GB).`;
  return files.some(({ path }) => path.length > LONGEST_PATH) ? 'Its path is too long for the recycle bin.' : undefined;
}

/** Moves files to the recycle bin of the device. Never deletes anything for good: if the bin cannot take all of them, nothing happens. */
export async function recycle(files: string[]): Promise<Recycled> {
  if (SYSTEM !== 'windows') {
    // Desktops on Linux and macOS have a bin too, but servers have none.
    const [program, args] = SYSTEM === 'mac' ? ['osascript', ['-e', `tell application "Finder" to delete {${files.map((file) => `POSIX file ${JSON.stringify(file)}`).join(', ')}}`]] as const : ['gio', ['trash', '--', ...files]] as const;
    return run(program, [...args], { timeout: TIMEOUT_MS }).then(() => ({ isDone: true as const }), () => ({ isDone: false as const, reason: 'This computer has no recycle bin that the app can use.' }));
  }
  const drives = new Set(files.map((file) => file.charAt(0).toUpperCase()));
  for (const drive of drives) {
    const own = files.filter((file) => file.charAt(0).toUpperCase() === drive);
    const sizes = await Promise.all(own.map(async (file) => ({ path: file, bytes: (await stat(file)).size })));
    const room = await powershell(ROOM_SCRIPT, { RECYCLE_DRIVE: drive }).catch(() => '');
    const reason = whyNot(sizes, room === '' ? undefined : Number(room));
    if (reason) return { isDone: false, reason };
  }
  await powershell(MOVE_SCRIPT, { RECYCLE_FILES: JSON.stringify(files) });
  return { isDone: true };
}
