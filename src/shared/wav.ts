/** Whisper only accepts this sample rate. */
export const SPEECH_RATE = 16_000;

const HEADER_BYTES = 44;

/** Length of a file made by `encodeWav`. */
export const wavSeconds = (bytes: number, rate = SPEECH_RATE) => Math.max(0, bytes - HEADER_BYTES) / 2 / rate;

/** Packs mono samples between -1 and 1 into a 16-bit WAV file. */
export function encodeWav(samples: Float32Array, rate = SPEECH_RATE): ArrayBuffer {
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(HEADER_BYTES + dataBytes);
  const view = new DataView(buffer);
  const text = (offset: number, value: string) => Array.from(value).forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, HEADER_BYTES - 8 + dataBytes, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // uncompressed
  view.setUint16(22, 1, true); // one channel
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, dataBytes, true);
  samples.forEach((s, i) => view.setInt16(HEADER_BYTES + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true));
  return buffer;
}
