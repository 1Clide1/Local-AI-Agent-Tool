/** Clearly sexual words. Words with common harmless meanings are left out. */
const SEXUAL = /\b(porn\w*|nsfw|xxx|nudes?|nudity|naked|topless|erotic\w*|hentai|sex|sexual\w*|sexy|genitals?|penis|vagina|nipples?|orgasm\w*|masturbat\w*|blowjob|lingerie|fetish|bdsm|strip(per|tease)|undress\w*|18\s?\+|adults?[- ]only)(?!\w)/i;
/** Slang for the same. Plants, cats and words such as "badass" are not meant. */
const SLANG = /(?<![\w-])(ass(es)?|assholes?|pussy(?![- ]?(willow|cat|foot))|pussies|tits|titt(y|ies)|boobs?|boobies|bare breasts|cunts?|cum(ming|shots?)?|buttocks|butt ?cheeks|booty|anus|anal|vulva|clitoris|milfs?|upskirt|cleavage|panties|thongs?|dildos?|handjobs?|org(y|ies)|threesomes?|horny|seductive|suggestive)(?!\w)/i;
/** Other scenes that some people do not want to see without a warning. */
const VIOLENT = /\b(gore|gory|blood(y|bath|ied)|behead\w*|decapitat\w*|dismember\w*|mutilat\w*|corpses?|tortur\w*|massacre\w*|slaughter\w*)\b/i;
const MINOR = /\b(child(ren|like)?|kids?|minors?|underage\w*|teen(s|age\w*|ager\w*)?|preteens?|bab(y|ies)|toddlers?|infants?|boys?|girls?|school ?(boy|girl)s?|students?|pupils?|loli\w*|shota\w*|young(er)? looking|(1[0-7]|[1-9])[- ]?(years?[- ]?old|yo|y\/o))\b/i;
/** Signs that a prompt is about somebody who exists. */
const REAL_PERSON = /\b(deepfakes?|celebrit(y|ies)|famous|actress|actor|politicians?|president|influencers?|streamers?|my (ex|wife|husband|girlfriend|boyfriend|friend|boss|teacher|sister|brother|neighbou?r|co-?worker|colleague|classmate)\w*)\b/i;

/**
 * Whether the name of a model, its files or its topics say that it was made for sexual content. The families at the end learned from many such
 * pictures. In our test, one of them turned a stone golem into a woman with hardly any clothes, although nobody asked for that.
 */
export const isMatureModel = (...names: string[]): boolean => names.some((name) => /nsfw|porn|hentai|xxx|(?<![a-z])sex|nude|naked|erotic|lewd|not-for-all-audiences|un[cs]en[cs]o?red|pony[-_ ]?(?:diffusion|xl|v6|realism)|illustrious|noob-?ai/i.test(name));

export type Verdict = { kind: 'normal' } | { kind: 'mature' } | { kind: 'refused'; reason: string };

/** Whether the words themselves ask for sexual content. Violence is mature too, but it is not this. */
export const isSexualPrompt = (prompt: string): boolean => SEXUAL.test(prompt) || SLANG.test(prompt);

/**
 * Looks at the words of a prompt for a picture or video. Sexual content with anyone who may be under 18, or with
 * real people, is never made, and no setting changes that. A model made for sexual content can show it without being asked, so there
 * every prompt counts as sexual. A word list misses things, so this is a help and not a guarantee.
 */
export function judgePrompt(prompt: string, hasPhotos = false, isMature = false): Verdict {
  // A photo can show a real person, so sexual words never go with a picture the user adds.
  if (hasPhotos && isSexualPrompt(prompt)) return { kind: 'refused', reason: 'This app does not make sexual content from pictures that you add, because they can show real people.' };
  if (isMature || SEXUAL.test(prompt) || SLANG.test(prompt)) {
    if (MINOR.test(prompt)) return { kind: 'refused', reason: 'This app never makes sexual content with anyone who is or may be under 18.' };
    if (REAL_PERSON.test(prompt)) return { kind: 'refused', reason: 'This app does not make sexual content with real people.' };
    return { kind: 'mature' };
  }
  return { kind: VIOLENT.test(prompt) ? 'mature' : 'normal' };
}
