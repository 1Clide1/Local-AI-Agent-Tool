import { MORE_TOOLS, PREFIX } from './moreTools.js';

/** Requests that clearly need a certain tool. The first match counts, so the more special ones come first. */
const HINTS: { tool: string; when: string; asks: RegExp }[] = [
  {
    tool: 'model_search',
    when: 'to find or download an AI model',
    asks: /hugging ?face|\bsdxl\b|\bgguf\b|\b(?:ai|chat|language|quantized|small|smaller|fast|faster|better|new|another|different|other|image|picture|photo|video)\s+(?:\w+\s+)?models?\b|\bmodels?\b.*\b(?:good at|good for|for (?:math|coding|code|finance|writing|translat\w*|medical))/i,
  },
  { tool: 'chat_search', when: 'to search other chats', asks: /\b(?:earlier|other|previous|old|older|past|last)\s+(?:chats?|conversations?)\b|\bchat history\b/i },
  { tool: 'change_voice', when: 'to let the user pick a voice', asks: /\b(?:another|different|other|new|change|switch|male|female|robot)\b.*\bvoice\b|\bvoice\b.*\b(?:options?|change|switch)\b/i },
  { tool: 'web_scrape', when: 'to save a web page', asks: /\b(?:save|scrape)\b.*\b(?:page|site|website|https?:)/i },
  { tool: 'library_search', when: 'to search saved pages', asks: /\bsaved (?:web ?)?pages?\b/i },
  { tool: 'image_search', when: 'to find pictures on the web', asks: /\b(?:find|search|look|get|show)\b.*\b(?:pictures?|images?|photos?)\b/i },
  { tool: 'web_fetch', when: 'to open a link', asks: /https?:\/\//i },
  { tool: 'web_search', when: 'to search the web', asks: /\b(?:search|look up|look for|check|find)\b.*\b(?:web|internet|online|news)\b/i },
];

/**
 * A short note after the user's message about the tool to use. Small models often reach for a command instead, although the
 * instructions name the right tool. It only suggests: "find the user model in my code" stays a question about code.
 */
export function toolHint(text: string, direct: string[]): string {
  const hint = HINTS.find(({ asks }) => asks.test(text));
  if (!hint) return '';
  const name = direct.includes(hint.tool) ? PREFIX + hint.tool : `${PREFIX}${MORE_TOOLS} with name "${hint.tool}"`;
  return `\n\n(Use the tool ${name} ${hint.when}.)`;
}
