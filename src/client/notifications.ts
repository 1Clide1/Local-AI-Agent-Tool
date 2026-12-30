import { api } from './api.js';

/** Saved per device, because every browser gives its own permission. */
const KEY = 'notifications';
export interface NotifyChoice {
  isOn: boolean;
  hasSound: boolean;
}

export function notifyChoice(): NotifyChoice {
  try {
    return { isOn: false, hasSound: true, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<NotifyChoice>) };
  } catch {
    return { isOn: false, hasSound: true };
  }
}
export const saveNotifyChoice = (choice: NotifyChoice): void => localStorage.setItem(KEY, JSON.stringify(choice));

/** iPhones only offer notifications to web apps on the home screen. */
export const canNotify = (): boolean => 'Notification' in window && 'serviceWorker' in navigator;

let audio: AudioContext | undefined;
/** Browsers only play sounds after the user touched the page once. */
export function prepareSound(): void {
  const start = () => {
    if (!('AudioContext' in window)) return;
    audio ??= new AudioContext();
    void audio.resume();
  };
  addEventListener('pointerdown', start, { once: true });
  addEventListener('keydown', start, { once: true });
}

/** Two soft notes, less than half a second. */
export function playSound(): void {
  if (audio?.state !== 'running') return;
  const { currentTime: now, destination } = audio;
  for (const [i, pitch] of [659.25, 880].entries()) {
    const start = now + i * 0.13;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.type = 'sine';
    tone.frequency.value = pitch;
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(0.09, start + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.32);
    tone.connect(volume).connect(destination);
    tone.start(start);
    tone.stop(start + 0.34);
  }
}

/** The click of a camera: the shutter opens with a short, bright noise and closes with a darker one. */
export function playShutter(): void {
  if (audio?.state !== 'running' || !notifyChoice().hasSound) return;
  const { currentTime: now, destination, sampleRate } = audio;
  for (const [after, seconds, pitch, loudness] of [[0, 0.03, 3_800, 0.16], [0.075, 0.05, 2_100, 0.13]] as const) {
    const noise = audio.createBuffer(1, Math.ceil(sampleRate * seconds), sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length) ** 3;
    const click = audio.createBufferSource();
    const tone = audio.createBiquadFilter();
    const volume = audio.createGain();
    click.buffer = noise;
    tone.type = 'bandpass';
    tone.frequency.value = pitch;
    tone.Q.value = 0.8;
    volume.gain.value = loudness;
    click.connect(tone).connect(volume).connect(destination);
    click.start(now + after);
  }
}

const toBytes = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Asks the browser for permission. Must run right after a click. */
export async function turnOnNotifications(): Promise<void> {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('The browser blocks notifications for this page. Allow them in its site settings, then try again.');
  saveNotifyChoice({ ...notifyChoice(), isOn: true });
  const registration = await navigator.serviceWorker.ready;
  // Also reaches the device while the page is closed. Some browsers do not have this, and then the open page does it alone.
  if (!('pushManager' in registration)) return;
  const { key } = await api.pushKey();
  const subscribe = () => registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(key) });
  const subscription = await subscribe().catch(async () => {
    // Left over from another key, for example after a new installation.
    await (await registration.pushManager.getSubscription())?.unsubscribe();
    return subscribe().catch(() => undefined);
  });
  if (subscription) await api.addPush(subscription.endpoint);
}

export async function turnOffNotifications(): Promise<void> {
  saveNotifyChoice({ ...notifyChoice(), isOn: false });
  const registration = await navigator.serviceWorker.ready;
  const subscription = 'pushManager' in registration ? await registration.pushManager.getSubscription() : undefined;
  if (!subscription) return;
  await api.removePush(subscription.endpoint);
  await subscription.unsubscribe();
}

const SAME_CALL_MS = 10_000;
let soundAt = 0;
/** The user is in another tab, window or program. */
export const isAway = (): boolean => document.hidden || !document.hasFocus();

/** Somebody has to answer, or the work stands still. The sound plays even without permission for notifications. */
export async function callForAnswer(): Promise<void> {
  if (!isAway()) return;
  if (notifyChoice().hasSound && Date.now() - soundAt > SAME_CALL_MS) {
    soundAt = Date.now();
    playSound();
  }
  await notify('Your approval is needed', 'Open the app to allow or refuse an action. The work waits for you.', true);
}

/** Shows a notification from the open page, with the sound. The same tag keeps it from appearing twice. */
export async function notify(title: string, body: string, wasHeard = false): Promise<void> {
  const { isOn, hasSound } = notifyChoice();
  if (!isOn) return;
  if (hasSound && !wasHeard) playSound();
  if (!canNotify() || Notification.permission !== 'granted') return;
  const registration = await navigator.serviceWorker.ready;
  await registration.showNotification(title, { body, tag: 'local-ai-agent', icon: 'icons/192.png', silent: hasSound && audio?.state === 'running' });
}
