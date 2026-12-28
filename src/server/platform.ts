import './env.js'; // First, so that the .env file is read before anything asks for a setting
import { existsSync } from 'node:fs';
import path from 'node:path';

export type System = 'windows' | 'linux' | 'mac';

/** The operating system this app runs on. Anything unknown is treated like Linux. */
export const SYSTEM: System = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'mac' : 'linux';
export const SYSTEM_NAMES: Record<System, string> = { windows: 'Windows', linux: 'Linux', mac: 'macOS' };

/** Servers often have no screen, and then no window can open. */
export const hasScreen = (): boolean => SYSTEM !== 'linux' || !!(process.env.DISPLAY ?? process.env.WAYLAND_DISPLAY);

/** File name of a program, such as "llama-server.exe" on Windows. */
export const programName = (name: string): string => (SYSTEM === 'windows' ? `${name}.exe` : name);

/** Where Google Chrome is installed on each system. */
const CHROME: Record<System, string[]> = {
  windows: [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter((folder) => folder !== undefined).map((folder) => path.join(folder, 'Google/Chrome/Application/chrome.exe')),
  linux: ['/opt/google/chrome/chrome'],
  mac: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
};

/** Agents and screenshots use Google Chrome. Edge is only for tests, on computers that do not have Chrome. */
export const BROWSER_CHANNEL: 'chrome' | 'msedge' = process.env.TEST_BROWSER === 'msedge' ? 'msedge' : 'chrome';

/** Without Chrome, websites are only read as text. Servers and containers usually have none. */
export const hasBrowser = (): boolean => BROWSER_CHANNEL === 'msedge' || CHROME[SYSTEM].some((file) => existsSync(file));
