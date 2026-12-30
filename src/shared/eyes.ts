import { chanceOf, type Reliability } from './reliability.js';

export interface CanSee {
  id: string;
  sizeGb: number;
  fitsGpu: boolean;
  /** It has the part for looking at pictures. */
  canSee?: boolean;
  reliability: Reliability;
}

/** The models that can look at photos, the best one first: quick ones on the graphics card, then the more accurate and the larger. */
export const eyesByQuality = <T extends CanSee>(models: T[]): T[] =>
  models.filter((m) => m.canSee).toSorted((a, b) => Number(b.fitsGpu) - Number(a.fitsGpu) || chanceOf(b.reliability) - chanceOf(a.reliability) || b.sizeGb - a.sizeGb);

/** The model that looks at photos: the one that the user chose, or else the best. */
export function eyesOf<T extends CanSee>(models: T[], chosen?: string): T | undefined {
  const able = eyesByQuality(models);
  return able.find((m) => m.id === chosen) ?? able[0];
}

/** What a choice means for the speed of the app. */
export const eyesNote = ({ fitsGpu, sizeGb }: Pick<CanSee, 'fitsGpu' | 'sizeGb'>): string =>
  !fitsGpu ? `Slow: its ${sizeGb.toFixed(1)} GB do not fit on the graphics card, so every photo can take minutes.` : sizeGb > 4 ? `Takes a few seconds longer to load, because it has ${sizeGb.toFixed(1)} GB.` : 'Quick to load.';
