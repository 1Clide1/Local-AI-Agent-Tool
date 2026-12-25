import { useEffect, useState } from 'react';
import { dayPart, holidayOn, type DayPart, type Holiday } from '../shared/greeting.js';

const TEXT: Record<DayPart, string> = { morning: 'Good morning', afternoon: 'Good afternoon', evening: 'Good evening', night: 'Up late?' };
const PIECES = 16;

/** Pictures that drift past. Only moves and fades layers, which the graphics card does without redrawing the page. */
function Drift({ pictures, motion }: Holiday) {
  return (
    <div className={`drift ${motion}`} aria-hidden="true">
      {Array.from({ length: PIECES }, (_, i) => (
        <span
          key={i}
          style={{
            left: `${(i * 37 + 5) % 97}%`,
            fontSize: 14 + ((i * 7) % 16),
            animationDuration: `${11 + ((i * 5) % 9)}s`,
            // Negative, so that they are spread out from the start.
            animationDelay: `${-((i * 23) % 20)}s`,
          }}
        >
          {pictures[i % pictures.length]}
        </span>
      ))}
    </div>
  );
}

/** Greets by the time of day, or for the holiday. */
export function Greeting({ holidays }: { holidays: boolean }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const holiday = holidays ? holidayOn(now) : undefined;
  const part = dayPart(now);
  return (
    <>
      <div className={`sky ${part}`} aria-hidden="true" />
      {holiday && <Drift {...holiday} />}
      <p className="muted hello">Welcome</p>
      <h1>{holiday?.greeting ?? TEXT[part]}</h1>
    </>
  );
}
