import { existsSync } from 'node:fs';

export type System = 'windows' | 'linux' | 'mac';

/** The operating system this app runs on. Anything unknown is treated like Linux. */
export const SYSTEM: System = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'mac' : 'linux';
export const SYSTEM_NAMES: Record<System, string> = { windows: 'Windows', linux: 'Linux', mac: 'macOS' };

/** Servers often have no screen, and then no window can open. */
export const hasScreen = (): boolean => SYSTEM !== 'linux' || !!(process.env.DISPLAY ?? process.env.WAYLAND_DISPLAY);

/** File name of a program, such as "llama-server.exe" on Windows. */
export const programName = (name: string): string => (SYSTEM === 'windows' ? `${name}.exe` : name);

const LINUX_BROWSERS = ['/opt/google/chrome/chrome', '/opt/microsoft/msedge/msedge'];
/** Windows always has Edge. Servers and containers usually have no browser, and then websites are only read as text. */
export const hasBrowser = (): boolean => SYSTEM !== 'linux' || LINUX_BROWSERS.some((file) => existsSync(file));
