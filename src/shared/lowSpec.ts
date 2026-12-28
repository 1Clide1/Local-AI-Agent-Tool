import type { Computer, Settings } from './types.js';

const WEAK_RAM_GB = 12;
const WEAK_GPU_GB = 4;

/** Whether a computer is too weak for large models: little RAM and no graphics card of its own, like many laptops. */
export const isWeak = ({ gpuGb, ramGb, isShared }: Pick<Computer, 'gpuGb' | 'ramGb' | 'isShared'>): boolean =>
  (gpuGb < WEAK_GPU_GB || isShared === true) && ramGb < WEAK_RAM_GB;

/** A model may take this much of the RAM of a weak computer. What is known about RAM elsewhere was measured on a strong one. */
const MOST_WEAK_RAM = 0.4;
/** Whether a model leaves a weak computer enough RAM. Strong ones have rules of their own. */
export const isSmallEnough = ({ sizeGb }: { sizeGb: number }, settings: Pick<Settings, 'lowSpec' | 'computer'>): boolean =>
  !isLowSpec(settings) || sizeGb <= (settings.computer?.ramGb ?? Infinity) * MOST_WEAK_RAM;

/** Whether the app saves work everywhere it can. It decides this by the computer, unless the user chose. */
export const isLowSpec = ({ lowSpec, computer }: Pick<Settings, 'lowSpec' | 'computer'>): boolean =>
  lowSpec === 'auto' ? computer !== undefined && isWeak(computer) : lowSpec === 'on';
