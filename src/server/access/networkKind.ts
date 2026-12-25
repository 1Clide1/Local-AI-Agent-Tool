import { execFile } from 'node:child_process';
import { isIP } from 'node:net';
import { promisify } from 'node:util';
import { SYSTEM } from '../platform.js';

const run = promisify(execFile);
const TIMEOUT_MS = 15_000;

export interface Network {
  /** What the system calls it, such as the name of the Wi-Fi. */
  name: string;
  /** The user told the system that they trust it. Only Windows knows this. Everywhere else, the app asks. */
  isPrivate: boolean;
}

/** Reads the answer of Windows: the kind on the first line, and the name on the second. */
export function readNetwork(answer: string): Network {
  const [kind = '', name = ''] = answer.split(/\r?\n/).map((line) => line.trim());
  // Networks of a company are managed by it, and count as trusted in Windows too.
  return { name: name || 'this network', isPrivate: /^(Private|DomainAuthenticated)$/.test(kind) };
}

/** Whether the network of an address is marked as private. Only looks, and changes neither the network nor the firewall. */
export async function networkOf(address: string): Promise<Network> {
  if (SYSTEM !== 'windows' || isIP(address) !== 4) return { name: 'this network', isPrivate: false };
  const script = `$p = Get-NetConnectionProfile -InterfaceIndex (Get-NetIPAddress -IPAddress '${address}').InterfaceIndex; $p.NetworkCategory.ToString(); $p.Name`;
  const { stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: TIMEOUT_MS }).catch(() => ({ stdout: '' }));
  return readNetwork(stdout);
}
