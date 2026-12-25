import { z } from 'zod';
import { downloadReliably } from '../web/fetcher.js';

const SITE = 'https://huggingface.co';
/** Names from the site become file and folder names here, so only plain ones are accepted. */
const REPO = /^[\w-][\w.-]*\/[\w-][\w.-]*$/;
const FILE = /^(?:[\w-][\w.+-]*\/)*[\w-][\w.+-]*\.gguf$/i;
const SHARD = /-\d{5}-of-(\d{5})\.gguf$/i;

const repoSchema = z.object({ id: z.string(), downloads: z.number().default(0) });
const fileSchema = z.object({ path: z.string(), size: z.number(), lfs: z.object({ oid: z.string().regex(/^[0-9a-f]{64}$/) }).optional() });

const modelSchema = z.object({
  id: z.string(),
  downloads: z.number().default(0),
  createdAt: z.string().default(''),
  gguf: z.object({ architecture: z.string().optional(), chat_template: z.string().optional() }).nullish(),
});

export interface HubModel {
  id: string;
  downloads: number;
  createdAt: string;
  architecture?: string;
  /** Its chat format has a place for tools, which this app depends on. */
  usesTools: boolean;
}

export interface HubFile {
  path: string;
  url: string;
  bytes: number;
  sha256: string;
}

/** Their quantized models keep the most quality for their size, so they come first wherever they exist. */
export const PREFERRED_PUBLISHER = 'unsloth';

/** Moves the preferred publisher's models to the front and keeps the order otherwise. */
export function preferredFirst<T extends { id: string }>(repos: T[]): T[] {
  const isPreferred = (repo: T) => repo.id.startsWith(`${PREFERRED_PUBLISHER}/`);
  return [...repos.filter(isPreferred), ...repos.filter((r) => !isPreferred(r))];
}

/** Refuses anything that is not a plain owner/name, because it becomes part of addresses and folder names. */
export function checkRepo(repo: string): string {
  if (!REPO.test(repo) || repo.includes('..')) throw new Error('Give the repository as owner/name');
  return repo;
}

/** Searches for models, with the preferred publisher's versions first. */
export async function searchRepos(query: string, limit: number, signal?: AbortSignal): Promise<z.infer<typeof repoSchema>[]> {
  const find = async (filters: Record<string, string>) => {
    const parameters = new URLSearchParams({ search: query, filter: 'gguf', sort: 'downloads', limit: String(limit), ...filters });
    const { body } = await downloadReliably(`${SITE}/api/models?${parameters}`, signal);
    return z.array(repoSchema).parse(JSON.parse(body)).filter((r) => REPO.test(r.id));
  };
  // Asked for separately, because a less popular preferred model would miss the general list.
  const found = (await Promise.all([find({ author: PREFERRED_PUBLISHER }), find({})])).flat();
  return preferredFirst([...new Map(found.map((r) => [r.id, r])).values()]).slice(0, limit);
}

/** The most downloaded models that match, with what is needed to judge them. */
export async function topModels(filters: Record<string, string>, signal?: AbortSignal): Promise<HubModel[]> {
  const parameters = new URLSearchParams({ ...filters, filter: 'gguf', sort: 'downloads', limit: '10' });
  for (const field of ['gguf', 'downloads', 'createdAt']) parameters.append('expand[]', field);
  const { body } = await downloadReliably(`${SITE}/api/models?${parameters}`, signal);
  return z.array(modelSchema).parse(JSON.parse(body)).filter((m) => REPO.test(m.id)).map(({ gguf, ...model }) => ({
    ...model,
    architecture: gguf?.architecture,
    usesTools: /\btools\b/.test(gguf?.chat_template ?? ''),
  }));
}

/** Model files of a repository. Files without a checksum are left out, because they could not be verified. */
export async function listFiles(repo: string, signal?: AbortSignal): Promise<HubFile[]> {
  const { body } = await downloadReliably(`${SITE}/api/models/${checkRepo(repo)}/tree/main?recursive=true`, signal);
  return parseFiles(repo, JSON.parse(body));
}

/** One file of any type, for the models that this app names itself. */
export async function lookUpFile(repo: string, path: string, signal?: AbortSignal): Promise<HubFile> {
  const folder = path.includes('/') ? `/${path.slice(0, path.lastIndexOf('/'))}` : '';
  const { body } = await downloadReliably(`${SITE}/api/models/${checkRepo(repo)}/tree/main${folder}`, signal);
  const found = z.array(fileSchema).parse(JSON.parse(body)).find((f) => f.path === path);
  if (!found?.lfs) throw new Error(`${path} is no longer in ${repo}`);
  return { path, bytes: found.size, sha256: found.lfs.oid, url: `${SITE}/${repo}/resolve/main/${path}` };
}

/** Keeps the model files that have a fingerprint to check the download with. */
export function parseFiles(repo: string, listing: unknown): HubFile[] {
  return z.array(fileSchema).parse(listing).flatMap(({ path, size, lfs }) =>
    lfs && FILE.test(path) ? [{ path, bytes: size, sha256: lfs.oid, url: `${SITE}/${repo}/resolve/main/${path}` }] : [],
  );
}

/** All parts of the model that `name` belongs to. Empty if a part is missing. */
export function partsOf(files: HubFile[], name: string): HubFile[] {
  const file = files.find((f) => f.path === name);
  const count = Number(SHARD.exec(name)?.[1] ?? 1);
  if (!file || count === 1) return file ? [file] : [];
  const prefix = name.replace(SHARD, '');
  const parts = files.filter((f) => SHARD.test(f.path) && f.path.replace(SHARD, '') === prefix);
  return parts.length === count ? parts : [];
}
