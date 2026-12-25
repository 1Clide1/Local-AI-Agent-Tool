/** Returns a value that has to be there. If it is missing after all, the error says what, instead of failing somewhere later. */
export function must<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new Error(`Missing: ${what}`);
  return value;
}
