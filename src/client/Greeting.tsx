import { Suspense, lazy, useCallback, useContext, useEffect, useState, type CSSProperties } from 'react';
import { Abilities } from './abilities.js';
import { Button } from './ui/index.js';
import { deviceName } from './device.js';
import { whenQuiet } from './later.js';
import { MOTIONS, motionAfter } from './calmMotions.js';
import { TERMINAL_MOTIONS } from './terminalMotions.js';
import { minutesUsed } from './usageTime.js';
import { WeatherOffer } from './WeatherOffer.js';
import { useWeather } from './useWeather.js';
import { dayPart, holidayOn, sceneFor, timeLine, type DayPart, type Holiday } from '../shared/greeting.js';
import type { Settings } from '../shared/types.js';
import { weatherLine } from '../shared/weather.js';
import { englishLocale } from '../shared/understanding.js';

const HolidayScene = lazy(() => whenQuiet().then(() => import('./HolidayScene.js')));
const SnowScene = lazy(() => whenQuiet().then(() => import('./SnowScene.js')));
const WeatherScene = lazy(() => whenQuiet().then(() => import('./WeatherScene.js')));
const CalmScene = lazy(() => whenQuiet().then(() => import('./CalmScene.js')));
const TerminalScene = lazy(() => whenQuiet().then(() => import('./TerminalScene.js')));
const TEXT: Record<DayPart, string> = { morning: 'Good morning', afternoon: 'Good afternoon', evening: 'Good evening', night: 'Hello, night owl' };

interface Props {
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
}

/** The words rise one after another, and then a light passes over them. In the terminal theme they are typed. */
function GreetingWords({ text }: { text: string }) {
  return (
    <h1 className="words" aria-label={text} style={{ '--signs': text.length } as CSSProperties}>
      {text.split(' ').map((word, i) => <span key={i} aria-hidden="true" style={{ '--i': i } as CSSProperties}>{word}</span>)}
    </h1>
  );
}

/** For those who want the pictures also on days without a holiday. */
const SNOWFLAKES: Holiday = { greeting: '', pictures: ['❄️', '❅', '❆'], motion: 'fall' };
const KEEP = 'keep-frame-rate';

/** Greets by the time of day, or for the holiday. Other days have a quiet animation that changes the longer the app is used. */
export function Greeting({ settings, onSettings }: Props) {
  const { holidayAnimations: isAnimated, terminalStyle: isTerminal, animationFps: fps, welcomeScene } = settings;
  const [isSlow, setSlow] = useState(false);
  const warn = useCallback(() => setSlow(localStorage.getItem(KEEP) === null), []);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 5_000);
    return () => clearInterval(timer);
  }, []);
  // Without 3D graphics, or if the user prefers less motion, only the greeting stays.
  const can = useContext(Abilities);
  const [canDraw, setCanDraw] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const giveUp = useCallback(() => setCanDraw(false), []);
  const holiday = isAnimated ? holidayOn(now) : undefined;
  const motion = motionAfter(minutesUsed(), (isTerminal ? TERMINAL_MOTIONS : MOTIONS).length);
  const part = dayPart(now);
  const weather = useWeather(settings.weather);
  const scene = sceneFor(welcomeScene, holiday, weather);
  const device = deviceName();
  return (
    <>
      <div className={`sky ${part}`} aria-hidden="true" />
      {isAnimated && canDraw && can.motion && (
        <Suspense fallback={null}>
          {isTerminal
            ? <TerminalScene key={motion} motion={motion} fps={fps} onSlow={warn} onProblem={giveUp} />
            : scene === 'snow'
              ? <SnowScene fps={fps} onSlow={warn} />
              : scene === 'holiday'
                ? <HolidayScene {...(holiday ?? SNOWFLAKES)} fps={fps} onSlow={warn} onProblem={giveUp} />
                : scene === 'weather' && weather
                  ? <WeatherScene weather={weather} fps={fps} onSlow={warn} onProblem={giveUp} />
                  : <CalmScene key={motion} motion={motion} fps={fps} onSlow={warn} onProblem={giveUp} />}
        </Suspense>
      )}
      {isAnimated && can.motion && isSlow && fps !== 30 && (
        <div className="install slow" role="alertdialog" aria-label="Slow animation">
          <span>
            <b>The animation is slowing this computer down</b>
            <span className="small muted">At 30 pictures per second it needs half the work. You can change this in Settings.</span>
          </span>
          <Button variant="primary" onClick={() => { setSlow(false); onSettings({ animationFps: 30 }); }}>Use 30 fps</Button>
          <Button variant="outline" onClick={() => { localStorage.setItem(KEEP, 'yes'); setSlow(false); }}>Keep it</Button>
        </div>
      )}
      <p className="muted hello">{holiday ? TEXT[part] : 'Welcome'}</p>
      <GreetingWords key={holiday?.greeting ?? part} text={holiday?.greeting ?? TEXT[part]} />
      <p className="time-line">{device && `Hello from your ${device}! `}{timeLine(now)}</p>
      {weather && <p className="time-line">{weatherLine(weather, now, englishLocale(navigator.language))}</p>}
      {!settings.weather.isAsked && <WeatherOffer choice={settings.weather} onChange={(choice) => onSettings({ weather: choice })} />}
    </>
  );
}
