/** iPads say that they are Macs, but Macs have no touch screen. */
export const isIos = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);

/** A phone or tablet, by its own name. Undefined on computers. */
export function deviceName(userAgent = navigator.userAgent, touchPoints = navigator.maxTouchPoints): string | undefined {
  if (userAgent.includes('iPhone')) return 'iPhone';
  if (userAgent.includes('iPad') || (userAgent.includes('Macintosh') && touchPoints > 1)) return 'iPad';
  if (userAgent.includes('Android')) return userAgent.includes('Mobile') ? 'Android phone' : 'Android tablet';
  return undefined;
}

/** The look belongs to the device: glass only on Apple, One UI as on a Galaxy phone on Android, and neobrutalism on every computer. */
export const lookOf = (device: string | undefined): 'glass' | 'galaxy' | 'neo' => (device === undefined ? 'neo' : device.startsWith('Android') ? 'galaxy' : 'glass');

/** The ways in which a browser shows an app in a window of its own. "fullscreen" is not one of them, because a tab can be that too. */
const OWN_WINDOW = ['standalone', 'minimal-ui', 'window-controls-overlay'];

/** Runs from the home screen or in its own window, and not in a browser tab. */
export const isInstalled = (matches = (query: string): boolean => matchMedia(query).matches): boolean => OWN_WINDOW.some((mode) => matches(`(display-mode: ${mode})`));

/** The page is open on the computer that runs the app, and not on a phone that reaches it through a cable or tunnel. Only there can the app be started, turned off and put on the desktop. */
export function isOnThisComputer(hostname = location.hostname, device = typeof navigator === 'undefined' ? undefined : deviceName()): boolean {
  return (hostname === 'localhost' || hostname === '127.0.0.1') && device === undefined;
}
