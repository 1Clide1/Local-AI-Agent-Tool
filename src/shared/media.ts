export type MediaKind = 'image' | 'video';
/** The programs that can use the graphics card. Only one runs at a time, because they do not fit together. */
export type EngineId = 'chat' | MediaKind;

export type Shape = 'square' | 'wide' | 'tall';

/** What the user chose for each media engine. Kept while another engine runs. */
export interface MediaSettings {
  image: { shape: Shape };
  video: { shape: Exclude<Shape, 'square'>; seconds: number };
}

export const DEFAULT_MEDIA: MediaSettings = { image: { shape: 'square' }, video: { shape: 'wide', seconds: 5 } };
export const VIDEO_SECONDS = [3, 4, 5];

export const ENGINE_LABELS: Record<EngineId, string> = { chat: 'Chat', image: 'Images', video: 'Video' };
export const MEDIA_NAMES: Record<MediaKind, string> = { image: 'Z-Image Turbo', video: 'Video maker' };
export const MEDIA_WORDS: Record<MediaKind, string> = { image: 'picture', video: 'video' };
