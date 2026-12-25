/** Choices on the "allow, then ask again" slider, in minutes. 0 is off. */
export const ALLOW_STEPS = [0, 1, 2, 5, 10, 15, 30, 60, 120, 240, 480, 720, 1440];

export function formatMinutes(minutes: number): string {
  const [amount, unit] = minutes >= 60 ? [minutes / 60, 'hour'] : [minutes, 'minute'];
  return `${amount} ${unit}${amount === 1 ? '' : 's'}`;
}
