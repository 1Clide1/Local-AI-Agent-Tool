import { chakra } from '@chakra-ui/react';
import { useState, type ComponentProps, type CSSProperties } from 'react';
import { randomCorners } from './corners.js';
import { COMPUTER, GALAXY, GLASS, NEO, Y2K } from './system.js';

/** Solid buttons lift off the page and go down when they are pressed. */
const LIFTED = {
  border: 'strong', boxShadow: 'drop', fontWeight: 600,
  '&:hover:not(:disabled)': { transform: 'translate(-1px, -1px)', boxShadow: '4px 4px 0 var(--drop)' },
  '&:active:not(:disabled)': { transform: 'translate(3px, 3px)', boxShadow: '0 0 0 var(--drop)' },
  '&:disabled': { boxShadow: 'none' },
};
/** Shiny and round, like made of gel. The colours of the shine are in styles.css, together with the light under the mouse. */
const GEL = { border: '1px solid var(--ink)', padding: '7px 14px', fontWeight: 700, boxShadow: 'inset 0 1px 0 rgb(255 255 255 / 75%), inset 0 -3px 7px rgb(20 10 80 / 22%), 0 3px 9px rgb(30 10 90 / 28%)' };
const PRESSED = { '&:active:not(:disabled)': { transform: 'scale(0.96)' } };

/** Buttons and menus on computers are square, with corners of their own. They keep them for as long as they are shown. */
const SQUARE = { borderRadius: 'var(--corners)' };
const useCorners = (style: CSSProperties | undefined): CSSProperties => {
  const [corners] = useState(() => randomCorners());
  return { '--corners': corners, ...style } as CSSProperties;
};

const StyledButton = chakra('button', {
  base: {
    font: 'inherit', color: 'inherit', background: 'none', border: '0', borderRadius: 'control', padding: '6px 10px', cursor: 'pointer',
    '&:hover:not(:disabled)': { background: 'line' }, '&:disabled': { opacity: 0.45, cursor: 'default' },
    [GLASS]: PRESSED, [GALAXY]: PRESSED, [COMPUTER]: SQUARE,
  },
  variants: {
    variant: {
      ghost: {},
      primary: { background: 'accent', color: 'on-accent', '&:hover:not(:disabled)': { background: 'accent', filter: 'brightness(1.08)' }, [NEO]: LIFTED, [Y2K]: GEL, [GALAXY]: { fontWeight: 600 } },
      outline: { border: 'soft', [NEO]: { ...LIFTED, background: 'raised' }, [Y2K]: GEL, [GLASS]: { background: 'pane', borderColor: 'edge' }, [GALAXY]: { background: 'pane', borderColor: 'transparent' } },
      link: { padding: '0', color: 'accent', textDecoration: 'underline', '&:hover:not(:disabled)': { background: 'none' } },
    },
  },
  defaultVariants: { variant: 'ghost' },
});
type Variant = 'ghost' | 'primary' | 'outline' | 'link';

/** Every button of the app. The variant is a class too, so that styles.css can place it. */
export function Button({ variant = 'ghost', className, style, ...props }: ComponentProps<'button'> & { variant?: Variant }) {
  const names = [variant === 'ghost' ? undefined : variant, className].filter(Boolean).join(' ');
  return <StyledButton variant={variant} {...props} style={useCorners(style)} className={names || undefined} />;
}

const FIELD = {
  font: 'inherit', color: 'inherit', background: 'raised', border: 'soft', borderRadius: 'control', padding: '7px 10px',
  [NEO]: { border: 'strong', '&:focus-visible': { outline: 'none', boxShadow: 'drop' } },
  [Y2K]: { border: '1px solid var(--ink)', boxShadow: 'inset 0 2px 5px rgb(20 10 80 / 28%)', '&:focus-visible': { outline: 'none', boxShadow: '0 0 0 3px var(--glow), 0 0 14px var(--soft)' } },
  [GLASS]: { background: 'pane', borderColor: 'edge' },
  [GALAXY]: { background: 'pane', borderColor: 'transparent', padding: '9px 14px' },
};
const StyledInput = chakra('input', { base: FIELD });
const StyledTextArea = chakra('textarea', { base: FIELD });
const StyledSelect = chakra('select', { base: { ...FIELD, [COMPUTER]: SQUARE, cursor: 'pointer', '& option': { background: 'raised', color: 'text' } } });

