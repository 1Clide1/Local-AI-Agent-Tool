import { spawn } from 'node:child_process';

const BROWSERS = ['chrome', 'firefox', 'msedge'];

/** Arguments for Windows' `start`. Without a known browser name, the default browser is used. */
export function startArguments(url: string, browser = ''): string[] {
  const known = BROWSERS.includes(browser.toLowerCase()) ? [browser.toLowerCase()] : [];
  return ['/c', 'start', '', ...known, url];
}

/** Shows a folder in Windows' File Explorer. */
export function openFolder(folder: string): void {
  if (process.platform !== 'win32') throw new Error('Opening folders is only available on Windows');
  // Explorer reports failure even when it worked, so its exit code says nothing.
  spawn('explorer.exe', [folder], { stdio: 'ignore' }).on('error', (error) => console.error(error.message));
}

export function openBrowser(url: string): void {
  if (process.platform !== 'win32') return;
  spawn('cmd', startArguments(url, process.env.APP_BROWSER), { windowsHide: true, stdio: 'ignore' });
}
