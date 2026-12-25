import { useEffect, useState } from 'react';

const SEEN = 'welcomed';
const SHOWN_MS = 2300;

/** The welcome animation: the logo builds itself from its pixels. Plays only the very first time the app is opened. */
export function Splash() {
  const [logo, setLogo] = useState('');
  const [isDone, setDone] = useState(() => localStorage.getItem(SEEN) !== null || matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (isDone) return;
    const finish = () => {
      localStorage.setItem(SEEN, 'yes');
      setDone(true);
    };
    const timer = setTimeout(finish, SHOWN_MS);
    fetch('icon.svg').then((r) => r.text()).then((svg) => {
      const picture = new DOMParser().parseFromString(svg, 'image/svg+xml');
      // Pixels appear from the top left to the bottom right.
      for (const pixel of picture.querySelectorAll('rect')) {
        const distance = Number(pixel.getAttribute('x')) + Number(pixel.getAttribute('y'));
        pixel.setAttribute('style', `animation-delay: ${200 + distance * 22}ms`);
      }
      setLogo(new XMLSerializer().serializeToString(picture));
    }, finish);
    return () => clearTimeout(timer);
  }, [isDone]);
  if (isDone) return null;
  return (
    <div className="splash" aria-hidden="true" onClick={() => setDone(true)}>
      {/* The app's own icon file */}
      <div className="splash-logo" dangerouslySetInnerHTML={{ __html: logo }} />
      <b>Welcome</b>
    </div>
  );
}