/** Tick boxes and round choices are drawn by the app, so that they look the same in every browser. */
const StyledCheck = chakra('input', {
  base: {
    appearance: 'none', flex: 'none', display: 'inline-grid', placeContent: 'center', width: '20px', height: '20px', margin: '2px', background: 'raised', border: 'soft', borderColor: 'muted', borderRadius: '5px', cursor: 'pointer', verticalAlign: 'middle',
    '&::before': { content: '""', width: '11px', height: '11px', background: 'on-accent', clipPath: 'polygon(14% 44%, 0 65%, 50% 100%, 100% 16%, 80% 0, 43% 62%)', transform: 'scale(0)', transition: 'transform 0.12s' },
    '&[type=radio]': { borderRadius: '50%' },
    '&[type=radio]::before': { clipPath: 'circle(38%)' },
    '&:checked': { background: 'accent', borderColor: 'accent' },
    '&:checked::before': { transform: 'scale(1)' },
    '&:disabled': { opacity: 0.45, cursor: 'default' },
    [NEO]: { border: 'strong', borderRadius: '3px' },
    [Y2K]: { borderRadius: '50%', borderColor: 'ink', boxShadow: 'inset 0 2px 3px rgb(255 255 255 / 55%), inset 0 -2px 4px rgb(20 10 80 / 25%)' },
    [GALAXY]: { borderRadius: '50%' },
  },
});
/** For everything that is on or off. The handle slides to the right, and the track takes the accent color of the look, in light and dark. */
const StyledSwitch = chakra('input', {
  base: {
    appearance: 'none', flex: 'none', position: 'relative', display: 'inline-block', width: '44px', height: '24px', margin: '2px', background: 'line', border: 'soft', borderColor: 'muted', borderRadius: '999px', cursor: 'pointer', verticalAlign: 'middle', transition: 'background 0.15s, border-color 0.15s',
    '&::before': { content: '""', position: 'absolute', top: '50%', left: '3px', width: '16px', height: '16px', background: 'text', borderRadius: '50%', transform: 'translateY(-50%)', transition: 'transform 0.15s, background 0.15s' },
    '&:checked': { background: 'accent', borderColor: 'accent' },
    '&:checked::before': { background: 'on-accent', transform: 'translate(20px, -50%)' },
    '&:disabled': { opacity: 0.45, cursor: 'default' },
    [NEO]: { border: 'strong', borderRadius: '6px', '&::before': { borderRadius: '3px', left: '2px' }, '&:checked': { borderColor: 'ink' } },
    [Y2K]: { borderColor: 'ink', boxShadow: 'inset 0 2px 4px rgb(20 10 80 / 30%)', '&::before': { boxShadow: 'inset 0 1px 0 rgb(255 255 255 / 70%), 0 1px 3px rgb(20 10 80 / 40%)' } },
    '@media (forced-colors: active)': { '&::before': { background: 'ButtonText' }, '&:checked': { background: 'Highlight' } },
  },
});
const StyledDialog = chakra('dialog', { base: { color: 'text' } });

