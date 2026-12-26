import path from 'node:path';
import { isInside } from '../agent/guardrails.js';
import { textOf } from '../../shared/textOf.js';

/** Commands that change something at the place that they name, or go there to work. */
const WORKS_AT = /(?:^|[;&|(]\s*|\bthen\s+)(?:cd|pushd|mkdir|cp|mv|touch|tee|install|git\s+(?:clone|init)|New-Item|Copy-Item|Move-Item|Set-Location)\b([^;&|\n]*)|>{1,2}\s*("[^"]+"|'[^']+'|[^\s;&|]+)|--prefix[= ]("[^"]+"|'[^']+'|\S+)/gi;
const PLACE = /"([^"]+)"|'([^']+)'|(\S+)/g;
const NOWHERE = /^(?:\/dev\/|nul$|&\d|\$|-)/i;
/** Git Bash writes drives as /c/ instead of C:/. */
const plain = (place: string): string => place.replace(/^\/([a-z])(?=\/|$)/i, '$1:');

/**
 * The place outside of the chosen folder where an agent is about to work. Small models mistype long paths and then build everything
 * in the wrong place, so they are corrected before the user has to notice it.
 */
export function strayPlace(tool: string, input: Record<string, unknown>, folder: string): string | undefined {
  const isStray = (place: string): boolean => {
    const real = plain(place);
    const isAbsolute = /^[a-z]:([\\/]|$)/i.test(real) || path.isAbsolute(real);
    return (isAbsolute || real.startsWith('..')) && !real.startsWith('/tmp') && !isInside(folder, path.resolve(folder, real));
  };
  if (tool === 'Write' || tool === 'Edit') return isStray(textOf(input.file_path)) ? textOf(input.file_path) : undefined;
  if (tool !== 'Bash') return undefined;
  for (const [, places, target, prefix] of textOf(input.command).matchAll(WORKS_AT)) {
    for (const [, double, single, bare] of (places ?? target ?? prefix ?? '').matchAll(PLACE)) {
      const place = double ?? single ?? bare ?? '';
      if (!NOWHERE.test(place) && isStray(place)) return place;
    }
  }
  return undefined;
}

export const strayHint = (place: string, folder: string): string =>
  `Nothing was done, because ${place} is outside of the chosen folder. Work inside ${folder}, where commands already start: use relative paths such as src/index.ts, and check every path for typing mistakes. If the user really named another folder, go there with the tool go_to_folder first.`;
