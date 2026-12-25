import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { ROOT } from './config.js';
import { SYSTEM } from './platform.js';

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
  // Paths go through the environment, so that quotes in them cannot change the script.
  const env = { ...process.env, AGENT_HOST: HOST, AGENT_ARGUMENTS: ARGUMENTS, AGENT_ROOT: ROOT, AGENT_ICON: path.join(ROOT, 'public/icons/app.ico') };
  return (await run('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { env, windowsHide: true })).stdout;
}

const LINUX_ENTRY = path.join(os.homedir(), '.local/share/applications/local-ai-agent.desktop');
const MAC_APP = path.join(os.homedir(), 'Desktop/Local AI Agent.app');
const MAC_REGISTER = '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';

/** The Linux entry for the application menu, the desktop and the "Start the harness" button. */
export const linuxEntry = (node: string, launcher: string, icon: string): string => `[Desktop Entry]
Type=Application
Name=Local AI Agent
Comment=Chat, pictures and video with AI models on this computer
Exec="${node}" "${launcher}" --open %u
Icon=${icon}
Terminal=false
Categories=Utility;
MimeType=x-scheme-handler/local-ai-agent;
`;

async function linuxDesktopFile(): Promise<string> {
  const folder = await run('xdg-user-dir', ['DESKTOP']).then((r) => r.stdout.trim(), () => path.join(os.homedir(), 'Desktop'));
  return path.join(folder, 'local-ai-agent.desktop');
}

async function addOnLinux(): Promise<void> {
  const entry = linuxEntry(process.execPath, LAUNCHER, path.join(ROOT, 'public/icons/512.png'));
  const desktop = await linuxDesktopFile();
  for (const file of [LINUX_ENTRY, ...(existsSync(path.dirname(desktop)) ? [desktop] : [])]) {
    await mkdir(path.dirname(file), { recursive: true });
    // Desktops only start entries that may be executed.
    await writeFile(file, entry, { mode: 0o755 });
  }
  // The shortcut works without this. Only the start button in the browser needs it.
  await run('xdg-mime', ['default', path.basename(LINUX_ENTRY), 'x-scheme-handler/local-ai-agent']).catch(() => undefined);
}

/** A Mac app is a folder with a description and a program, here a small script. */
async function addOnMac(): Promise<void> {
  const contents = path.join(MAC_APP, 'Contents');
  await mkdir(path.join(contents, 'MacOS'), { recursive: true });
  await writeFile(path.join(contents, 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Local AI Agent</string>
<key>CFBundleIdentifier</key><string>local.ai-agent</string>
<key>CFBundleExecutable</key><string>start</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleURLTypes</key><array><dict><key>CFBundleURLName</key><string>Local AI Agent</string>
<key>CFBundleURLSchemes</key><array><string>local-ai-agent</string></array></dict></array>
</dict></plist>
`);
  await writeFile(path.join(contents, 'MacOS/start'), `#!/bin/sh\nexec "${process.execPath}" "${LAUNCHER}" --open\n`, { mode: 0o755 });
  await run(MAC_REGISTER, ['-f', MAC_APP]).catch(() => undefined);
}

/** Puts a shortcut on the desktop, and lets the "Start the harness" button start the app. */
export async function addToDesktop(): Promise<void> {
  if (SYSTEM === 'windows') await powershell(ADD);
  else await (SYSTEM === 'mac' ? addOnMac() : addOnLinux());
}

export async function removeFromDesktop(): Promise<void> {
  if (SYSTEM === 'windows') await powershell(REMOVE);
  else if (SYSTEM === 'mac') await rm(MAC_APP, { recursive: true, force: true });
  else await Promise.all([LINUX_ENTRY, await linuxDesktopFile()].map((file) => rm(file, { force: true })));
}

/** Whether the shortcut exists and starts this copy of the app. */
export async function isOnDesktop(): Promise<boolean> {
  if (SYSTEM !== 'windows') {
    const file = SYSTEM === 'mac' ? path.join(MAC_APP, 'Contents/MacOS/start') : LINUX_ENTRY;
    return (await readFile(file, 'utf8').catch(() => '')).includes(LAUNCHER);
  }
  const key = LINK_KEY.replace(':', '');
  const command = await run('reg', ['query', `${key}\\shell\\open\\command`, '/ve'], { windowsHide: true }).catch(() => undefined);
  return !!command?.stdout.includes(LAUNCHER);
}
