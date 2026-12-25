import { spawn } from 'node:child_process';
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
