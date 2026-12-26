/** A new moon that is known exactly, and the time from one to the next. */
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);
const MONTH_MS = 29.530588853 * 24 * 60 * 60_000;

/** The phase of the moon: 0 is new, 0.25 the first quarter, 0.5 full. Right to about a day. */
export const moonPhase = (date: Date): number => (((date.getTime() - NEW_MOON) / MONTH_MS) % 1 + 1) % 1;
