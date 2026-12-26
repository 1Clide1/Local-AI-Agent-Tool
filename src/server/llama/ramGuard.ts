import { spawn } from 'node:child_process';
import { SYSTEM } from '../platform.js';

/** Less than this, and the engine would only fetch pieces of the model all the time. */
const LEAST_GB = 6;
const LOOK_SECONDS = 4;
/** Once there is this much more room than needed, the model may take a part of it again. */
const EASE_GB = 1;

/**
 * Keeps RAM free for other programs while a model runs that is too large for this computer to hold comfortably. Such a model lies in the
 * file cache of the system. Windows counts every piece that the engine touched as taken, until next to nothing is left. With a hard limit
 * for the engine, Windows moves the other pieces to memory that any program can have at once, and that is still quick to come back.
 * It looks every few seconds, because other programs open and close, and ends together with the engine.
 */
export function guardRam(pid: number, limitGb: number): void {
  if (SYSTEM !== 'windows') return; // Linux and macOS take back such memory by themselves
  const script = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type -Namespace App -Name Ram -MemberDefinition '
[DllImport("kernel32.dll", SetLastError=true)] public static extern bool SetProcessWorkingSetSizeEx(IntPtr process, IntPtr least, IntPtr most, uint flags);
[StructLayout(LayoutKind.Sequential)] public struct Memory { public uint length; public uint load; public ulong total; public ulong free; public ulong a; public ulong b; public ulong c; public ulong d; public ulong e; }
[DllImport("kernel32.dll")] public static extern bool GlobalMemoryStatusEx(ref Memory memory);'
$engine = Get-Process -Id ${pid}
$limit = ${Math.round(limitGb * 1024)}MB
while (-not $engine.HasExited) {
  $engine.Refresh()
  $memory = New-Object App.Ram+Memory
  $memory.length = 64
  [void][App.Ram]::GlobalMemoryStatusEx([ref]$memory)
  $room = [long]$memory.free - $limit
  if ($room -lt 0 -or $room -gt ${EASE_GB}GB) {
    $most = [Math]::Max(${LEAST_GB}GB, $engine.WorkingSet64 + $room)
    [void][App.Ram]::SetProcessWorkingSetSizeEx($engine.Handle, [IntPtr]200MB, [IntPtr]$most, 6)
  }
  Start-Sleep -Seconds ${LOOK_SECONDS}
}`;
  const guard = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  guard.stderr.on('data', (data: Buffer) => {
    // PowerShell also sends its progress here.
    if (data.toString().includes('<S S="Error">')) console.warn('RAM guard:', data.toString().slice(0, 300));
  });
  guard.on('error', (error) => console.warn('RAM guard:', error.message));
  // It must not keep the app from ending.
  guard.unref();
}
