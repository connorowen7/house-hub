import type { Frequency, HouseEvent } from './types';

export interface LocalNow {
  y: number;
  m: number; // 1-12
  d: number;
  hour: number;
  minute: number;
  second: number;
}

const fmtCache: Record<string, Intl.DateTimeFormat> = {};

function formatter(tz: string): Intl.DateTimeFormat {
  if (!fmtCache[tz]) {
    try {
      fmtCache[tz] = new Intl.DateTimeFormat('en-US', {
        timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric',
        hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23',
      } as Intl.DateTimeFormatOptions);
    } catch {
      fmtCache[tz] = new Intl.DateTimeFormat('en-US', {
        year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23',
      } as Intl.DateTimeFormatOptions);
    }
  }
  return fmtCache[tz];
}

export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** Wall-clock parts of `date` in time zone `tz` (falls back to the device zone). */
export function localNow(tz: string | null | undefined, date: Date = new Date()): LocalNow {
  const zone = tz || browserTimeZone();
  const f = formatter(zone);
  if (typeof f.formatToParts !== 'function') {
    return { y: date.getFullYear(), m: date.getMonth() + 1, d: date.getDate(), hour: date.getHours(), minute: date.getMinutes(), second: date.getSeconds() };
  }
  const out: Record<string, number> = {};
  for (const p of f.formatToParts(date)) {
    if (p.type !== 'literal') out[p.type] = parseInt(p.value, 10);
  }
  return { y: out.year, m: out.month, d: out.day, hour: out.hour % 24, minute: out.minute, second: out.second };
}

const pad = (n: number) => (n < 10 ? '0' + n : String(n));

export const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

export function todayStr(tz: string | null | undefined, date?: Date): string {
  const n = localNow(tz, date);
  return ymd(n.y, n.m, n.d);
}

/** ISO-8601 week key, weeks start Monday: '2026-W51'. */
export function isoWeekKey(y: number, m: number, d: number): string {
  const date = new Date(Date.UTC(y, m - 1, d));
  const day = date.getUTCDay() || 7; // Mon=1..Sun=7
  date.setUTCDate(date.getUTCDate() + 4 - day); // Thursday of this week decides the year
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((date.getTime() - yearStart) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${pad(week)}`;
}

export const monthKey = (y: number, m: number) => `${y}-${pad(m)}`;

export function periodKey(freq: Frequency, tz: string | null | undefined, date?: Date): string {
  const n = localNow(tz, date);
  return freq === 'weekly' ? isoWeekKey(n.y, n.m, n.d) : monthKey(n.y, n.m);
}

export function parseYmd(s: string): { y: number; m: number; d: number } {
  const [y, m, d] = s.slice(0, 10).split('-').map((x) => parseInt(x, 10));
  return { y, m, d };
}

/** Whole days from a to b (both YYYY-MM-DD). */
export function daysBetween(a: string, b: string): number {
  const A = parseYmd(a);
  const B = parseYmd(b);
  return Math.round((Date.UTC(B.y, B.m - 1, B.d) - Date.UTC(A.y, A.m - 1, A.d)) / 86400000);
}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

export interface Occurrence {
  event: HouseEvent;
  date: string; // next (or current) occurrence
  days: number; // 0 = today
  turns: number | null; // birthday age, when the birth year is known
}

/** Next occurrence on or after `today`, or null for a one-off event already past. */
export function nextOccurrence(event: HouseEvent, today: string): Occurrence | null {
  const t = parseYmd(today);
  const e = parseYmd(event.date);
  const yearly = event.repeats_yearly || event.kind === 'birthday';
  if (!yearly) {
    const days = daysBetween(today, event.date);
    return days < 0 ? null : { event, date: event.date, days, turns: null };
  }
  const onYear = (y: number) => {
    const d = e.m === 2 && e.d === 29 && !isLeap(y) ? 28 : e.d;
    return ymd(y, e.m, d);
  };
  let y = t.y;
  let date = onYear(y);
  if (daysBetween(today, date) < 0) {
    y += 1;
    date = onYear(y);
  }
  const turns = event.kind === 'birthday' && event.has_year && y > e.y ? y - e.y : null;
  return { event, date, days: daysBetween(today, date), turns };
}

export function upcoming(events: HouseEvent[], today: string, withinDays = Infinity): Occurrence[] {
  return events
    .map((e) => nextOccurrence(e, today))
    .filter((o): o is Occurrence => !!o && o.days <= withinDays)
    .sort((a, b) => a.days - b.days || a.event.title.localeCompare(b.event.title));
}

/** Birthdays store just the name: 'Sam' → "Sam's birthday". */
export function eventLabel(e: HouseEvent): string {
  if (e.kind !== 'birthday' || /birthday/i.test(e.title)) return e.title;
  return `${e.title}${/s$/i.test(e.title) ? "'" : "'s"} birthday`;
}

export function relativeDays(days: number): string {
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days < 0) return `${-days} days ago`;
  return `in ${days} days`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function weekdayOf(s: string): string {
  const { y, m, d } = parseYmd(s);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** 'Wed 16 Dec' or, long, 'Wednesday 16 December'. */
export function prettyDate(s: string, long = false): string {
  const { m, d } = parseYmd(s);
  const wd = weekdayOf(s);
  return long ? `${wd} ${d} ${MONTHS[m - 1]}` : `${wd.slice(0, 3)} ${d} ${MONTHS[m - 1].slice(0, 3)}`;
}

export function shortDate(s: string): string {
  const { m, d } = parseYmd(s);
  return `${d} ${MONTHS[m - 1].slice(0, 3)}`;
}

/** '5:07' + 'pm' in the house time zone. */
export function clockParts(tz: string | null | undefined, date?: Date): { time: string; ampm: string } {
  const n = localNow(tz, date);
  const h12 = n.hour % 12 || 12;
  return { time: `${h12}:${pad(n.minute)}`, ampm: n.hour < 12 ? 'am' : 'pm' };
}

export function timeAgo(iso: string, now: Date = new Date()): string {
  const s = Math.max(0, (now.getTime() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

export function dayOfYear(tz: string | null | undefined, date?: Date): number {
  const n = localNow(tz, date);
  return daysBetween(ymd(n.y, 1, 1), ymd(n.y, n.m, n.d)) + 1;
}

export function greeting(hour: number): string {
  if (hour < 5) return 'Up late';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}
