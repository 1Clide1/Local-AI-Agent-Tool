export type MediaKind = 'image' | 'video';
/** The programs that can use the graphics card. Only one runs at a time, because they do not fit together. */
export type EngineId = 'chat' | MediaKind;

/** The kinds of models that the engine can run. Each needs other files next to it. */
export type MediaFamily = 'image' | 'reference' | 'sdxl' | 'silentVideo' | 'soundVideo';
/** The app's own model of a family, or one that the user added from Hugging Face. */
export type MediaModelId = MediaFamily | `hub:${string}`;

/** A picture or video model on Hugging Face that runs here. */
export interface FoundMedia {
  repo: string;
  file: string;
  kind: MediaKind;
  /** Everything that still has to be downloaded, also what it needs next to it. */
  bytes: number;
  quantizedBy: string;
  page: string;
  /** What it is good for. */
  detail: string;
  license?: string;
  /** Made for sexual content, so the app warns before the download. */
  isMature?: boolean;
}
export const MATURE_WARNING = 'This model was made for sexual content (18+). It can show it even if you do not ask for it. The app never makes sexual content with anyone who may be under 18, with real people, or from photos that you add.';
/** A model for pictures or videos in the menu of the chat. */
export interface MediaChoice {
  id: MediaModelId;
  kind: MediaKind;
  name: string;
  /** What it is good for, and how long it takes. */
  detail: string;
  /** Made for sexual content, so the menu can mark it. */
  isMature?: boolean;
}

/** Files that can help to make a picture or video. */
export const PICTURE_FILE = /\.(?:png|jpe?g|webp)$/i;
export const VIDEO_FILE = /\.(?:mp4|webm|mov|mkv|avi|m4v)$/i;

export type Shape = 'square' | 'wide' | 'tall';

/** What the user chose for each media engine. Kept while another engine runs. */
export interface MediaSettings {
  /** The size is only set by the app, for a picture that a video begins with. */
  image: { shape: Shape; size?: [width: number, height: number] };
  video: { shape: Exclude<Shape, 'square'>; seconds: number };
}

export const DEFAULT_MEDIA: MediaSettings = { image: { shape: 'square' }, video: { shape: 'wide', seconds: 5 } };
export const VIDEO_SECONDS = [3, 4, 5];

export const MEDIA_NAMES: Record<MediaKind, string> = { image: 'Z-Image Turbo', video: 'Video maker' };
export const MEDIA_WORDS: Record<MediaKind, string> = { image: 'picture', video: 'video' };
