export type MediaKind = 'image' | 'video';
/** The programs that can use the graphics card. Only one runs at a time, because they do not fit together. */
export type EngineId = 'chat' | MediaKind;

export type MediaModelId = 'image' | 'reference' | 'silentVideo' | 'soundVideo';
/** A model for pictures or videos in the menu of the chat. */
export interface MediaChoice {
  id: Exclude<MediaModelId, 'reference'>;
  kind: MediaKind;
  name: string;
  /** What it is good for, and how long it takes. */
  detail: string;
}

export type Shape = 'square' | 'wide' | 'tall';

/** What the user chose for each media engine. Kept while another engine runs. */
export interface MediaSettings {
  image: { shape: Shape };
  video: { shape: Exclude<Shape, 'square'>; seconds: number };
}

export const DEFAULT_MEDIA: MediaSettings = { image: { shape: 'square' }, video: { shape: 'wide', seconds: 5 } };
export const VIDEO_SECONDS = [3, 4, 5];

export const MEDIA_NAMES: Record<MediaKind, string> = { image: 'Z-Image Turbo', video: 'Video maker' };
export const MEDIA_WORDS: Record<MediaKind, string> = { image: 'picture', video: 'video' };
