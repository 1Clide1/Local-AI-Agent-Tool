import { isLowSpec } from './lowSpec.js';
import type { Settings } from './types.js';

/** What a feature needs, as tested. `ramGb` is what it runs well with. */
interface Needs { what: string; gpuGb: number; ramGb: number; cores: number; asks: RegExp }

const MAKE = String.raw`\b(?:make|create|generate|draw|paint|render|produce|animate|turn|show me)\b[^.?!\n]{0,80}`;
/** Pictures in code, files and web pages are something else, and a weak computer can do that. */
const ABOUT_CODE = /\b(?:code|script|function|html|css|page|website|svg|ascii|component|folder|files?|resize|rename|convert|chart|table|prompt)\b/i;
const NEEDS: Needs[] = [
  { what: 'Making videos', gpuGb: 8, ramGb: 32, cores: 6, asks: new RegExp(`${MAKE}\\b(?:videos?|clips?|animations?|movies?)\\b`, 'i') },
  { what: 'Making pictures', gpuGb: 8, ramGb: 32, cores: 6, asks: new RegExp(`${MAKE}\\b(?:pictures?|images?|photos?|drawings?|paintings?|artworks?|portraits?|logos?)\\b`, 'i') },
  { what: 'Several agents at the same time', gpuGb: 8, ramGb: 32, cores: 6, asks: /\b(?:sub-?agents?|several agents|multiple agents|agents? in parallel)\b/i },
];

/**
 * If somebody asks for something that their computer is too weak for: a plain answer with what it has and what it would need.
 * It is written so that it can also be read aloud.
 */
export function tooWeakFor(text: string, settings: Pick<Settings, 'lowSpec' | 'computer'>): string | undefined {
  if (!isLowSpec(settings)) return undefined;
  const need = NEEDS.find(({ asks, what }) => asks.test(text) && (what === 'Several agents at the same time' || !ABOUT_CODE.test(text)));
  if (!need) return undefined;
  const { computer } = settings;
  const has = computer ? ` It has ${computer.gpuGb > 0 && !computer.isShared ? `a graphics card with ${Math.round(computer.gpuGb)} GB` : 'no graphics card of its own'} and ${Math.round(computer.ramGb)} GB of RAM.` : '';
  return `${need.what} does not work on this computer, because it is not powerful enough.${has}\n\nRecommended for this:\n- **Graphics card:** NVIDIA with ${need.gpuGb} GB or more\n- **RAM:** ${need.ramGb} GB\n- **Processor:** ${need.cores} cores or more\n\nWhat works well here: questions, texts, small programs, looking things up on the web, speaking to me, and having answers read aloud.`;
}
