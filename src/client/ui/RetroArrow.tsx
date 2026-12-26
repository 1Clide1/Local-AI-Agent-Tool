import type { ComponentProps } from 'react';
import { chakra } from '@chakra-ui/react';

const SHINE = 'linear-gradient(180deg, #ffffff 0%, #dfe5f7 22%, #a9b3d6 49%, #8791bb 51%, #c3cbe6 78%, #f2f5ff 100%)';

/** A chrome button as on players and games around the year 2000: a raised edge that sinks in, and an arrow of pixels that lights up. */
const Chrome = chakra('button', {
  base: {
    display: 'grid', placeItems: 'center', width: '60px', height: '60px', padding: '0', cursor: 'pointer', color: '#1b1f4a', background: SHINE,
    border: '3px solid', borderColor: '#ffffff #5b6494 #4a5280 #eef1ff', borderRadius: '4px 10px 4px 10px', outline: '2px solid #14173a', outlineOffset: '0',
    boxShadow: '0 5px 0 #2b3060, 0 8px 14px rgb(0 0 0 / 40%)', transition: 'transform 0.07s, box-shadow 0.07s, filter 0.12s',
    '& svg': { width: '32px', height: '32px', fill: 'currentColor', shapeRendering: 'crispEdges', filter: 'drop-shadow(1px 1px 0 rgb(255 255 255 / 85%))' },
    '&:hover': { filter: 'brightness(1.08)', color: '#c2128f' },
    '&:focus-visible': { outline: '3px solid #ff5fd0' },
    '&[data-pressed="true"], &:active': {
      transform: 'translateY(5px)', borderColor: '#4a5280 #eef1ff #ffffff #5b6494', boxShadow: '0 0 0 #2b3060, 0 0 20px #63e6ff', color: '#0b8fd0', filter: 'brightness(1.12)',
      '& svg': { filter: 'drop-shadow(0 0 5px #63e6ff)' },
    },
  },
});

/** The arrow is drawn on a grid of 11 by 11 pixels, from its tip to its widest column and then the shaft. */
const LEFT = [[1, 5, 1], [2, 4, 3], [3, 3, 5], [4, 2, 7], [5, 1, 9], [6, 4, 3], [7, 4, 3], [8, 4, 3], [9, 4, 3]] as const;

export const RetroArrow = ({ side, isPressed, ...props }: Omit<ComponentProps<'button'>, 'children'> & { side: 'left' | 'right'; isPressed: boolean }) => (
  <Chrome type="button" data-pressed={isPressed} className="retro-arrow" {...props}>
    <svg viewBox="0 0 11 11" aria-hidden="true">
      {LEFT.map(([x, y, height]) => <rect key={x} x={side === 'left' ? x : 10 - x} y={y} width="1" height={height} />)}
    </svg>
  </Chrome>
);
