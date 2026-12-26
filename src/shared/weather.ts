export type Sky = 'clear' | 'clouds' | 'overcast' | 'fog' | 'rain' | 'snow' | 'thunder';

export interface Weather {
  sky: Sky;
  isDay: boolean;
  /** In degrees Celsius. */
  temperature: number;
  /** In km/h. */
  wind: number;
  /** Part of the sky that clouds cover, from 0 to 1. */
  cover: number;
  place?: string;
}

/** What the user decided about the weather. The place is kept roughly, to about ten kilometres. */
export interface WeatherChoice {
  isOn: boolean;
  isAsked: boolean;
  lat?: number;
  lon?: number;
  place?: string;
}

export const roughly = (degrees: number): number => Math.round(degrees * 10) / 10;

/** The numbers of the World Meteorological Organization for the weather right now. */
export function skyOf(code: number): Sky {
  if (code <= 1) return 'clear';
  if (code === 2) return 'clouds';
  if (code === 3) return 'overcast';
  if (code === 45 || code === 48) return 'fog';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  return code >= 95 ? 'thunder' : 'rain';
}

/** Countries that use Fahrenheit. */
const FAHRENHEIT = /-(?:US|LR|FM|KY|MH|PW|BS|BZ)\b/i;
export const degrees = (celsius: number, locale: string): string => (FAHRENHEIT.test(locale) ? `${Math.round(celsius * 1.8 + 32)}°F` : `${Math.round(celsius)}°C`);

const NAMES: Record<Sky, [day: string, night: string]> = {
  clear: ['sunny', 'clear'], clouds: ['partly cloudy', 'partly cloudy'], overcast: ['cloudy', 'cloudy'], fog: ['foggy', 'foggy'], rain: ['raining', 'raining'], snow: ['snowing', 'snowing'], thunder: ['thundering', 'thundering'],
};
const LINES: Record<Sky, [day: string[], night: string[]]> = {
  clear: [['Bright outside, and bright ideas in here?', 'A sunny day for a good plan.', 'The sun is doing its part. What is ours?'], ['The stars are out. What are you wishing for?', 'A clear night, and a clear head.', 'Good stargazing weather. Or shall we build something?']],
  clouds: [['A few clouds, nothing that stops us.', 'Sun and clouds take turns. What is your turn?'], ['The moon plays hide and seek tonight.', 'Some clouds, some stars, and some time for an idea.']],
  overcast: [['Grey outside, so let us make something colourful.', 'A calm sky is good for concentrating.'], ['No stars tonight, so let us make our own light.', 'A quiet, cloudy night. What is on your mind?']],
  fog: [['Foggy out there. Let us bring something into focus.', 'You cannot see far today, but we can plan far.'], ['Fog around the street lights. Cosy in here.', 'A mysterious night. A good one for a story?']],
  rain: [['Perfect weather to stay in and build something.', 'Rain on the window, ideas on the screen.', 'Umbrella or keyboard? I vote keyboard.'], ['Rain in the dark is the best background noise.', 'Listen to the rain, and tell me what you need.']],
  snow: [['Snow outside and snow in here. Go on, touch it.', 'A good day for hot chocolate and a small project.'], ['The world is quiet under the snow. What shall we make?', 'Snow at night. Warm in here.']],
  thunder: [['Quite a storm. Save your work, I do the same.', 'Thunder outside, brainstorm in here?'], ['Lightning outside, sparks in here. What is the idea?', 'A stormy night. Good thing that we are inside.']],
};

/** Such as "It is 34°F and snowing in Oslo. A good day for hot chocolate and a small project." The date picks the line. */
export function weatherLine({ sky, isDay, temperature, place }: Weather, date: Date, locale: string): string {
  const at = isDay ? 0 : 1;
  const lines = LINES[sky][at];
  return `It is ${degrees(temperature, locale)} and ${NAMES[sky][at]}${place ? ` in ${place}` : ''}. ${lines[date.getDate() % lines.length] ?? ''}`;
}
