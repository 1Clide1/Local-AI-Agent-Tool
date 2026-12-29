import path from 'node:path';
import type { Attachment } from '../../shared/types.js';
import { UPLOADS_DIR } from '../config.js';
import { isHelp } from '../media/helpFiles.js';

/** Only files that were added to this work. The page names them, so they are checked. */
export const ownAttachments = (id: string, files: Attachment[]): Attachment[] => {
  const own = path.join(UPLOADS_DIR, id);
  return files.filter((file) => path.dirname(path.resolve(file.path)) === own);
};
export const picturesOf = (files: Attachment[]): Attachment[] => files.filter(({ name }) => isHelp(name));

/** What the agents read about the files that came with a request. `seen` is what the model with eyes said about the pictures. */
export function attachedText(files: Attachment[], seen: string | undefined): string {
  if (files.length === 0) return '';
  const list = files.map(({ name, path: place }) => `- ${name}: ${place}`).join('\n');
  const looked = seen ? `\nWhat is on the pictures and videos, as somebody saw it who looked at them for you:\n${seen}` : picturesOf(files).length > 0 ? '\nNobody could look at the pictures, so say that if it matters.' : '';
  return `\n\nThe user attached these files. Read the texts with the Read tool before you start:\n${list}${looked}`;
}

/** For a chat model without eyes. It does not get the paths, because it would only try to open the pictures. */
export function seenText(pictures: Attachment[], seen: string | undefined): string {
  if (pictures.length === 0) return '';
  const names = pictures.map(({ name }) => name).join(', ');
  return seen
    ? `\n\n(The user attached ${names}. You cannot open pictures yourself, but another model looked at them for you. Answer from this, without a tool. What is on them:\n${seen})`
    : `\n\n(The user attached ${names}, but nobody could look at them. Say so in one sentence, and help with the rest.)`;
}
