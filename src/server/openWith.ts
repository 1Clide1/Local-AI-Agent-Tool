import { spawn } from 'node:child_process';
import path from 'node:path';
import { ROOT } from './config.js';
import { SYSTEM } from './platform.js';

const BROWSERS = ['chrome', 'firefox', 'msedge'];
/** The program that opens a folder or address with whatever the user has chosen for it. */
const OPENER = { windows: 'explorer.exe', linux: 'xdg-open', mac: 'open' }[SYSTEM];

/** Arguments for Windows' `start`. Without a known browser name, the default browser is used. */
export function startArguments(url: string, browser = ''): string[] {
  const known = BROWSERS.includes(browser.toLowerCase()) ? [browser.toLowerCase()] : [];
  return ['/c', 'start', '', ...known, url];
}

/** Starts a program and leaves it alone. A server without a screen may not have it. */
function launch(program: string, args: string[]): void {
  spawn(program, args, { windowsHide: true, stdio: 'ignore' }).on('error', (error) => console.error(error.message));
}

/** Shows a folder in the system's file manager. Explorer's exit code is ignored, because it reports failure even when it worked. */
export function openFolder(folder: string): void {
  spawn(OPENER, [folder], { stdio: 'ignore' }).on('error', (error) => console.error(error.message));
}

export function openBrowser(url: string): void {
  if (SYSTEM === 'windows') launch('cmd', startArguments(url, process.env.APP_BROWSER));
  else launch(OPENER, [url]);
}

/** Opens the app in a window of its own, without tabs and an address bar. The same script starts it from the desktop. */
export function openAppWindow(): void {
  launch(process.execPath, [path.join(ROOT, 'scripts/launch.mjs'), '--open']);
}

/** What a start from the terminal shows. A browser that the user chose gets a tab. */
export function showApp(url: string): void {
  if (process.env.APP_BROWSER) openBrowser(url);
  else openAppWindow();
}
