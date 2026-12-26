/** Which kind of model a skill is made for. */
export type SkillKind = 'text' | 'image' | 'video';
export const SKILL_KINDS: Record<SkillKind, string> = { text: 'Text and code', image: 'Pictures', video: 'Video' };

const MAKES = String.raw`\b(?:generat|creat|mak|writ|craft|design|render|produc)\w*\s+(?:[\w-]+\s+){0,4}?`;
const VIDEO = new RegExp(String.raw`text[- ]to[- ]video|image[- ]to[- ]video|\b(?:video|clip)[- ](?:generat|prompt|model|creat)\w*|${MAKES}(?:videos?|clips?)\b|\b(?:sora|veo|ltx|wan ?2|seedance|kling)\b`, 'i');
const IMAGE = new RegExp(String.raw`text[- ]to[- ]image|\b(?:image|picture|photo|art|illustration)[- ](?:generat|prompt|model|creat)\w*|${MAKES}(?:images?|pictures?|photos?|illustrations?|portraits?)\b|\b(?:stable diffusion|midjourney|dall-?e|z-image|flux(?:\.\d)?)\b`, 'i');
/** Programs that handle files or pages are written by a text model, also when pictures are involved. */
const CODE = /\b(python|javascript|typescript|react|html|css|svg|pdf|ffmpeg|remotion|p5\.js|library|script|api|code)\b/i;

/** Reads the kind from the header, or works it out from the name and the description. The user can change it. */
export function skillKind({ name, description, kind }: { name: string; description: string; kind?: string }): SkillKind {
  if (kind === 'image' || kind === 'video' || kind === 'text') return kind;
  const text = `${name.replace(/[-_]/g, ' ')}. ${description}`;
  if (CODE.test(text)) return 'text';
  if (VIDEO.test(text)) return 'video';
  return IMAGE.test(text) ? 'image' : 'text';
}
