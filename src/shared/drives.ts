/** An SSD or a hard disk with turning plates. */
export type DriveKind = 'ssd' | 'hdd';

export const KIND_NAMES: Record<DriveKind, string> = { ssd: 'SSD', hdd: 'hard disk' };

const letterOf = (root: string): string => root.replace(/\\$/, '');

/** Such as "C: and G: are SSDs. D: is a hard disk." Empty if nothing is known. */
export function drivesInWords(kinds: Record<string, DriveKind>): string {
  const say = (kind: DriveKind, one: string, many: string): string => {
    const letters = Object.keys(kinds).filter((root) => kinds[root] === kind).toSorted().map(letterOf);
    const last = letters.at(-1);
    if (last === undefined) return '';
    return letters.length === 1 ? `${last} is ${one}.` : `${letters.slice(0, -1).join(', ')} and ${last} are ${many}.`;
  };
  return [say('ssd', 'an SSD', 'SSDs'), say('hdd', 'a hard disk', 'hard disks')].filter(Boolean).join(' ');
}

/** What the list says about the place of a model, such as "C: SSD". */
export const placeInWords = (root: string, kind: DriveKind | undefined): string => (kind ? `${letterOf(root)} ${KIND_NAMES[kind]}` : `Drive ${letterOf(root)}`);
