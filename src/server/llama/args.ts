import type { Settings } from '../../shared/types.js';

export interface LaunchOptions {
  model: string;
  vision?: string;
  alias: string;
  port: number;
  settings: Settings;
}

/**
 * Tuned for an RTX 3070 (8 GB), Ryzen 5 3600 (6 cores) and 32 GB of DDR4.
 * `--fit` puts as many layers on the GPU as fit and leaves the remaining
 * mixture-of-experts weights in system RAM.
 */
export function launchArgs({ model, vision, alias, port, settings }: LaunchOptions): string[] {
  return [
    '--model', model,
    '--alias', alias,
    '--host', '127.0.0.1',
    '--port', String(port),
    '--ctx-size', String(settings.contextTokens),
    // One conversation at a time: a second slot would only split the memory.
    '--parallel', '1',
    '--fit', 'on',
    '--fit-target', '768',
    '--threads', '6',
    // The 11.5 GB n-gram table stays on the SSD and is read on demand.
    '--lazy-mode', 'on',
    // Keeps processed prompts in RAM, so switching chats skips most reprocessing.
    '--cache-ram', '1024',
    '--jinja',
    '--no-ui',
    ...(vision ? ['--mmproj', vision, '--no-mmproj-offload'] : []),
  ];
}
