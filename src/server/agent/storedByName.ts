import { stat } from 'node:fs/promises';
import path from 'node:path';
import type { Model } from '../llama/models.js';
import { storedModels, type StoredModel } from '../modelList.js';

export interface NamedModel extends StoredModel {
  sizeGb: number;
  /** Where its files are now. */
  place: string;
}

/** Every model for text, pictures and videos on this computer, for moving and deleting by name. */
export async function allStored(chatModels: Model[]): Promise<NamedModel[]> {
  return Promise.all(storedModels(chatModels).filter(({ kind }) => kind !== 'voice').map(async (model) => {
    const sizes = await Promise.all(model.files.map((file) => stat(file).then((s) => s.size, () => 0)));
    return { ...model, sizeGb: sizes.reduce((a, b) => a + b, 0) / 1024 ** 3, place: path.dirname(model.files[0] ?? '') };
  }));
}

const plain = (name: string): string => name.toLowerCase().replace(/[^a-z0-9.]/g, '');
/** The model with this name, or the only one whose name contains it. Never a guess between two. */
export function named<T extends { name: string }>(models: T[], name: string): T | undefined {
  const wanted = plain(name.replace(/^.*\//, ''));
  if (!wanted) return undefined;
  const near = models.filter((m) => plain(m.name).includes(wanted));
  return models.find((m) => plain(m.name) === wanted) ?? (near.length === 1 ? near[0] : undefined);
}
export const listOf = (models: NamedModel[]): string => models.map((m) => `${m.name} (${m.use}, ${m.sizeGb.toFixed(1)} GB) in ${m.place}`).join('\n');
