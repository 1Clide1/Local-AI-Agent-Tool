import { existsSync, readFileSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Settings, Skill, SkillSource } from '../../shared/types.js';
import { ROOT, SKILLS_DIR } from '../config.js';

const PLUGIN = 'mattpocock-skills@claude-plugins-official';

export interface InstalledSource extends SkillSource {
  path: string;
}

function readJson(file: string): Record<string, unknown> {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/** Removes the quotes around a YAML value. */
function unquote(value: string): string {
  if (/^'.*'$/.test(value)) return value.slice(1, -1).replaceAll("''", "'");
  return /^".*"$/.test(value) ? value.slice(1, -1).replace(/\\(["\\])/g, '$1') : value;
}

/** Reads the values at the top of a SKILL.md file: plain, quoted, or spread over indented lines. */
export function readHeader(text: string): Record<string, string> {
  const block = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';
  const values: Record<string, string> = {};
  let key: string | undefined;
  for (const line of block.split(/\r?\n/)) {
    const [, name, value = ''] = /^([\w-]+):\s*(.*)$/.exec(line) ?? [];
    if (name) {
      key = name;
      values[key] = /^[>|][+-]?$/.test(value) ? '' : unquote(value);
    } else if (key && /^\s+\S/.test(line)) {
      values[key] = `${values[key]} ${line.trim()}`.trim();
    }
  }
  return values;
}

/** Reads one skill folder. Returns nothing if the model must not use the skill. */
function readSkill(plugin: string, dir: string): Skill | undefined {
  const file = path.join(dir, 'SKILL.md');
  if (!existsSync(file)) return undefined;
  const header = readHeader(readFileSync(file, 'utf8'));
  // The author wants people to start these by hand, so the model never sees them.
  if (header['disable-model-invocation'] === 'true') return undefined;
  const name = path.basename(dir);
  return { id: `${plugin}:${name}`, name: header.name ?? name, description: header.description ?? '' };
}

/** Reads a plugin folder with all its skills. */
function readSource(dir: string, id: string, url: string | undefined): InstalledSource {
  const plugin = readJson(path.join(dir, '.claude-plugin/plugin.json'));
  const name = typeof plugin.name === 'string' ? plugin.name : path.basename(dir);
  const skillsDir = path.join(dir, 'skills');
  const folders = Array.isArray(plugin.skills)
    ? plugin.skills.filter((s) => typeof s === 'string').map((s) => path.join(dir, s))
    : existsSync(skillsDir)
      ? readdirSync(skillsDir).map((s) => path.join(skillsDir, s))
      : [];
  return { id, name, ...(url ? { url } : {}), path: dir, skills: folders.map((f) => readSkill(name, f)).filter((s) => s !== undefined) };
}

/** The plugin that `claude plugin install --scope project` set up for this project. */
function projectPlugin(): InstalledSource[] {
  const base = process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), '.claude');
  const registry = readJson(path.join(base, 'plugins/installed_plugins.json')) as {
    plugins?: Record<string, { installPath: string; projectPath?: string }[]>;
  };
  const install = registry.plugins?.[PLUGIN]?.find((i) => i.projectPath && path.relative(i.projectPath, ROOT) === '');
  return install && existsSync(install.installPath) ? [readSource(install.installPath, 'project-plugin', undefined)] : [];
}

/** Everything that brings skills: the project's plugin and the repositories the user added. */
export function skillSources(dir = SKILLS_DIR): InstalledSource[] {
  const added = existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()) : [];
  return [
    ...projectPlugin(),
    ...added.map(({ name }) => {
      const folder = path.join(dir, name);
      return readSource(folder, name, String(readJson(path.join(folder, 'source.json')).url));
    }),
  ];
}

/** The skills the model may use, and the folders they are in. */
export function activeSkills({ isOn, off }: Settings['skills'], sources = skillSources()): { ids: string[]; folders: string[] } {
  if (!isOn) return { ids: [], folders: [] };
  const active = sources
    .map((source) => ({ folder: source.path, ids: source.skills.map((s) => s.id).filter((id) => !off.includes(id)) }))
    .filter(({ ids }) => ids.length > 0);
  return { ids: active.flatMap((a) => a.ids), folders: active.map((a) => a.folder) };
}
