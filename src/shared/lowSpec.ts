import type { Computer, Settings } from './types.js';

const WEAK_RAM_GB = 12;
const WEAK_GPU_GB = 4;

/** Whether a computer is too weak for large models: little RAM and no graphics card of its own, like many laptops. */
export const isWeak = ({ gpuGb, ramGb, isShared }: Pick<Computer, 'gpuGb' | 'ramGb' | 'isShared'>): boolean =>
  (gpuGb < WEAK_GPU_GB || isShared === true) && ramGb < WEAK_RAM_GB;

/** Whether the app saves work everywhere it can. It decides this by the computer, unless the user chose. */
export const isLowSpec = ({ lowSpec, computer }: Pick<Settings, 'lowSpec' | 'computer'>): boolean =>
  lowSpec === 'auto' ? computer !== undefined && isWeak(computer) : lowSpec === 'on';
