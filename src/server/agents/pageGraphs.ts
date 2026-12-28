import type { Page } from 'playwright-core';

interface Drawings {
  canvases: number;
  /** Those with something drawn on them. */
  drawn: number;
  svgs: number;
}

/** Runs in the page. Whether something is on a canvas can only be told from its pixels. */
export const IS_DRAWN = `(canvas) => { try { if (!canvas.width || !canvas.height) return false; const plane = canvas.getContext('2d'); return plane === null || plane.getImageData(0, 0, canvas.width, canvas.height).data.some((value) => value !== 0); } catch { return true; } }`;
const COUNT = `(() => {
  const canvases = [...document.querySelectorAll('canvas')];
  const svgs = [...document.querySelectorAll('svg')].filter((svg) => svg.clientWidth > 60 && svg.querySelector('path, polyline, line, rect')).length;
  return { canvases: canvases.length, drawn: canvases.filter(${IS_DRAWN}).length, svgs };
})()`;

/** In words, for an agent that reads a page as a list. */
export function graphsText({ canvases, drawn, svgs }: Drawings): string {
  if (canvases === 0 && svgs === 0) return '';
  const parts = [
    ...(canvases > 0 ? [drawn === canvases ? `${canvases} canvas ${canvases === 1 ? 'graph' : 'graphs'}, ${canvases === 1 ? 'and it shows something' : 'and all of them show something'}` : `${canvases} canvas elements, but ${drawn === 0 ? 'nothing is drawn on them' : `only ${drawn} of them show something`}`] : []),
    ...(svgs > 0 ? [`${svgs} svg ${svgs === 1 ? 'graph' : 'graphs'}`] : []),
  ];
  const isFine = drawn === canvases;
  return `\nThe app looked at the graphs of this page: ${parts.join(', and ')}. ${isFine ? 'They are there and a visitor sees them. ' : ''}The list above never contains graphs, so do not look for them in it.`;
}

/**
 * The list of a page only has texts and things to click. An agent that looked for its graphs there did not find them, although they were fine,
 * and went in circles until it was stopped.
 */
export const graphsOn = (page: Page): Promise<string> => page.evaluate<Drawings>(COUNT).then(graphsText, () => ''); // it left meanwhile
