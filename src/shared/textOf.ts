/** Text from a value that the model or a web address gave, which should be text but may be anything. */
export function textOf(value: unknown): string {
  if (typeof value === 'string') return value;
  return value === undefined || value === null ? '' : JSON.stringify(value);
}
