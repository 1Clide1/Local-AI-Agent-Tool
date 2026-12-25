import { Suspense, lazy, useCallback, useEffect, useState } from 'react';

const SplashScene = lazy(() => import('./SplashScene.js'));
const SEEN = 'welcomed';
const SHOWN_MS = 3400;

/** The welcome animation. Plays only the very first time the app is opened. */
export function Splash() {
  const [isDone, setDone] = useState(() => localStorage.getItem(SEEN) !== null || matchMedia('(prefers-reduced-motion: reduce)').matches);
  const finish = useCallback(() => {
    localStorage.setItem(SEEN, 'yes');
    setDone(true);
  }, []);
  useEffect(() => {
    if (isDone) return;
    const timer = setTimeout(finish, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [isDone, finish]);
  if (isDone) return null;
  return (
    <div className="splash" aria-hidden="true" onClick={finish}>
      <Suspense fallback={null}>
        <SplashScene onProblem={finish} />
      </Suspense>
      <b>Welcome</b>
    </div>
  );
}
