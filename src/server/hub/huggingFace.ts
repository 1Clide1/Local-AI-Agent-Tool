import { z } from 'zod';
import { CONTEXT } from '../../shared/types.js';
import { HttpStatusError, downloadReliably } from '../web/fetcher.js';
import { SUPPORTED_ARCHITECTURES, UNTESTED_ARCHITECTURES } from './architectures.js';

const SITE = 'https://huggingface.co';
const CHECK_TIMEOUT_MS = 15_000;
/** Names from the site become file and folder names here, so only plain ones are accepted. */
const REPO = /^[\w-][\w.-]*\/[\w-][\w.-]*$/;
const FILE = /^(?:[\w-][\w.+-]*\/)*[\w-][\w.+-]*\.gguf$/i;
const SHARD = /-\d{5}-of-(\d{5})\.gguf$/i;
const SHA256 = /^[0-9a-f]{64}$/;
const REVISION = /^[0-9a-f]{40}$/;

const fileSchema = z.object({ path: z.string(), size: z.number(), lfs: z.object({ oid: z.string().regex(SHA256) }).optional() });
const revisionSchema = z.object({ sha: z.string().regex(REVISION) });
const modelSchema = z.object({
  id: z.string(),
  sha: z.string().regex(REVISION),
  downloads: z.number().default(0),
  createdAt: z.string().default(''),
  /** "auto" or "manual" if the user has to sign in and accept conditions first. */
  gated: z.union([z.boolean(), z.string()]).default(false),
  pipeline_tag: z.string().nullish(),
  tags: z.array(z.string()).default([]),
  gguf: z.object({ total: z.number().default(0), architecture: z.string().optional(), context_length: z.number().default(0), chat_template: z.string().optional() }).nullish(),
});

export interface HubModel {
  id: string;
  /** The exact version that was looked at. */
  revision: string;
  downloads: number;
  createdAt: string;
  architecture?: string;
  /** Number of parameters, or 0 if the site does not know it. */
  parameters: number;
  /** What its maker says it is about, such as "math". */
  topics: string[];
  /** The model that this one was made smaller from. */
  original?: string;
  license?: string;
  /** It can chat, has a place for tools in its format, runs in this app's engine, and needs no sign-in. */
  isUsable: boolean;
  /** Its maker wants a sign-in first. */
  isGated?: boolean;
  /** Nobody tried this type of model in the app. */
  isUntested?: boolean;
  /** Tokens that it was made to keep in mind, or 0 if unknown. */
  context?: number;
}

