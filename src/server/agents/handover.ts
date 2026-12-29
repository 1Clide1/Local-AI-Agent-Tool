import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const CODE = /(?<!\.d)\.(?:[cm]?[jt]sx?|py|go|rs|java|cs|php|rb|vue|svelte|html|css)$/i;
/** With fewer files it was a small change, which the report covers. */
const SESSION_FILES = 3;
const LEAST_README = 400;
export const LEAST_EXPLANATION = 300;
const MOST_NAMES = 50;

/** Whether the agents built or changed so much that somebody has to be able to read up on it. */
export const isCodingSession = (changed: string[]): boolean => changed.filter((name) => CODE.test(name)).length >= SESSION_FILES;

/** Something to read or to look at. Changing it cannot break the program. */
export const isDocument = (name: string): boolean => /\.(?:md|txt|png|jpe?g|gif|webp)$/i.test(name);

/** Saves the picture of a finished page in the project. It never replaces a picture that was there before: `own` is the one from this work. */
export async function savePicture(folder: string, picture: Buffer, own?: string): Promise<string> {
  let name = own;
  for (let i = 1; name === undefined && i <= MOST_NAMES; i++) {
    const free = `docs/screenshot${i === 1 ? '' : `-${i}`}.jpg`;
    if (!existsSync(path.join(folder, free))) name = free;
  }
  if (name === undefined) throw new Error('There are too many screenshots in docs.');
  await mkdir(path.join(folder, 'docs'), { recursive: true });
  await writeFile(path.join(folder, name), picture);
  return name;
}

async function scriptsOf(folder: string): Promise<string[]> {
  try {
    const { scripts } = JSON.parse(await readFile(path.join(folder, 'package.json'), 'utf8')) as { scripts?: Record<string, string> };
    return Object.keys(scripts ?? {});
  } catch {
    return [];
  }
}

/** What is still missing so that the user understands the work: a README that is true, with the picture, and an explanation. */
export async function missingFor(folder: string, explanation: string | undefined, picture: string | undefined): Promise<string[]> {
  const readme = await readFile(path.join(folder, 'README.md'), 'utf8').catch(() => '');
  const scripts = await scriptsOf(folder);
  const missing: string[] = [];
  if (readme.trim().length < LEAST_README) missing.push('README.md is missing or too short. Write what the app does, how to install and start it, which file does what, and where its data comes from');
  const unknown = [...new Set([...readme.matchAll(/\bnpm run ([\w:-]+)/g)].map(([, name = '']) => name))].filter((name) => !scripts.includes(name));
  if (unknown.length > 0) missing.push(`README.md names commands that package.json does not have: ${unknown.map((name) => `npm run ${name}`).join(', ')}. Correct them`);
  if (scripts.includes('start') && readme && !/\bnpm (?:run )?start\b/.test(readme)) missing.push('README.md does not say that the app starts with npm start');
  if (picture && !readme.includes(picture)) missing.push(`README.md does not show the app. The app saved a picture of it, so add this line below the title: ![Screenshot](${picture})`);
  if ((explanation ?? '').trim().length < LEAST_EXPLANATION) missing.push('the report has no real "explanation". Explain to the user in plain words what you built or changed, how it works, what you decided and why, what went wrong and how you solved it, what you tested, and what does not work yet. Only what really happened');
  return missing;
}

export const handOverFirst = (missing: string[]): string => `The work itself is fine, but the user must be able to understand it. Still missing: ${missing.join('; ')}. Do only this, change no code, and report again with everything.`;
