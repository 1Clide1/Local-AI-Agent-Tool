import type { Status } from '../shared/types.js';

const MB_PER_GB = 1024;
/** Windows and the app's own window always need some of the graphics card. */
const USUAL_GPU_GB = 1.2;
/** With this much free RAM next to a model, nothing has to be closed. */
const COMFORT_GB = 4;

interface Props {
  status: Status;
  /** Size of the largest model that the user can pick. */
  largestGb: number;
}

/** Before a model starts: how much memory other programs take, and that closing them makes the model faster. The app never closes anything itself. */
export function FreeMemoryHint({ status: { ram, gpu }, largestGb }: Props) {
  const freeRam = ram.totalGb - ram.usedGb;
  const usedGpu = (gpu?.usedMb ?? 0) / MB_PER_GB;
  const freeGpu = gpu ? (gpu.totalMb - gpu.usedMb) / MB_PER_GB : 0;
  const isTight = usedGpu > USUAL_GPU_GB || freeRam + freeGpu < largestGb + COMFORT_GB;
  return (
    <p className={`small ${isTight ? 'notice' : 'muted'}`}>
      <b>For top speed, close programs that you do not need,</b> such as games, video editors and browser tabs. Save your work first.{' '}
      Free now: {freeRam.toFixed(0)} GB of RAM{gpu && ` and ${freeGpu.toFixed(1)} GB on the graphics card`}.
      {isTight && ' Large models may run slower like this.'}
    </p>
  );
}
