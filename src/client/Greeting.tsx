import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { dayPart, holidayOn, timeLine, type DayPart } from '../shared/greeting.js';

const HolidayScene = lazy(() => import('./HolidayScene.js'));
const TEXT: Record<DayPart, string> = { morning: 'Good morning', afternoon: 'Good afternoon', evening: 'Good evening', night: 'Hello, night owl' };
interface Props {
  holidays: boolean;
  fps: number;
  onSetFps: (fps: number) => void;
}

const KEEP = 'keep-frame-rate';

/** Greets by the time of day, or for the holiday. */
export function Greeting({ holidays, fps, onSetFps }: Props) {
  const [isSlow, setSlow] = useState(false);
  const warn = useCallback(() => setSlow(localStorage.getItem(KEEP) === null), []);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 5_000);
    return () => clearInterval(timer);
  }, []);
  // Without 3D graphics, or if the user prefers less motion, only the greeting stays.
  const [canDraw, setCanDraw] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const giveUp = useCallback(() => setCanDraw(false), []);
  const holiday = holidays ? holidayOn(now) : undefined;
  const part = dayPart(now);
  return (
    <>
      <div className={`sky ${part}`} aria-hidden="true" />
      {holiday && canDraw && (
        <Suspense fallback={null}>
          <HolidayScene {...holiday} fps={fps} onSlow={warn} onProblem={giveUp} />
        </Suspense>
      )}
      {holiday && isSlow && fps !== 30 && (
        <div className="install slow" role="alertdialog" aria-label="Slow animation">
          <span>
            <b>The animation is slowing this computer down</b>
            <span className="small muted">At 30 pictures per second it needs half the work. You can change this in Settings.</span>
          </span>
          <button className="primary" onClick={() => { setSlow(false); onSetFps(30); }}>Use 30 fps</button>
          <button className="outline" onClick={() => { localStorage.setItem(KEEP, 'yes'); setSlow(false); }}>Keep it</button>
        </div>
      )}
      <p className="muted hello">{holiday ? TEXT[part] : 'Welcome back'}</p>
      <h1>{holiday?.greeting ?? TEXT[part]}</h1>
      <p className="time-line">{timeLine(now)}</p>
    </>
  );
}
