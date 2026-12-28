import type { VoiceKind } from './types.js';

/** What somebody wants to change about the voice of the app. `pick` shows the choices. */
export type VoiceWish = { kind: 'pick' } | { kind: 'on' } | { kind: 'off' } | { kind: 'use'; voice: VoiceKind };

const LONGEST = 160;
/** Work that has to do with voices, such as a text or a program, is for the model. */
const OTHER_WORK = /\b(?:passive|active voice|essay|text|story|poem|write|build|code|app|website|page|video|record\w*|character|brand|files?|function|script|program|song|email|bug|explain|what is|how do(?:es)?)\b/i;
const ABOUT_VOICE = /\bvoices?\b/i;
const CHANGES = /\b(?:chang\w*|switch\w*|swap|use|set|want|like|need|give|choose|pick|try|different|another|new|other|next|turn on|speak|talk|sound|can (?:i|you)|options?|list|which)\b/i;
const SPEAKS = /\b(?:speak|talk|sound|read)\b/i;
const OFF = /\b(?:no|stop|without|disable|mute|turn off|switch off|turn .{1,30} off)\b.*\b(?:voice|speaking|talking|reading|read(?:ing)? (?:out loud|aloud))\b|\b(?:voice|reading aloud|spoken answers)\b.*\boff\b|^\W*(?:stop talking|be quiet|shut up)\b/i;
const ON = /\b(?:turn on|switch on|enable|start)\b.*\b(?:voice|speaking|reading aloud|spoken answers)\b|\b(?:voice|spoken answers)\b.*\bon\b|\bread\b.{0,40}\b(?:out loud|aloud)\b.{0,20}(?:from now on|always)|^\W*(?:please )?(?:speak|talk) to me\W*$/i;
const NAMES: [RegExp, VoiceKind][] = [
  [/\b(?:female|woman(?:'s)?|women|girl|lady)\b/i, 'female'],
  [/\b(?:male|man(?:'s)?|guy|boy)\b/i, 'male'],
  [/\b(?:sam|robot\w*)\b/i, 'sam'],
];

/**
 * Understands a message that is only about the voice of the app. The app does this itself, so that it works in Chat and Agents, at once, with
 * every model and also without one.
 */
export function voiceWish(message: string): VoiceWish | undefined {
  const text = message.trim();
  if (text.length > LONGEST || OTHER_WORK.test(text)) return undefined;
  if (OFF.test(text)) return { kind: 'off' };
  const voice = NAMES.find(([name]) => name.test(text))?.[1];
  if (voice && (ABOUT_VOICE.test(text) ? CHANGES.test(text) || text.split(/\s+/).length <= 4 : SPEAKS.test(text) && /\b(?:like|as) (?:a|an|the)?\s*/i.test(text) && /\b(?:speak|talk|sound)\b/i.test(text))) return { kind: 'use', voice };
  if (ON.test(text)) return { kind: 'on' };
  return ABOUT_VOICE.test(text) && CHANGES.test(text) ? { kind: 'pick' } : undefined;
}
