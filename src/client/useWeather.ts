import { useEffect, useState } from 'react';
import type { Weather, WeatherChoice } from '../shared/weather.js';
import { api } from './api.js';

const AGAIN_MS = 15 * 60_000;
/** Kept while the page is open, so that a new chat shows it at once. */
let known: Weather | undefined;

/** The weather outside, if the user wants it. Without a connection, the last one stays. */
export function useWeather({ isOn, lat, lon }: WeatherChoice): Weather | undefined {
  const [weather, setWeather] = useState(known);
  useEffect(() => {
    if (!isOn || lat === undefined) return;
    let isGone = false;
    const load = () => void api.weather().then((next) => {
      known = next;
      if (!isGone) setWeather(next);
    }, () => undefined);
    load();
    const timer = setInterval(load, AGAIN_MS);
    return () => {
      isGone = true;
      clearInterval(timer);
    };
  }, [isOn, lat, lon]);
  return isOn ? weather : undefined;
}
