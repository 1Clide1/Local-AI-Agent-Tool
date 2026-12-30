export type CursorLook = 'neo' | 'y2k' | 'terminal';

export interface CursorPaint {
  accent: string;
  ink: string;
  shine: string;
  text: string;
}

export interface CursorSet {
  cursor: string;
  hand: string;
  text: string;
}

const svg = (body: string, hotX: number, hotY: number, fallback: string): string =>
  `url("data:image/svg+xml,${encodeURIComponent(body)}") ${hotX} ${hotY}, ${fallback}`;

/** The look of the cursor follows the design. Terminal wins over the others. */
export function cursorLook(classList: { contains: (name: string) => boolean }): CursorLook {
  return classList.contains('terminal') ? 'terminal' : classList.contains('y2k') ? 'y2k' : 'neo';
}

function neoCursors({ accent, ink, shine }: CursorPaint): CursorSet {
  return {
    cursor: svg(`<svg xmlns="http://www.w3.org/2000/svg" width="28" height="30" viewBox="0 0 28 30"><path d="M7 7 25 16.2c1.2.7 1 2.4-.3 2.8l-6.6 1.8-3.5 6.1c-.7 1.2-2.4.9-2.8-.4L5.2 8.2C4.8 7 5.6 6.2 7 7Z" fill="${ink}"/><path d="M4 3.4 22.2 13.2c1.2.7 1 2.4-.3 2.8l-6.8 1.8-3.6 6.2c-.7 1.2-2.4.9-2.8-.4L2.4 4.8C2 3.6 2.8 2.8 4 3.4Z" fill="${accent}" stroke="${ink}" stroke-width="2.2" stroke-linejoin="miter"/></svg>`, 3, 3, 'auto'),
    hand: svg(`<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 30 30"><rect x="6" y="6" width="20" height="20" fill="${ink}"/><rect x="3" y="3" width="20" height="20" fill="${accent}" stroke="${ink}" stroke-width="2.2"/><rect x="10" y="10" width="6" height="6" fill="${shine}" stroke="${ink}" stroke-width="1.4"/></svg>`, 13, 13, 'pointer'),
    text: svg(`<svg xmlns="http://www.w3.org/2000/svg" width="18" height="26" viewBox="0 0 18 26"><path d="M5 3h3v20H5M10 3h3v20h-3" fill="none" stroke="${ink}" stroke-width="4.2"/><path d="M5 3h3v20H5M10 3h3v20h-3" fill="none" stroke="${accent}" stroke-width="2"/></svg>`, 9, 13, 'text'),
  };
}

function y2kCursors({ accent, shine, text }: CursorPaint): CursorSet {
  return {
    cursor: svg(`<svg xmlns="http://www.w3.org/2000/svg" width="28" height="30" viewBox="0 0 28 30"><defs><linearGradient id="g" x1="0" y1="0" x2=".8" y2="1"><stop stop-color="${shine}"/><stop offset="1" stop-color="${accent}"/></linearGradient></defs><path d="M4 3.2 22.4 13.4c1.3.7 1.1 2.6-.3 3l-7.2 1.9-3.8 6.5c-.7 1.3-2.6 1-3-.4L2.6 5C2.2 3.7 2.9 2.6 4 3.2Z" fill="url(#g)" stroke="${shine}" stroke-width="1.6" stroke-linejoin="round"/><path d="M20 4.2 21.1 6.6 23.6 7.2 21.1 7.8 20 10.2 18.9 7.8 16.4 7.2 18.9 6.6Z" fill="${shine}"/></svg>`, 3, 3, 'auto'),
    hand: svg(`<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 30 30"><circle cx="15" cy="15" r="11" fill="${accent}" fill-opacity=".28" stroke="${shine}" stroke-width="1.8"/><circle cx="15" cy="15" r="4.2" fill="${shine}" stroke="${accent}" stroke-width="1.2"/><path d="M23 6.2 23.8 8.1 25.8 8.6 23.8 9.1 23 11 22.2 9.1 20.2 8.6 22.2 8.1Z" fill="${shine}"/></svg>`, 15, 15, 'pointer'),
    text: svg(`<svg xmlns="http://www.w3.org/2000/svg" width="18" height="26" viewBox="0 0 18 26"><path d="M5 3h2.5Q9 3 9 5v16q0 2-1.5 2H5M13 3h-2.5Q9 3 9 5v16q0 2 1.5 2H13" fill="none" stroke="${text}" stroke-width="4" stroke-linecap="round"/><path d="M5 3h2.5Q9 3 9 5v16q0 2-1.5 2H5M13 3h-2.5Q9 3 9 5v16q0 2 1.5 2H13" fill="none" stroke="${shine}" stroke-width="1.8" stroke-linecap="round"/></svg>`, 9, 13, 'text'),
  };
}

function terminalCursors({ accent, ink, shine }: CursorPaint): CursorSet {
  return {
    cursor: svg(`<svg xmlns="http://www.w3.org/2000/svg" width="22" height="26" viewBox="0 0 22 26"><path d="M3 3h3v3h3v3h3v3h3v3h3v3h-6v3h-3v3H6v-3H3Z" fill="${accent}" stroke="${ink}" stroke-width="1.5"/></svg>`, 3, 3, 'auto'),
    hand: svg(`<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><rect x="4" y="4" width="20" height="20" fill="${accent}" fill-opacity=".18" stroke="${ink}" stroke-width="1.5"/><path d="M4 10V4h6M18 4h6v6M24 18v6h-6M10 24H4v-6" fill="none" stroke="${accent}" stroke-width="2.5"/><rect x="12" y="12" width="4" height="4" fill="${shine}" stroke="${ink}" stroke-width=".8"/></svg>`, 14, 14, 'pointer'),
    text: svg(`<svg xmlns="http://www.w3.org/2000/svg" width="18" height="26" viewBox="0 0 18 26"><path d="M5 3h2.5Q9 3 9 5v16q0 2-1.5 2H5M13 3h-2.5Q9 3 9 5v16q0 2 1.5 2H13" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/><path d="M5 3h2.5Q9 3 9 5v16q0 2-1.5 2H5M13 3h-2.5Q9 3 9 5v16q0 2 1.5 2H13" fill="none" stroke="${accent}" stroke-width="1.8" stroke-linecap="round"/></svg>`, 9, 13, 'text'),
  };
}

/** Cursors of one look, painted with the colours of the current scheme. */
export function cursorsOf(look: CursorLook, paint: CursorPaint): CursorSet {
  return look === 'terminal' ? terminalCursors(paint) : look === 'y2k' ? y2kCursors(paint) : neoCursors(paint);
}

/** Puts the cursors of the present look and colour scheme on the page. */
export function applyCursors(): void {
  const html = document.documentElement;
  const style = getComputedStyle(html);
  const paint = {
    accent: style.getPropertyValue('--accent').trim() || '#a884f3',
    ink: style.getPropertyValue('--text').trim() || '#140d20',
    shine: style.getPropertyValue('--shine').trim() || '#f3ebff',
    text: style.getPropertyValue('--text').trim() || '#ece7f5',
  };
  const cursors = cursorsOf(cursorLook(html.classList), paint);
  html.style.setProperty('--cursor', cursors.cursor);
  html.style.setProperty('--cursor-hand', cursors.hand);
  html.style.setProperty('--cursor-text', cursors.text);
}
