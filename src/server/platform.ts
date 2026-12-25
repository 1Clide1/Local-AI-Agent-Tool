export type System = 'windows' | 'linux' | 'mac';

/** The operating system this app runs on. Anything unknown is treated like Linux. */
export const SYSTEM: System = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'mac' : 'linux';
export const SYSTEM_NAMES: Record<System, string> = { windows: 'Windows', linux: 'Linux', mac: 'macOS' };

/** File name of a program, such as "llama-server.exe" on Windows. */
export const programName = (name: string): string => (SYSTEM === 'windows' ? `${name}.exe` : name);
