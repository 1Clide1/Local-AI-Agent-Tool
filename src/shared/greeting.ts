export interface Holiday {
  greeting: string;
  /** Small pictures that drift behind the welcome screen. */
  pictures: string[];
  motion: 'fall' | 'rise';
}

interface Rule extends Holiday {
  isOn: (date: Date) => boolean;
}

/** Whether the date is one of the given days of a month. Months count from 1. */
const days = (month: number, first: number, last = first) => (date: Date) =>
  date.getMonth() + 1 === month && date.getDate() >= first && date.getDate() <= last;

/** Easter Sunday in the Gregorian calendar (Meeus/Jones/Butcher method). */
export function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return new Date(year, Math.floor(n / 31) - 1, (n % 31) + 1);
}

/** Day and month in another calendar, which the browser can work out. */
function inCalendar(calendar: string, date: Date): { month: string; day: number } {
  const parts = new Intl.DateTimeFormat(`en-u-ca-${calendar}`, { month: 'long', day: 'numeric' }).formatToParts(date);
  const read = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return { month: read('month'), day: Number.parseInt(read('day'), 10) };
}

const daysBefore = (date: Date, count: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() - count, 12);

const HOLIDAYS: Rule[] = [
  { greeting: 'Merry Christmas', pictures: ['❄️', '❅', '❆', '🎄'], motion: 'fall', isOn: days(12, 24, 26) },
  { greeting: 'Happy New Year', pictures: ['🎉', '✨', '🎆', '🥂'], motion: 'rise', isOn: (d) => days(12, 31)(d) || days(1, 1)(d) },
  { greeting: "Happy Valentine's Day", pictures: ['❤️', '💜', '💕'], motion: 'rise', isOn: days(2, 14) },
  { greeting: "Happy St. Patrick's Day", pictures: ['☘️', '🍀'], motion: 'fall', isOn: days(3, 17) },
  {
    greeting: 'Happy Easter',
    pictures: ['🥚', '🐣', '🌷'],
    motion: 'rise',
    isOn: (d) => {
      const sunday = easterSunday(d.getFullYear());
      return d.toDateString() === sunday.toDateString() || daysBefore(d, 1).toDateString() === sunday.toDateString();
    },
  },
  { greeting: 'Happy Fourth of July', pictures: ['🎆', '🎇', '⭐'], motion: 'rise', isOn: days(7, 4) },
  { greeting: 'Happy Halloween', pictures: ['🎃', '🦇', '👻'], motion: 'rise', isOn: days(10, 31) },
  { greeting: 'Happy Thanksgiving', pictures: ['🍂', '🍁', '🦃'], motion: 'fall', isOn: (d) => d.getDay() === 4 && days(11, 22, 28)(d) },
  {
    greeting: 'Happy Lunar New Year',
    pictures: ['🧧', '🏮', '✨'],
    motion: 'rise',
    isOn: (d) => {
      const { month, day } = inCalendar('chinese', d);
      return month === 'First Month' && day === 1;
    },
  },
  {
    greeting: 'Eid Mubarak',
    pictures: ['🌙', '⭐', '✨'],
    motion: 'rise',
    isOn: (d) => {
      const { month, day } = inCalendar('islamic-umalqura', d);
      return month === 'Shawwal' && day === 1;
    },
  },
  {
    greeting: 'Happy Hanukkah',
    pictures: ['🕎', '✨', '💙'],
    motion: 'rise',
    // Eight days that start on 25 Kislev.
    isOn: (d) => Array.from({ length: 8 }, (_, i) => inCalendar('hebrew', daysBefore(d, i))).some(({ month, day }) => month === 'Kislev' && day === 25),
  },
];

export function holidayOn(date: Date): Holiday | undefined {
  return HOLIDAYS.find((h) => h.isOn(date));
}

export type DayPart = 'morning' | 'afternoon' | 'evening' | 'night';

/** Which greeting fits the time. */
export function dayPart(date: Date): DayPart {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'afternoon';
  return hour >= 18 && hour < 22 ? 'evening' : 'night';
}

/** One or two lines for each part of the day. The date picks one, so that it stays the same all day. */
const LINES: Record<DayPart, string[]> = {
  morning: ['A fresh start. What shall we build today?', 'Coffee first, or straight to work?', 'The day is still young. What is first?'],
  afternoon: ['Half the day is left. What is next?', 'A good time to get something done.', 'How is your day going? Let us move something forward.'],
  evening: ['Winding down, or one more idea?', 'A quiet evening is good for tinkering.', 'What would you like to finish today?'],
  night: ['Burning the midnight oil? I am awake too.', 'It is quiet now. A good time to focus.', 'One last thing before bed?'],
};

/** Such as "It is 8:05 AM on Friday, December 25. Coffee first, or straight to work?" */
export function timeLine(date: Date, locale?: string): string {
  const time = date.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  const day = date.toLocaleDateString(locale, { weekday: 'long', month: 'long', day: 'numeric' });
  const lines = LINES[dayPart(date)];
  return `It is ${time} on ${day}. ${lines[date.getDate() % lines.length] ?? ''}`;
}
