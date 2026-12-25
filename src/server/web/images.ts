import { z } from 'zod';
import { download } from './fetcher.js';

const responseSchema = z.object({
  results: z.array(
    z.object({
      title: z.string().nullish(),
      url: z.string().url(),
      foreign_landing_url: z.string().nullish(),
      creator: z.string().nullish(),
      license: z.string(),
      license_version: z.string().nullish(),
    }),
  ),
});

export interface ImageResult {
  title: string;
  url: string;
  page: string;
  credit: string;
}

/** Searches Openverse, which lists openly licensed images and needs no account or key. */
export async function searchImages(query: string, limit: number, signal?: AbortSignal): Promise<ImageResult[]> {
  const { body } = await download(
    `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&page_size=${limit}`,
    signal,
  );
  return responseSchema.parse(JSON.parse(body)).results.map((r) => ({
    title: r.title ?? 'Untitled',
    url: r.url,
    page: r.foreign_landing_url ?? r.url,
    credit: `${r.creator ?? 'Unknown creator'}, license: ${r.license} ${r.license_version ?? ''}`.trim(),
  }));
}
