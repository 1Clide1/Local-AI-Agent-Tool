import { spawn } from 'node:child_process';
import { SYSTEM } from '../platform.js';

/** Less than this, and the engine would only fetch pieces of the model all the time. */
const LEAST_GB = 6;
const LOOK_SECONDS = 2;
/** Once there is this much more room than needed, the model may take a part of it again. */
const EASE_GB = 1;
/** Other programs take RAM between two looks. Aiming a little higher keeps the limit true in that time as well. */
const RESERVE_GB = 0.7;
/** A model that is locked in RAM gives this much more back than needed at once, so that it does not have to do it all the time. */
const RELEASE_GB = 0.6;
const REST_SECONDS = 10;
/** The engine has loaded its model by then. What it has at that time is the model itself, and every piece of it is needed. */
const LOADED_SECONDS = 90;
/** Less than this is not worth it. */
const LEAST_RELEASE_GB = 0.3;

/**
 * Keeps RAM free for other programs while a model runs that is too large for this computer to hold comfortably. Such a model lies in the
 * file cache of the system. Windows counts every piece that the engine touched as taken, until next to nothing is left. With a hard limit
 * for the engine, Windows moves the other pieces to memory that any program can have at once, and that is still quick to come back.
 * It looks every few seconds, because other programs open and close, and ends together with the engine.
 *
 * `isGentle` is for a model that fits next to the other programs. In long conversations, its engine slowly fills the RAM with pages that it
 * read once from the SSD, about 1 GB in half an hour. The guard then takes back as much as was added since the start, and sets no limit: with
 * a limit, the model wrote 16 instead of 30 tokens per second. The model itself stays, because Windows would have to write it to the SSD. `onSize` hears how much RAM the engine has right now.
 */
export function guardRam(pid: number, limitGb: number, isGentle = false, onSize?: (engineGb: number) => void): void {
  if (SYSTEM !== 'windows') return; // Linux and macOS take back such memory by themselves
  const script = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type -Namespace App -Name Ram -MemberDefinition '
[DllImport("kernel32.dll", SetLastError=true)] public static extern bool SetProcessWorkingSetSizeEx(IntPtr process, IntPtr least, IntPtr most, uint flags);
[StructLayout(LayoutKind.Sequential)] public struct Memory { public uint length; public uint load; public ulong total; public ulong free; public ulong a; public ulong b; public ulong c; public ulong d; public ulong e; }
[DllImport("kernel32.dll")] public static extern bool GlobalMemoryStatusEx(ref Memory memory);'
$engine = Get-Process -Id ${pid}
$limit = ${Math.round((limitGb + (isGentle ? RESERVE_GB / 2 : RESERVE_GB)) * 1024)}MB
while (-not $engine.HasExited) {
  $engine.Refresh()
  $memory = New-Object App.Ram+Memory
  $memory.length = 64
  [void][App.Ram]::GlobalMemoryStatusEx([ref]$memory)
  $room = [long]$memory.free - $limit
  [Console]::Out.WriteLine($engine.WorkingSet64)
${isGentle ? `  if (-not $model -and ((Get-Date) - $engine.StartTime).TotalSeconds -gt ${LOADED_SECONDS}) { $model = $engine.WorkingSet64 }
  if ($model -and $room -lt 0 -and $engine.WorkingSet64 -gt $model + ${LEAST_RELEASE_GB * 1024}MB) {
    $most = [Math]::Max($model, $engine.WorkingSet64 + $room - ${RELEASE_GB * 1024}MB)
    [void][App.Ram]::SetProcessWorkingSetSizeEx($engine.Handle, [IntPtr]200MB, [IntPtr]$most, 6)
    [void][App.Ram]::SetProcessWorkingSetSizeEx($engine.Handle, [IntPtr]200MB, [IntPtr]([long]$memory.total), 10)
    Start-Sleep -Seconds ${REST_SECONDS}
  }` : `  if ($room -lt 0 -or $room -gt ${EASE_GB}GB) {
    $most = [Math]::Max(${LEAST_GB}GB, $engine.WorkingSet64 + $room)
    [void][App.Ram]::SetProcessWorkingSetSizeEx($engine.Handle, [IntPtr]200MB, [IntPtr]$most, 6)
  }`}
  Start-Sleep -Seconds ${LOOK_SECONDS}
}`;
  const guard = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  guard.stdout.on('data', (data: Buffer) => {
    const bytes = Number(data.toString().trim().split(/\s+/).at(-1));
    if (bytes > 0) onSize?.(bytes / 1024 ** 3);
  });
  guard.stderr.on('data', (data: Buffer) => {
    // PowerShell also sends its progress here.
    if (data.toString().includes('<S S="Error">')) console.warn('RAM guard:', data.toString().slice(0, 300));
  });
  guard.on('error', (error) => console.warn('RAM guard:', error.message));
  // It must not keep the app from ending.
  guard.unref();
}
