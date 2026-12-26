/** What can wait does not make the page slow at the start. Phones and small servers feel this most. */
const LATEST_MS = 4_000;
const SETTLE_MS = 600;

/** Ends when the page is there and has nothing to do. */
export const whenQuiet = (): Promise<void> => new Promise((resolve) => {
  const idle = () => setTimeout(() => ('requestIdleCallback' in window ? requestIdleCallback(() => resolve(), { timeout: LATEST_MS }) : resolve()), SETTLE_MS);
  if (document.readyState === 'complete') idle();
  else addEventListener('load', idle, { once: true });
});
