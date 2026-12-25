/** Anything can be thrown in JavaScript, so these turn it into something that can be shown. */
export const toError = (thrown: unknown): Error => (thrown instanceof Error ? thrown : new Error(String(thrown)));
export const errorText = (thrown: unknown): string => toError(thrown).message;
