/** iPads say that they are Macs, but Macs have no touch screen. */
export const isIos = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);

/** A phone or tablet, by its own name. Undefined on computers. */
export function deviceName(userAgent = navigator.userAgent, touchPoints = navigator.maxTouchPoints): string | undefined {
  if (userAgent.includes('iPhone')) return 'iPhone';
  if (userAgent.includes('iPad') || (userAgent.includes('Macintosh') && touchPoints > 1)) return 'iPad';
  if (userAgent.includes('Android')) return userAgent.includes('Mobile') ? 'Android phone' : 'Android tablet';
  return undefined;
}

/** Runs from the home screen or in its own window, and not in a browser tab. */
export const isInstalled = (): boolean => matchMedia('(display-mode: standalone)').matches;

/** The page is open on the computer that runs the app. Only there can the app be started, turned off and put on the desktop. */
export const isOnThisComputer = (hostname = location.hostname): boolean => hostname === 'localhost' || hostname === '127.0.0.1';