/** A line with a handle. The handle has the shape of the look. */
const HANDLE = { appearance: 'none', width: '20px', height: '20px', marginTop: '-7px', background: 'accent', border: '0', borderRadius: '50%', boxShadow: '0 1px 4px rgb(0 0 0 / 35%)', transition: 'transform 0.12s' };
const TRACK = { height: '6px', background: 'line', borderRadius: '999px' };
const NEO_HANDLE = { border: 'strong', borderRadius: '4px', boxShadow: '2px 2px 0 var(--drop)', marginTop: '-9px' };
const NEO_TRACK = { border: '1px solid var(--ink)', borderRadius: '2px' };
const StyledSlider = chakra('input', {
  base: {
    appearance: 'none', width: '100%', height: '28px', margin: '0', background: 'none', cursor: 'pointer',
    '&::-webkit-slider-runnable-track': TRACK, '&::-moz-range-track': TRACK, '&::-webkit-slider-thumb': HANDLE, '&::-moz-range-thumb': HANDLE,
    '&:active::-webkit-slider-thumb': { transform: 'scale(1.15)' },
    '&:disabled': { opacity: 0.45, cursor: 'default' },
    [NEO]: { '&::-webkit-slider-runnable-track': NEO_TRACK, '&::-moz-range-track': NEO_TRACK, '&::-webkit-slider-thumb': NEO_HANDLE, '&::-moz-range-thumb': NEO_HANDLE },
  },
});
const BAR = { background: 'accent', borderRadius: '999px', transition: 'width 0.4s' };
const StyledProgress = chakra('progress', {
  base: {
    appearance: 'none', height: '6px', border: '0', borderRadius: '999px', background: 'line', overflow: 'hidden', '&::-webkit-progress-bar': { background: 'line' }, '&::-webkit-progress-value': BAR, '&::-moz-progress-bar': BAR,
    '&.near::-webkit-progress-value': { background: 'warm' }, '&.near::-moz-progress-bar': { background: 'warm' },
    [NEO]: { borderRadius: '2px', '&::-webkit-progress-value': { borderRadius: '0' } },
  },
});
const StyledDetails = chakra('details', { base: { border: 'soft', borderRadius: 'control', margin: '8px 0', [GLASS]: { background: 'pane', borderColor: 'edge', borderRadius: '18px' } } });
const StyledSummary = chakra('summary', { base: { padding: '8px 12px', cursor: 'pointer', fontSize: '13px', color: 'muted', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', '& b': { color: 'text', fontWeight: 600 }, '&:hover': { color: 'text' } } });
const StyledTable = chakra('table', { base: { width: '100%', borderCollapse: 'collapse', '& th': { textAlign: 'left', fontWeight: 600, color: 'muted' }, '& th, & td': { padding: '6px 8px 6px 0' }, '& tbody tr': { borderTop: 'soft' } } });
const StyledFieldset = chakra('fieldset', { base: { display: 'grid', gap: '10px', margin: '0', padding: '6px 14px 12px', border: 'soft', borderRadius: 'card', [NEO]: { border: 'strong', boxShadow: 'drop' }, [GLASS]: { background: 'pane', borderColor: 'edge' }, [GALAXY]: { background: 'raised', borderColor: 'transparent' } } });

export const Input = (props: ComponentProps<'input'>) => <StyledInput {...props} />;
export const TextArea = (props: ComponentProps<'textarea'>) => <StyledTextArea {...props} />;
export const Select = ({ style, ...props }: ComponentProps<'select'>) => <StyledSelect {...props} style={useCorners(style)} />;
export const Check = (props: ComponentProps<'input'>) => <StyledCheck {...props} />;
export const Switch = (props: Omit<ComponentProps<'input'>, 'type'>) => <StyledSwitch type="checkbox" role="switch" {...props} />;
export const Slider = (props: ComponentProps<'input'>) => <StyledSlider type="range" {...props} />;
export const Progress = (props: ComponentProps<'progress'>) => <StyledProgress {...props} />;
/** A part that folds out, with its line in Summary. */
export const Details = (props: ComponentProps<'details'>) => <StyledDetails {...props} />;
export const Summary = (props: ComponentProps<'summary'>) => <StyledSummary {...props} />;
export const Table = (props: ComponentProps<'table'>) => <StyledTable {...props} />;
export const Fieldset = (props: ComponentProps<'fieldset'>) => <StyledFieldset {...props} />;
/** A window above the page. */
export const Dialog = (props: ComponentProps<'dialog'>) => <StyledDialog {...props} />;