export interface HubFile {
  path: string;
  /** Leads to one exact version of the file, so that it can never change. */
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

export const pageOf = (repo: string): string => `${SITE}/${checkRepo(repo)}`;

const CHAT_TASKS = ['text-generation', 'image-text-to-text', 'any-to-any'];
const tagValue = (tags: string[], start: string) => tags.find((t) => t.startsWith(start))?.slice(start.length);

/** Reads the site's answer to a search. */
export function parseModels(answer: unknown): HubModel[] {
  return z.array(modelSchema).parse(answer).filter((m) => REPO.test(m.id)).map(({ id, sha, downloads, createdAt, gated, pipeline_tag: task, tags, gguf }) => ({
    id,
    revision: sha,
    downloads,
    createdAt,
    architecture: gguf?.architecture,
    parameters: gguf?.total ?? 0,
    topics: tags.filter((t) => /^[\p{L}\d][\p{L}\d -]*$/u.test(t)).map((t) => t.toLowerCase()).slice(0, 30),
    original: tagValue(tags, 'base_model:quantized:'),
    license: tagValue(tags, 'license:'),
    context: gguf?.context_length ?? 0,
    ...(gated === false ? {} : { isGated: true }),
    ...(UNTESTED_ARCHITECTURES.has(gguf?.architecture ?? '') ? { isUntested: true } : {}),
    isUsable:
      gated === false &&
      (!task || CHAT_TASKS.includes(task)) &&
      (SUPPORTED_ARCHITECTURES.has(gguf?.architecture ?? '') || UNTESTED_ARCHITECTURES.has(gguf?.architecture ?? '')) &&
      // The app gives every model at least this much. Models that were trained for less lose track.
      (gguf?.context_length ?? 0) >= CONTEXT.min &&
      /\btools\b/.test(gguf?.chat_template ?? ''),
  }));
}

const MODEL_FIELDS = ['gguf', 'downloads', 'createdAt', 'sha', 'gated', 'tags', 'pipeline_tag'] as const;

/** Searches Hugging Face for models in the format of this app's engine. `filters` are the site's own, such as "author", and "topic". */
export async function searchModels({ topic, ...filters }: Record<string, string>, signal?: AbortSignal): Promise<HubModel[]> {
  const parameters = new URLSearchParams({ filter: 'gguf', sort: 'downloads', limit: '30', ...filters });
  if (topic) parameters.append('filter', topic);
  for (const field of MODEL_FIELDS) parameters.append('expand[]', field);
  const { body } = await downloadReliably(`${SITE}/api/models?${parameters.toString()}`, signal);
  return parseModels(JSON.parse(body));
}

/** One model by its name, also if it is a picture checkpoint and not a quantized chat model. */
export async function lookUpModel(repo: string, signal?: AbortSignal): Promise<HubModel | undefined> {
  const parameters = new URLSearchParams();
  for (const field of MODEL_FIELDS) parameters.append('expand[]', field);
  try {
    const { body } = await downloadReliably(`${SITE}/api/models/${checkRepo(repo)}?${parameters.toString()}`, signal);
    return parseModels([JSON.parse(body)])[0];
  } catch (error) {
    if (error instanceof HttpStatusError && NOT_THERE.includes(error.status)) return undefined;
    throw error;
  }
}

/** The site answers with these for names that do not exist, and for models that need an account. */
const NOT_THERE = [401, 403, 404];

/** The newest version of a repository. */
export async function latestRevision(repo: string, signal?: AbortSignal): Promise<string> {
  const { body } = await downloadReliably(`${SITE}/api/models/${checkRepo(repo)}/revision/main?expand[]=sha`, signal).catch((error: unknown) => {
    throw error instanceof HttpStatusError && NOT_THERE.includes(error.status) ? new Error(`Hugging Face has no free model with the name ${repo}. Check the name, or pick one from the search.`) : error;
  });
  return revisionSchema.parse(JSON.parse(body)).sha;
}

export const fileUrl = (repo: string, revision: string, file: string) => `${SITE}/${repo}/resolve/${revision}/${file}`;

/** Model files of a repository. Files without a checksum are left out, because they could not be verified. */
export async function listFiles(repo: string, signal?: AbortSignal, revision?: string): Promise<HubFile[]> {
  const version = revision ?? (await latestRevision(repo, signal));
  const { body } = await downloadReliably(`${SITE}/api/models/${checkRepo(repo)}/tree/${version}?recursive=true`, signal);
  return parseFiles(repo, version, JSON.parse(body));
}

/** Like `listFiles`, but also the format that whole picture models come in. It can only hold numbers, and no program. */
export async function listMediaFiles(repo: string, signal?: AbortSignal, revision?: string): Promise<HubFile[]> {
  const version = revision ?? (await latestRevision(repo, signal));
  const { body } = await downloadReliably(`${SITE}/api/models/${checkRepo(repo)}/tree/${version}?recursive=true`, signal);
  return parseFiles(repo, version, JSON.parse(body), /^(?:[\w-][\w.+-]*\/)*[\w-][\w.+-]*\.(?:gguf|safetensors)$/i);
}

/** One file of any type, for the models that this app names itself. */
export async function lookUpFile(repo: string, path: string, signal?: AbortSignal): Promise<HubFile> {
  const folder = path.includes('/') ? `/${path.slice(0, path.lastIndexOf('/'))}` : '';
  const { body } = await downloadReliably(`${SITE}/api/models/${checkRepo(repo)}/tree/main${folder}`, signal);
  const found = z.array(fileSchema).parse(JSON.parse(body)).find((f) => f.path === path);
  if (!found?.lfs) throw new Error(`${path} is no longer in ${repo}`);
  return { path, bytes: found.size, sha256: found.lfs.oid, url: fileUrl(repo, 'main', path) };
}

/** Keeps the model files that have a fingerprint to check the download with. */
export function parseFiles(repo: string, revision: string, listing: unknown, names = FILE): HubFile[] {
  return z.array(fileSchema).parse(listing).flatMap(({ path, size, lfs }) =>
    lfs && names.test(path) ? [{ path, bytes: size, sha256: lfs.oid, url: fileUrl(repo, revision, path) }] : [],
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

/**
 * Asks Hugging Face, without downloading, whether a link still leads to exactly this file: same size, same fingerprint.
 * Returns false if it does not. Throws if the site cannot be reached.
 */
export async function isCorrectLink(file: HubFile, signal?: AbortSignal): Promise<boolean> {
  const limit = AbortSignal.timeout(CHECK_TIMEOUT_MS);
  // The first answer describes the file, and only then leads to the server that holds it.
  const response = await fetch(file.url, { method: 'HEAD', redirect: 'manual', signal: signal ? AbortSignal.any([signal, limit]) : limit });
  if (response.status >= 500 || response.status === 429) throw new Error(`Hugging Face answered with ${response.status}. Try again in a few minutes.`);
  const size = Number(response.headers.get('x-linked-size'));
  const fingerprint = response.headers.get('x-linked-etag')?.replaceAll('"', '');
  return response.status < 400 && size === file.bytes && fingerprint === file.sha256;
}
