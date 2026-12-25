/** Compares versions such as "1.2.0". Negative if `a` is older. Anything unreadable counts as the oldest. */
export function compareVersions(a: string, b: string): number {
  const read = (version: string) => (/^(\d+)\.(\d+)\.(\d+)/.exec(version) ?? []).slice(1).map(Number);
  const [first, second] = [read(a), read(b)];
  for (let i = 0; i < 3; i++) {
    const difference = (first[i] ?? 0) - (second[i] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/**
 * The parts of the changelog that are new to the user: everything after the version they used last. If that is unknown, only the
 * present version counts.
 */
export function newsSince(changelog: string, seen: string, present: string): string {
  const parts = changelog.replace(/\r\n/g, '\n').split(/^(?=## \d)/m).slice(1);
  const versionOf = (part: string) => /^## (\S+)/.exec(part)?.[1] ?? '';
  return parts
    .filter((part) => (seen ? compareVersions(versionOf(part), seen) > 0 && compareVersions(versionOf(part), present) <= 0 : versionOf(part) === present))
    .join('')
    .trim();
}
