import { useEffect, useRef, useState } from 'react';
import { toError } from '../shared/errors.js';
import { PauseWatch } from '../shared/speech.js';
import { SPEECH_RATE, encodeWav } from '../shared/wav.js';
import { api } from './api.js';
import { closeMicrophone, explainMicrophoneError, openMicrophone } from './microphone.js';
import { stopSpeaking, unlockVoice } from './voicePlayer.js';

const MAX_RECORDING_MS = 5 * 60_000;
const LOOK_MS = 100;

export type RecorderState = 'idle' | 'asking' | 'recording' | 'transcribing';

/** Converts a recording to 16 kHz mono sound, the only format that Whisper reads. */
async function toWav(recording: Blob): Promise<ArrayBuffer> {
  // Decoding in a context with this rate also converts the recording to it.
  const context = new OfflineAudioContext(1, 1, SPEECH_RATE);
  const audio = await context.decodeAudioData(await recording.arrayBuffer());
  return encodeWav(audio.getChannelData(0));
}

/** Calls `onEnd` once the speaker has made a long pause, or never said anything. Returns how to stop listening for that. */
function watchPause(stream: MediaStream, onEnd: () => void): () => void {
  const context = new AudioContext();
  const analyser = context.createAnalyser();
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  const watch = new PauseWatch();
  let before = performance.now();
  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    const loudness = Math.sqrt(samples.reduce((sum, s) => sum + s * s, 0) / samples.length);
    const now = performance.now();
    if (watch.hear(loudness, now - before) !== 'listening') onEnd();
    before = now;
  }, LOOK_MS);
  return () => {
    clearInterval(timer);
    void context.close();
  };
}

/**
 * Records the microphone and hands over what was said, ready to be sent. The recording ends with a second click, with Enter, or by
 * itself after a pause of five seconds.
 */
export function useRecorder(onText: (text: string) => void, onError: (e: Error) => void) {
  const [state, setState] = useState<RecorderState>('idle');
  const [stream, setStream] = useState<MediaStream>();
  const recorder = useRef<MediaRecorder>(undefined);
  const starting = useRef(false);
  // A recording outlives several renders, so it must not hold on to the callback it started with.
  const latestOnText = useRef(onText);
  useEffect(() => {
    latestOnText.current = onText;
  });
  const finish = () => {
    if (recorder.current?.state === 'recording') recorder.current.stop();
  };
  useEffect(() => {
    if (state !== 'recording') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      finish();
    };
    // Seen before the message box or a focused button can react to the key.
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [state]);
  useEffect(() => finish, []);

  const start = async () => {
    setState('asking');
    const opened = await openMicrophone();
    const current = new MediaRecorder(opened);
    const chunks: Blob[] = [];
    const limit = setTimeout(finish, MAX_RECORDING_MS);
    const stopWatching = watchPause(opened, finish);
    current.ondataavailable = (e) => chunks.push(e.data);
    current.onstop = async () => {
      clearTimeout(limit);
      stopWatching();
      // Turns off the recording light.
      closeMicrophone(opened);
      setStream(undefined);
      recorder.current = undefined;
      setState('transcribing');
      try {
        const { text } = await api.transcribe(await toWav(new Blob(chunks, { type: current.mimeType })));
        if (text) latestOnText.current(text);
        else onError(new Error('No speech was heard. Check that the right microphone is selected in Settings.'));
      } catch (e) {
        onError(e as Error);
      } finally {
        setState('idle');
      }
    };
    current.start();
    recorder.current = current;
    setStream(opened);
    setState('recording');
  };

  const toggle = () => {
    if (recorder.current) {
      finish();
      return;
    }
    if (state !== 'idle' || starting.current) return;
    // The app must not listen to itself, and phones need a tap before they may play a voice.
    stopSpeaking();
    unlockVoice();
    starting.current = true;
    start()
      .catch((e: unknown) => {
        setState('idle');
        onError(explainMicrophoneError(toError(e)));
      })
      .finally(() => (starting.current = false));
  };
  return { state, stream, toggle };
}
