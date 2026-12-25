import { useEffect, useRef, useState } from 'react';
import { SPEECH_RATE, encodeWav } from '../shared/wav.js';
import { api } from './api.js';
import { closeMicrophone, explainMicrophoneError, openMicrophone } from './microphone.js';
import { toError } from '../shared/errors.js';

const MAX_RECORDING_MS = 5 * 60_000;

export type RecorderState = 'idle' | 'recording' | 'transcribing';

/** Converts a recording to 16 kHz mono sound, the only format that Whisper reads. */
async function toWav(recording: Blob): Promise<ArrayBuffer> {
  // Decoding in a context with this rate also converts the recording to it.
  const context = new OfflineAudioContext(1, 1, SPEECH_RATE);
  const audio = await context.decodeAudioData(await recording.arrayBuffer());
  return encodeWav(audio.getChannelData(0));
}

/**
 * Records the microphone until toggled again, then hands over the spoken text.
 * Pressing Enter also ends the recording, and asks for the text to be sent right away.
 */
export function useRecorder(onText: (text: string, send: boolean) => void, onError: (e: Error) => void) {
  const [state, setState] = useState<RecorderState>('idle');
  const [stream, setStream] = useState<MediaStream>();
  const recorder = useRef<MediaRecorder>(undefined);
  const starting = useRef(false);
  const sendAfter = useRef(false);
  // A recording outlives several renders, so it must not hold on to the callback it started with.
  const latestOnText = useRef(onText);
  useEffect(() => {
    latestOnText.current = onText;
  });
  useEffect(() => {
    if (state !== 'recording') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      sendAfter.current = true;
      if (recorder.current?.state === 'recording') recorder.current.stop();
    };
    // Seen before the message box or a focused button can react to the key.
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [state]);
  useEffect(() => () => recorder.current?.stop(), []);

  const start = async () => {
    const stream = await openMicrophone();
    const current = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    const limit = setTimeout(() => current.stop(), MAX_RECORDING_MS);
    current.ondataavailable = (e) => chunks.push(e.data);
    current.onstop = async () => {
      clearTimeout(limit);
      // Turns off the browser's recording light.
      closeMicrophone(stream);
      setStream(undefined);
      recorder.current = undefined;
      setState('transcribing');
      try {
        const { text } = await api.transcribe(await toWav(new Blob(chunks, { type: current.mimeType })));
        if (text) latestOnText.current(text, sendAfter.current);
        else onError(new Error('No speech was heard. Check that the right microphone is selected.'));
      } catch (e) {
        onError(e as Error);
      } finally {
        setState('idle');
      }
    };
    sendAfter.current = false;
    current.start();
    recorder.current = current;
    setStream(stream);
    setState('recording');
  };

  const toggle = () => {
    if (recorder.current) {
      recorder.current.stop();
      return;
    }
    if (state !== 'idle' || starting.current) return;
    starting.current = true;
    start()
      .catch((e: unknown) => onError(explainMicrophoneError(toError(e))))
      .finally(() => (starting.current = false));
  };
  return { state, stream, toggle };
}
