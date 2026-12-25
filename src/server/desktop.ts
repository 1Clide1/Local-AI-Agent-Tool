import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { ROOT } from './config.js';

const run = promisify(execFile);
const LAUNCHER = path.join(ROOT, 'scripts/launch.mjs');
/** Where Windows looks up what `local-ai-agent:` links open. Only for this Windows user. */
const LINK_KEY = 'HKCU:\\Software\\Classes\\local-ai-agent';
/** Starts Node without showing a terminal window. */
const HOST = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32\\conhost.exe');
const ARGUMENTS = `--headless "${process.execPath}" "${LAUNCHER}"`;

const SHORTCUT = `$file = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Local AI Agent.lnk'`;
const ADD = `$ErrorActionPreference = 'Stop'
${SHORTCUT}
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($file)
$shortcut.TargetPath = $env:AGENT_HOST
$shortcut.Arguments = "$env:AGENT_ARGUMENTS --open"
$shortcut.WorkingDirectory = $env:AGENT_ROOT
$shortcut.IconLocation = $env:AGENT_ICON
$shortcut.Description = 'Chat, pictures and video with AI models on this computer'
$shortcut.Save()
New-Item '${LINK_KEY}\\shell\\open\\command' -Force | Out-Null
Set-Item '${LINK_KEY}' 'URL:Local AI Agent'
Set-ItemProperty '${LINK_KEY}' 'URL Protocol' ''
Set-Item '${LINK_KEY}\\shell\\open\\command' ('"' + $env:AGENT_HOST + '" ' + $env:AGENT_ARGUMENTS)`;
const REMOVE = `${SHORTCUT}
Remove-Item $file -ErrorAction SilentlyContinue
Remove-Item '${LINK_KEY}' -Recurse -ErrorAction SilentlyContinue
exit 0`;

/** Runs a script that uses the paths in the AGENT_ variables. */
async function powershell(script: string): Promise<string> {
  if (process.platform !== 'win32') throw new Error('This is only available on Windows');
  // Paths go through the environment, so that quotes in them cannot change the script.
  const env = { ...process.env, AGENT_HOST: HOST, AGENT_ARGUMENTS: ARGUMENTS, AGENT_ROOT: ROOT, AGENT_ICON: path.join(ROOT, 'public/icons/app.ico') };
  return (await run('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { env, windowsHide: true })).stdout;
}

/** Puts a shortcut on the desktop, and lets the "Start the harness" button start the app. */
export async function addToDesktop(): Promise<void> {
  await powershell(ADD);
}

export async function removeFromDesktop(): Promise<void> {
  await powershell(REMOVE);
}

/** Whether the start button works for this copy of the app. */
export async function isOnDesktop(): Promise<boolean> {
  if (process.platform !== 'win32') return false;
  const key = LINK_KEY.replace(':', '');
  const command = await run('reg', ['query', `${key}\\shell\\open\\command`, '/ve'], { windowsHide: true }).catch(() => undefined);
  return !!command?.stdout.includes(LAUNCHER);
}
