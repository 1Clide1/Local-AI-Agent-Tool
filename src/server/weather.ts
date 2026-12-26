import type { Express } from 'express';
import { z } from 'zod';
import { roughly, skyOf, type Weather, type WeatherChoice } from '../shared/weather.js';
import { HttpError } from './httpError.js';
import { downloadReliably } from './web/fetcher.js';

/** The weather changes slowly, and the service is free, so it is asked rarely. */
const FRESH_MS = 15 * 60_000;
const currentSchema = z.object({ current: z.object({ temperature_2m: z.number(), weather_code: z.number(), is_day: z.number(), cloud_cover: z.number(), wind_speed_10m: z.number() }) });
const placesSchema = z.object({ results: z.array(z.object({ name: z.string(), country: z.string().optional(), admin1: z.string().optional(), latitude: z.number(), longitude: z.number() })).default([]) });

let latest: { key: string; at: number; weather: Weather } | undefined;

/** The weather from Open-Meteo, which needs no account. It only hears a rough place, and nothing about the user. */
export async function weatherAt(lat: number, lon: number): Promise<Weather> {
  const key = `${roughly(lat)},${roughly(lon)}`;
  if (latest?.key === key && Date.now() - latest.at < FRESH_MS) return latest.weather;
  const query = new URLSearchParams({ latitude: String(roughly(lat)), longitude: String(roughly(lon)), current: 'temperature_2m,weather_code,is_day,cloud_cover,wind_speed_10m' });
  const { body } = await downloadReliably(`https://api.open-meteo.com/v1/forecast?${query.toString()}`);
  const { current } = currentSchema.parse(JSON.parse(body));
  const weather: Weather = { sky: skyOf(current.weather_code), isDay: current.is_day === 1, temperature: current.temperature_2m, wind: current.wind_speed_10m, cover: current.cloud_cover / 100 };
  latest = { key, at: Date.now(), weather };
  return weather;
}

/** The weather for the greeting, only if the user wants it. */
export function addWeatherRoutes(app: Express, choice: () => WeatherChoice): void {
  app.get('/api/weather', async (_req, res) => {
    const { isOn, lat, lon, place } = choice();
    if (!isOn || lat === undefined || lon === undefined) throw new HttpError(404, 'No place was chosen');
    const weather = await weatherAt(lat, lon).catch(() => {
      throw new HttpError(503, 'The weather cannot be reached right now');
    });
    res.json({ ...weather, ...(place ? { place } : {}) });
  });
  /** Places by name, for those who do not want to share where they are. */
  app.get('/api/weather/places', async (req, res) => {
    const { q } = z.object({ q: z.string().trim().min(2).max(80) }).parse(req.query);
    const { body } = await downloadReliably(`https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name: q, count: '5' }).toString()}`);
    res.json(placesSchema.parse(JSON.parse(body)).results.map((p) => ({ place: p.name, detail: [p.admin1, p.country].filter(Boolean).join(', '), lat: roughly(p.latitude), lon: roughly(p.longitude) })));
  });
}
