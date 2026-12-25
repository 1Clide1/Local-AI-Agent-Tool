// Draws public/icon.svg. Run with `node scripts/make-icon.mjs` after changing the design.
import { writeFileSync } from 'node:fs';

const FONT = {
  A: ['010', '101', '111', '101', '101'],
  C: ['011', '100', '100', '100', '011'],
  E: ['111', '100', '110', '100', '111'],
  G: ['011', '100', '101', '101', '011'],
  I: ['111', '010', '010', '010', '111'],
  L: ['100', '100', '100', '100', '111'],
  N: ['101', '111', '111', '111', '101'],
  O: ['010', '101', '101', '101', '010'],
  T: ['111', '010', '010', '010', '010'],
};
const SIZE = 25;
const LINES = [
  { text: 'LOCAL', top: 3, color: '#f3eefc' },
  { text: 'AI', top: 10, color: '#ffc857' },
  { text: 'AGENT', top: 17, color: '#f3eefc' },
];

const pixels = [];
const dot = (x, y, color, width = 1) => pixels.push(`<rect x="${x}" y="${y}" width="${width}" height="1" fill="${color}"/>`);

for (const { text, top, color } of LINES) {
  const left = Math.floor((SIZE - (text.length * 4 - 1)) / 2);
  [...text].forEach((letter, i) => {
    FONT[letter].forEach((row, y) => {
      [...row].forEach((bit, x) => bit === '1' && dot(left + i * 4 + x, top + y, color));
    });
  });
}
// Blocky lines beside "AI", like a pair of circuit traces.
for (const y of [11, 13]) {
  dot(3, y, '#a884f3', 4);
  dot(18, y, '#a884f3', 4);
}

const body = `<path d="M2 0H${SIZE - 2}V1H${SIZE - 1}V2H${SIZE}V${SIZE - 2}H${SIZE - 1}V${SIZE - 1}H${SIZE - 2}V${SIZE}H2V${SIZE - 1}H1V${SIZE - 2}H0V2H1V1H2Z" fill="#2b1b4a"/>`;
writeFileSync(
  new URL('../public/icon.svg', import.meta.url),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" shape-rendering="crispEdges"><title>Local AI Agent</title>${body}${pixels.join('')}</svg>\n`,
);
