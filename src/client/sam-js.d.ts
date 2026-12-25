/** The package names a file with types that it does not contain in a usable form. */
declare module 'sam-js' {
  export default class Sam {
    constructor(options?: { speed?: number; pitch?: number; mouth?: number; throat?: number });
    /** Samples between -1 and 1 at 22,050 Hz, or false if it cannot say the text. */
    buf32(text: string): Float32Array | false;
  }
}
