import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from '../config.js';

const PLUGIN = 'mattpocock-skills@claude-plugins-official';

/** Finds the plugin that `claude plugin install --scope project` set up for this project. */
export function projectPlugins(): { type: 'local'; path: string }[] {
  const base = process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), '.claude');
  try {
    const registry = JSON.parse(readFileSync(path.join(base, 'plugins/installed_plugins.json'), 'utf8')) as {
      plugins: Record<string, { installPath: string; projectPath?: string }[]>;
    };
    const installs = registry.plugins[PLUGIN] ?? [];
    const install = installs.find((i) => i.projectPath && path.relative(i.projectPath, ROOT) === '');
    return install && existsSync(install.installPath) ? [{ type: 'local', path: install.installPath }] : [];
  } catch {
    return [];
  }
}
