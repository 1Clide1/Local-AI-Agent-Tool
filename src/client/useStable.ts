import { useEffect, useState } from 'react';

type Call = (...given: unknown[]) => unknown;

function keep(calls: Record<string, Call>) {
  let latest = calls;
  return {
    stable: Object.fromEntries(Object.keys(calls).map((name) => [name, (...given: unknown[]) => latest[name]?.(...given)])),
    update: (next: Record<string, Call>) => { latest = next; },
  };
}

/** Functions that stay the same, but always do what the latest ones do. A part of the page that gets them is not drawn again for nothing. */
export function useStable<T extends object>(calls: T): T {
  const [kept] = useState(() => keep(calls as Record<string, Call>));
  useEffect(() => kept.update(calls as Record<string, Call>));
  return kept.stable as T;
}
