import { MAX_NOTE_CHARS } from './memory.js';

const FOR_GOOD = /^\W*(?:(?:please|ok(?:ay)?|and|also)\W+)*(?:from now on|from here on|in (?:the )?future|remember (?:this|the|as a)? ?rule|new rule|rule)\b[\s,:-]*/i;
const HERE = /\b(?:in|for) (?:this|the current) (?:project|folder|app|repo)\b[\s,:-]*/i;
/** At the start of a message, these mean every time. "Never mind" does not. */
const ALWAYS = /^\W*(?:please\W+)?(?:always|never(?! mind))\s+\w+/i;

/**
 * A rule that the user gives in a message, such as "from now on, answer in short sentences". Small models say that they noted it, and do
 * not, so the app does it. Only the sentence with the rule counts, because a task can follow it.
 */
export function ruleIn(message: string): { text: string; isHere: boolean } | undefined {
  const sentence = /^[\s\S]*?(?:[.!?](?=\s|$)|\n|$)/.exec(message.trim())?.[0].trim() ?? '';
  if (sentence.endsWith('?') || sentence.length > MAX_NOTE_CHARS) return undefined;
  const isHere = HERE.test(sentence);
  const rest = sentence.replace(HERE, '').trim();
  if (!FOR_GOOD.test(rest) && !ALWAYS.test(rest)) return undefined;
  const text = rest.replace(FOR_GOOD, '').trim();
  return text.split(/\s+/).length < 2 ? undefined : { text: text.charAt(0).toUpperCase() + text.slice(1), isHere };
}
