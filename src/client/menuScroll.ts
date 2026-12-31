/** How far a list has to scroll so that one of its lines is in the middle. A line taller than the list shows its start. */
export function scrollToMiddle(list: { top: number; height: number; scrolled: number }, line: { top: number; height: number }): number {
  const start = list.scrolled + line.top - list.top;
  return Math.max(0, start - Math.max(0, (list.height - line.height) / 2));
}
