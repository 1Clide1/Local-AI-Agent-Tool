import type { UserPrompt } from './types.js';

/** What could happen at worst, in plain words. The first one that fits counts, so what loses data comes first. */
const RISKS: [about: RegExp, title: string, text: string][] = [
  [/delet|replac|overwrit|remov/i, 'Something could be deleted', 'What is there now can be lost for good. Only allow it if you do not need it any more.'],
  [/password|secret|key/i, 'Private data could get out', 'Passwords and keys belong to you. Whoever has them can use your accounts.'],
  [/install|download/i, 'New programs from the internet', 'They can change your computer and run code that nobody here has checked.'],
  [/publish|send|upload|buy|confirm|internet|website|address/i, 'This can leave your computer', 'Others may see it or act on it, and it cannot always be taken back.'],
  [/outside/i, 'Outside the chosen folder', 'Files of other projects or programs could change.'],
];

/** The heading and the explanation of a critical action. */
export function riskOfWarning(warning: string): { title: string; text: string } {
  const found = RISKS.find(([about]) => about.test(warning));
  return found ? { title: found[1], text: found[2] } : { title: 'This is a critical action', text: 'It can change your computer, and cannot always be undone.' };
}

/** A question of the agents for reading aloud. Critical ones start with the warning. */
export function questionAloud({ title, warning, options }: Pick<UserPrompt, 'title' | 'warning' | 'options'>): string {
  if (warning !== undefined) {
    const risk = riskOfWarning(warning);
    return `Careful. ${risk.title}. ${warning} ${risk.text} I need your permission: ${title} Please click your answer.`;
  }
  if (options.length === 0) return `Your turn: ${title.replace(/^Your turn: /, '')}${/[.?!]$/.test(title) ? '' : '.'} Tell me when you are done.`;
  return options.some(({ value }) => value === 'deny') ? `I need your permission: ${title}` : title;
}
