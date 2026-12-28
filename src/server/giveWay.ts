import os from 'node:os';

/**
 * Lets a program that works hard give way: whatever the user does in other windows gets the processor first. While nothing else needs it,
 * the program is as fast as before. Only a wish, so a system that refuses it changes nothing.
 */
export function giveWay(pid: number | undefined): void {
  if (pid === undefined) return;
  try {
    os.setPriority(pid, os.constants.priority.PRIORITY_BELOW_NORMAL);
  } catch {
    // It ended at once, or the system does not allow it.
  }
}
