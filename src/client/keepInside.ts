export interface Point {
  x: number;
  y: number;
}

const MARGIN = 6;
const between = (value: number, least: number, most: number): number => Math.min(Math.max(value, least), Math.max(least, most));

/** How far something may be moved from its place without leaving the screen. */
export const keepInside = (by: Point, home: { left: number; top: number; width: number; height: number }, screen: { width: number; height: number }): Point => ({
  x: between(by.x, MARGIN - home.left, screen.width - MARGIN - home.width - home.left),
  y: between(by.y, MARGIN - home.top, screen.height - MARGIN - home.height - home.top),
});
