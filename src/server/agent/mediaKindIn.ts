import type { MediaKind } from '../../shared/media.js';
import type { ChatMessage } from '../../shared/types.js';

const VIDEO = /\b(?:video|text-to-video)s?\b[\w\s-]{0,30}\bmodels?\b|\bmodels?\b.{0,40}\b(?:videos?|clips?)\b|\b(?:fastwan|ti2v)\b/i;
const IMAGE = /\b(?:image|picture|photo|text-to-image|art)s?\b[\w\s-]{0,30}\bmodels?\b|\bmodels?\b.{0,40}\b(?:images?|pictures?|photos?|drawings?|art)\b|\b(?:sdxl|stable diffusion|z-image|flux)\b/i;
/** These read pictures and write text. */
const LOOKS = /\b(?:see|sees|read|reads|look|looks|understand|understands|describe|describes)\b/i;
const kindIn = (text: string): MediaKind | undefined => (LOOKS.test(text) ? undefined : VIDEO.test(text) ? 'video' : IMAGE.test(text) ? 'image' : undefined);

/** Small models forget to say that a model for pictures is wanted. The words of the user show it. */
export function mediaKindIn(description: string, messages: ChatMessage[]): MediaKind | undefined {
  const last = messages.findLast(({ role }) => role === 'user');
  return kindIn(description) ?? kindIn((last?.parts ?? []).map((part) => (part.type === 'text' ? part.text : '')).join(' '));
}
