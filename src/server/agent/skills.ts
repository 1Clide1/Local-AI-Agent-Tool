import { existsSync, readFileSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Settings, Skill, SkillSource } from '../../shared/types.js';
import { skillKind, type SkillKind } from '../../shared/skillKind.js';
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
  const about = { name: header.name ?? name, description: header.description ?? '' };
  return { id: `${plugin}:${name}`, ...about, kind: skillKind({ ...about, kind: header.kind }) };
}

/** The folders of all skills of a plugin. */
function skillFolders(dir: string): string[] {
  const plugin = readJson(path.join(dir, '.claude-plugin/plugin.json'));
  const skillsDir = path.join(dir, 'skills');
  return Array.isArray(plugin.skills)
    ? (plugin.skills as unknown[]).filter((s) => typeof s === 'string').map((s) => path.join(dir, s))
    : existsSync(skillsDir)
      ? readdirSync(skillsDir).map((s) => path.join(skillsDir, s))
      : [];
}

const folderOf = (source: InstalledSource, id: string): string | undefined => skillFolders(source.path).find((folder) => path.basename(folder) === id.slice(id.indexOf(':') + 1));

/** Reads a plugin folder with all its skills. */
function readSource(dir: string, id: string, url: string | undefined): InstalledSource {
  const plugin = readJson(path.join(dir, '.claude-plugin/plugin.json'));
  const name = typeof plugin.name === 'string' ? plugin.name : path.basename(dir);
  return { id, name, ...(url ? { url } : {}), path: dir, skills: skillFolders(dir).map((f) => readSkill(name, f)).filter((s) => s !== undefined) };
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

/** Whether a skill comes with the app, and not from GitHub. The user does not have to agree to those one by one. */
export const isOwnSkill = (id: string, sources = skillSources()): boolean => sources.some(({ url, skills }) => url === undefined && skills.some((skill) => skill.id === id));

export interface ActiveSkills {
  ids: string[];
  folders: string[];
}

/** The skills of some kinds that are on, and the folders they are in. */
export function activeSkills({ isOn, off, kinds = {} }: Settings['skills'], wanted: SkillKind[], sources = skillSources()): ActiveSkills {
  if (!isOn) return { ids: [], folders: [] };
  const active = sources
    .map((source) => ({ folder: source.path, ids: source.skills.filter(({ id, kind }) => !off.includes(id) && wanted.includes(kinds[id] ?? kind)).map((s) => s.id) }))
    .filter(({ ids }) => ids.length > 0);
  return { ids: active.flatMap((a) => a.ids), folders: active.map((a) => a.folder) };
}

const LONGEST_GUIDE = 4_000;
const wordsOf = (text: string): Set<string> => new Set(text.toLowerCase().match(/[\p{L}]{4,}/gu) ?? []);

/**
 * Picture and video models cannot read instructions. The model that writes their descriptions gets the text of the one skill that
 * fits a wish best. With a single skill of that kind, there is nothing to choose.
 */
export function mediaGuide(settings: Settings['skills'], kind: 'image' | 'video', wish: string, sources = skillSources()): { name: string; text: string } | undefined {
  const { ids } = activeSkills(settings, [kind], sources);
  const wanted = wordsOf(wish);
  const found = sources.flatMap((source) => source.skills.filter(({ id }) => ids.includes(id)).map((skill) => ({ skill, source })));
  const best = found
    .map((entry) => ({ ...entry, score: [...wordsOf(`${entry.skill.name} ${entry.skill.description}`)].filter((word) => wanted.has(word)).length }))
    .toSorted((a, b) => b.score - a.score)[0];
  if (!best || (best.score === 0 && found.length > 1)) return undefined;
  const folder = folderOf(best.source, best.skill.id);
  const text = folder ? readFileSync(path.join(folder, 'SKILL.md'), 'utf8').replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---/, '').trim().slice(0, LONGEST_GUIDE) : '';
  return text ? { name: best.skill.name, text } : undefined;
}
