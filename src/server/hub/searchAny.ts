import { z } from 'zod';
import type { OtherModel } from '../../shared/types.js';
import { isMatureModel } from '../media/mature.js';
import { downloadReliably } from '../web/fetcher.js';
import { SUPPORTED_ARCHITECTURES, UNTESTED_ARCHITECTURES } from './architectures.js';
import { pageOf } from './huggingFace.js';
import { modelLinks } from './modelLinks.js';
import { repoIn, searchWords } from './suggest.js';

const MOST = 8;
/** Below this it is mostly somebody's test. */
const LEAST_DOWNLOADS = 50;
const modelSchema = z.object({
  id: z.string().regex(/^[\w-][\w.-]*\/[\w-][\w.-]*$/),
  downloads: z.number().default(0),
  gated: z.union([z.boolean(), z.string()]).default(false),
  pipeline_tag: z.string().nullish(),
  tags: z.array(z.string()).default([]),
  gguf: z.object({ architecture: z.string().optional(), chat_template: z.string().optional() }).nullish(),
});
type AnyModel = z.infer<typeof modelSchema>;

/** What the site calls a purpose, in plain words. */
const PURPOSE: Record<string, string> = {
  'text-generation': 'Text', 'image-text-to-text': 'Text about pictures', 'any-to-any': 'Text, pictures and sound', 'text-to-image': 'Pictures', 'image-to-image': 'Pictures from pictures', 'text-to-video': 'Videos', 'image-to-video': 'Videos from pictures',
  'text-to-speech': 'Speech', 'automatic-speech-recognition': 'Speech to text', 'text-to-audio': 'Sound and music', 'feature-extraction': 'Finding similar texts', 'sentence-similarity': 'Finding similar texts', translation: 'Translation', summarization: 'Summaries',
  'image-classification': 'Sorting pictures', 'object-detection': 'Finding things in pictures', 'image-segmentation': 'Cutting out things in pictures', 'text-to-3d': '3D objects', 'image-to-3d': '3D objects',
};
const CHAT = new Set(['text-generation', 'image-text-to-text', 'any-to-any']);
const MEDIA = new Set(['text-to-image', 'image-to-image', 'text-to-video', 'image-to-video']);

/** Why a model that exists cannot be used here. Whatever can be used was already found by the other searches. */
export function whyNot({ gated, pipeline_tag: purpose, gguf, tags }: Omit<AnyModel, 'id' | 'downloads'>): string {
  if (gated !== false) return 'You have to sign in on its page and accept its conditions first, which the app cannot do for you.';
  if (tags.includes('lora') || tags.some((t) => t.startsWith('base_model:adapter:'))) return 'This is only an addition to another model.';
  if (purpose && MEDIA.has(purpose)) return 'The app has no settings for this type yet, it is too large for this graphics card, or it is here already.';
  if (purpose && !CHAT.has(purpose)) return 'The app has no engine for this kind of model.';
  if (!gguf) return 'This is not quantized. Search for its name with "GGUF" to find smaller versions that others made.';
  if (!SUPPORTED_ARCHITECTURES.has(gguf.architecture ?? '') && !UNTESTED_ARCHITECTURES.has(gguf.architecture ?? '')) return 'The engine of this app does not know this type.';
  if (!/\btools\b/.test(gguf.chat_template ?? '')) return 'It cannot use tools, which Chat and Agents need.';
  return 'It is too large for this computer, remembers too little, or has no version that keeps enough quality.';
}

/** Models of every kind on Hugging Face with this name, apart from those that were already found. They are only shown, with the reason why they cannot be used. */
export async function searchAny(description: string, found: string[], signal?: AbortSignal): Promise<OtherModel[]> {
  const words = repoIn(description) ?? searchWords(description).join(' ');
  if (!words) return [];
  const query = new URLSearchParams({ search: words, sort: 'downloads', limit: '30' });
  for (const field of ['downloads', 'gated', 'pipeline_tag', 'tags', 'gguf']) query.append('expand[]', field);
  const models = await modelLinks.search(`any ${words}`, z.array(modelSchema), async () => {
    const { body } = await downloadReliably(`https://huggingface.co/api/models?${query.toString()}`, signal);
    return z.array(z.unknown()).parse(JSON.parse(body)).flatMap((m) => modelSchema.safeParse(m).data ?? []);
  });
  const known = new Set(found.map((repo) => repo.toLowerCase()));
  return models.filter((m) => m.downloads >= LEAST_DOWNLOADS && !known.has(m.id.toLowerCase())).slice(0, MOST)
    .map((m) => ({ repo: m.id, page: pageOf(m.id), downloads: m.downloads, purpose: PURPOSE[m.pipeline_tag ?? ''] ?? m.pipeline_tag?.replaceAll('-', ' ') ?? 'Unknown purpose', reason: whyNot(m), ...(isMatureModel(m.id, ...m.tags) ? { isMature: true } : {}) }));
}
