import { Suspense, lazy, useCallback, useEffect, useState } from 'react';

const SplashScene = lazy(() => import('./SplashScene.js'));
const SEEN = 'welcomed';
/** Three seconds with the short fade at the end. The fade is in styles.css. */
const SHOWN_MS = 3000;

/**
 * The logo builds itself. Plays only once: the first time that everything is installed.
 * `isSetUp` is unknown until the first answer of the server. `isReplay` is set when the user asked to see it again.
 */
export function Splash({ isSetUp, isReplay = false }: { isSetUp?: boolean; isReplay?: boolean }) {
  const [isDone, setDone] = useState(() => !isReplay && (localStorage.getItem(SEEN) !== null || matchMedia('(prefers-reduced-motion: reduce)').matches));
  const finish = useCallback(() => {
    localStorage.setItem(SEEN, 'yes');
    setDone(true);
  }, []);
  useEffect(() => {
    if (isDone || !isSetUp) return;
    const timer = setTimeout(finish, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [isDone, isSetUp, finish]);
  if (isDone || isSetUp === false) return null;
  // Covers the page while it is unknown, so that nothing flashes up before the animation.
  if (isSetUp === undefined) return <div className="splash" aria-hidden="true" />;
  return (
    <div className="splash" aria-hidden="true" onClick={finish}>
      <Suspense fallback={null}>
        <SplashScene onProblem={finish} />
      </Suspense>
      <p className="splash-line">Opening your threads</p>
    </div>
  );
}
