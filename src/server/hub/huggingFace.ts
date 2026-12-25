import { z } from 'zod';
import { download } from '../web/fetcher.js';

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

export function checkRepo(repo: string): string {
  if (!REPO.test(repo) || repo.includes('..')) throw new Error('Give the repository as owner/name');
  return repo;
}

export async function searchRepos(query: string, limit: number, signal?: AbortSignal): Promise<z.infer<typeof repoSchema>[]> {
  const parameters = new URLSearchParams({ search: query, filter: 'gguf', sort: 'downloads', limit: String(limit) });
  const { body } = await download(`${SITE}/api/models?${parameters}`, signal);
  return z.array(repoSchema).parse(JSON.parse(body)).filter((r) => REPO.test(r.id));
}

/** The most downloaded models that match, with what is needed to judge them. */
export async function topModels(filters: Record<string, string>, signal?: AbortSignal): Promise<HubModel[]> {
  const parameters = new URLSearchParams({ ...filters, filter: 'gguf', sort: 'downloads', limit: '10' });
  for (const field of ['gguf', 'downloads', 'createdAt']) parameters.append('expand[]', field);
  const { body } = await download(`${SITE}/api/models?${parameters}`, signal);
  return z.array(modelSchema).parse(JSON.parse(body)).filter((m) => REPO.test(m.id)).map(({ gguf, ...model }) => ({
    ...model,
    architecture: gguf?.architecture,
    usesTools: /\btools\b/.test(gguf?.chat_template ?? ''),
  }));
}

/** Model files of a repository. Files without a checksum are left out, because they could not be verified. */
export async function listFiles(repo: string, signal?: AbortSignal): Promise<HubFile[]> {
  const { body } = await download(`${SITE}/api/models/${checkRepo(repo)}/tree/main?recursive=true`, signal);
  return parseFiles(repo, JSON.parse(body));
}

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
