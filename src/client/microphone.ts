const KEY = 'microphone';

/** Device ids differ per browser, so the choice is kept in the browser. Empty means the system's default. */
export const chosenMicrophone = (): string => localStorage.getItem(KEY) ?? '';

export function chooseMicrophone(id: string): void {
  if (id) localStorage.setItem(KEY, id);
  else localStorage.removeItem(KEY);
}

/** Asks the browser for the microphone that was chosen in Settings. */
export function openMicrophone(): Promise<MediaStream> {
  const id = chosenMicrophone();
  return navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, ...(id ? { deviceId: { exact: id } } : {}) } });
}

export function closeMicrophone(stream: MediaStream): void {
  stream.getTracks().forEach((track) => track.stop());
}

export async function listMicrophones(): Promise<MediaDeviceInfo[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  // Windows also lists the default device a second and third time under these ids.
  return devices.filter((d) => d.kind === 'audioinput' && !['default', 'communications'].includes(d.deviceId));
}

/** Replaces the browser's technical message with one that says what to do. */
export function explainMicrophoneError(error: Error): Error {
  switch (error.name) {
    case 'NotAllowedError':
      return new Error('The browser is not allowed to use the microphone. Allow it next to the address bar, and in Windows privacy settings.');
    case 'NotFoundError':
      return new Error('No microphone was found.');
    case 'OverconstrainedError':
      return new Error('The chosen microphone is not connected. Pick another one in Settings.');
    case 'NotReadableError':
      return new Error('The microphone is being used by another program.');
    default:
      return error;
  }
}
