import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { HttpError } from '../httpError.js';
import { z } from 'zod';
import { skillKind } from '../../shared/skillKind.js';
import type { Skill } from '../../shared/types.js';
import { readHeader } from '../agent/skills.js';
import { SKILLS_DIR } from '../config.js';
import { download, openPublic, readBody } from '../web/fetcher.js';

const LIMITS = { skills: 100, files: 500, fileBytes: 1_000_000, totalBytes: 10_000_000 };
const TIMEOUT_MS = 30_000;
const AT_ONCE = 8;

export interface RepoLink {
  owner: string;
  repo: string;
  /** Branch, tag or commit. */
  ref?: string;
  /** Folder inside the repository. */
  folder: string;
}

/** Understands links to a repository, to a folder in it, and to one SKILL.md file. */
export function parseRepoLink(link: string): RepoLink {
  const match = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w-]+)\/([\w.-]+?)(?:\.git)?(?:\/(?:tree|blob)\/([^/?#]+)(?:\/([^?#]*))?)?\/?(?:[?#].*)?$/i.exec(link.trim());
  const [, owner, repo] = match ?? [];
  if (!match || !owner || !repo || /^\.+$/.test(repo)) throw new Error('This is not a link to a GitHub repository, such as https://github.com/owner/name');
  const folder = decodeURIComponent(match[4] ?? '').replace(/\/?(SKILL\.md)?\/?$/, '');
  return { owner, repo, ...(match[3] ? { ref: match[3] } : {}), folder };
}

export interface TreeFile {
  path: string;
  size: number;
}

export interface FoundSkill {
  /** Folder in the repository. */
  folder: string;
  name: string;
  files: TreeFile[];
}

const isSafePath = (file: string) => file.split('/').every((part) => part !== '' && !/^\.+$|[\\:*?"<>|]/.test(part));

/** Every folder with a SKILL.md file. `listed` holds the folders that the repository itself publishes, if it says so. */
export function findSkills(files: TreeFile[], { folder, repo }: Pick<RepoLink, 'folder' | 'repo'>, listed?: string[]): FoundSkill[] {
  const inside = (file: string, dir: string) => dir === '' || file.startsWith(`${dir}/`);
  const folders = files
    .filter((f) => /(^|\/)SKILL\.md$/.test(f.path) && !/(^|\/)node_modules\//.test(f.path))
    .map((f) => path.posix.dirname(f.path).replace(/^\.$/, ''))
    .filter((dir) => dir === folder || inside(dir, folder))
    .filter((dir) => !listed || folder !== '' || listed.includes(dir));
  const taken = new Set<string>();
  return folders.map((dir) => {
    const base = (dir === '' ? repo : path.posix.basename(dir)).replace(/[^\w.-]/g, '-');
    let name = base;
    for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${base}-${i}`;
    taken.add(name.toLowerCase());
    return { folder: dir, name, files: files.filter((f) => inside(f.path, dir) && isSafePath(f.path) && f.size <= LIMITS.fileBytes) };
  });
}

const treeSchema = z.object({
  truncated: z.boolean(),
  tree: z.array(z.object({ path: z.string(), type: z.string(), mode: z.string(), size: z.number().optional() })),
});

/** Loads an answer of GitHub's API and explains its usual errors. */
async function readJson<T>(url: string, schema: z.ZodType<T>, signal?: AbortSignal): Promise<T> {
  try {
    return schema.parse(JSON.parse((await download(url, signal)).body));
  } catch (error) {
    const status = (error as { status?: number }).status;
    if (status === 404) throw new Error('GitHub cannot find this. Check the link. Private repositories do not work.', { cause: error });
    if (status === 403 || status === 429) throw new Error('GitHub allows 60 of these requests per hour. Try again later.', { cause: error });
    throw error;
  }
}

const rawUrl = ({ owner, repo }: RepoLink, ref: string, file: string) =>
  `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${file.split('/').map(encodeURIComponent).join('/')}`;

/** Runs a task for every item, a few at a time. */
async function forEach<T>(items: T[], task: (item: T) => Promise<void>): Promise<void> {
  const queue = items.values();
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (const item of queue) await task(item);
  }));
}

/** Looks up which skills a link leads to. Nothing is saved. */
export async function lookUpSkills(link: RepoLink, signal?: AbortSignal): Promise<{ ref: string; skills: FoundSkill[] }> {
  const api = `https://api.github.com/repos/${link.owner}/${link.repo}`;
  const ref = link.ref ?? (await readJson(api, z.object({ default_branch: z.string() }), signal)).default_branch;
  const { tree, truncated } = await readJson(`${api}/git/trees/${encodeURIComponent(ref)}?recursive=1`, treeSchema, signal);
  if (truncated) throw new Error('This repository is too large. Paste a link to the folder of one skill from a smaller repository.');
  // Links to other files could point outside the folder.
  const files = tree.filter((f) => f.type === 'blob' && f.mode !== '120000').map((f) => ({ path: f.path, size: f.size ?? 0 }));
  const manifest = '.claude-plugin/plugin.json';
  const plugin = files.some((f) => f.path === manifest)
    ? await readJson(rawUrl(link, ref, manifest), z.object({ skills: z.array(z.string()).optional().catch(undefined) }), signal)
    : {};
  const skills = findSkills(files, link, plugin.skills?.map((s) => path.posix.normalize(s).replace(/\/$/, '')));
  if (skills.length === 0) throw new Error('No skills found there. A skill is a folder with a SKILL.md file.');
  if (skills.length > LIMITS.skills) throw new Error(`That is ${skills.length} skills. Paste a link to a folder with at most ${LIMITS.skills}.`);
  return { ref, skills };
}

/** Name and description of the skills behind a link, for the user to look at before adding them. */
export async function previewSkills(link: RepoLink, signal?: AbortSignal): Promise<Skill[]> {
  const { ref, skills } = await lookUpSkills(link, signal);
  const previews = new Map<FoundSkill, Skill>();
  await forEach(skills, async (skill) => {
    const { body } = await download(rawUrl(link, ref, path.posix.join(skill.folder, 'SKILL.md')), signal);
    const { name = skill.name, description = '', kind, 'disable-model-invocation': isDisabled } = readHeader(body);
    if (isDisabled !== 'true') previews.set(skill, { id: skill.name, name, description, kind: skillKind({ name, description, kind }) });
  });
  // In the order of the repository, whichever download ended first.
  return skills.flatMap((s) => previews.get(s) ?? []);
}

/** Includes the owner, because many repositories are simply called "skills". */
export const pluginName = ({ owner, repo }: RepoLink) => `${owner}-${repo}`.toLowerCase().replace(/[^a-z0-9-]/g, '-');

/** Downloads one file and stops if it is larger than allowed. */
async function readFile(url: string, signal?: AbortSignal): Promise<Buffer> {
  const { response } = await openPublic(url, TIMEOUT_MS, signal);
  return readBody(response, LIMITS.fileBytes, 'A file is larger than GitHub said');
}

/**
 * Copies the skill folders behind a link, replacing an earlier copy of the same repository.
 * Only skills are taken. Hooks, servers and commands that a plugin may bring could run without asking.
 */
export async function addSkills(link: RepoLink, signal?: AbortSignal, dir = SKILLS_DIR): Promise<string> {
  const { ref, skills } = await lookUpSkills(link, signal);
  const files = skills.flatMap((s) => s.files.map((f) => ({ from: f.path, size: f.size, to: path.join(s.name, path.posix.relative(s.folder, f.path)) })));
  const bytes = files.reduce((sum, f) => sum + f.size, 0);
  if (files.length > LIMITS.files || bytes > LIMITS.totalBytes) {
    throw new Error(`These skills are too large (${files.length} files, ${(bytes / 1e6).toFixed(0)} MB). Paste a link to the folder of one skill.`);
  }
  const id = `${link.owner}--${link.repo}`.toLowerCase();
  const target = path.join(dir, id);
  const unfinished = `${target}.new`;
  try {
    await rm(unfinished, { recursive: true, force: true });
    await forEach(files, async ({ from, to }) => {
      const file = path.join(unfinished, 'skills', to);
      const data = await readFile(rawUrl(link, ref, from), signal);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, data);
    });
    await mkdir(path.join(unfinished, '.claude-plugin'), { recursive: true });
    await writeFile(path.join(unfinished, '.claude-plugin/plugin.json'), JSON.stringify({ name: pluginName(link), version: '1.0.0' }));
    await writeFile(path.join(unfinished, 'source.json'), JSON.stringify({ url: `https://github.com/${link.owner}/${link.repo}`, ref }));
    await rm(target, { recursive: true, force: true });
    await rename(unfinished, target);
  } finally {
    await rm(unfinished, { recursive: true, force: true });
  }
  return id;
}

/** Deletes a repository's skills. */
export async function removeSkills(id: string, dir = SKILLS_DIR): Promise<void> {
  if (!/^[\w.-]+--[\w.-]+$/.test(id)) throw new HttpError(404, 'Unknown skills');
  await rm(path.join(dir, id), { recursive: true, force: true });
}
