// Trash day reminders. The House announces each pickup from the afternoon before until the 7 am deadline.
import { localNow, parseYmd, todayStr, ymd } from './dates';
import type { Announcement, House, Pickup } from './types';

const WED = 3;
const SAT = 6;

/** 1728's City of Fort Lauderdale schedule, used until someone edits it under More > Trash day. */
const DEFAULT_PICKUPS: Pickup[] = [
  { name: 'trash', icon: '🗑️', days: [WED, SAT] },
  { name: 'recycling', icon: '♻️', days: [WED] },
  { name: 'yard waste', icon: '🌿', days: [SAT] },
  { name: 'bulk trash', icon: '🛋️', days: [WED], week: 2 },
];
const FROM_HOUR = 16; // the day before
const UNTIL_HOUR = 7; // on the day: the city wants everything out by 7 am

export const pickupsFor = (house: House | null): Pickup[] => (house && Array.isArray(house.pickups) ? house.pickups : DEFAULT_PICKUPS);

/** What's collected on a date. There's no pickup on Christmas Day. */
export function pickupsOn(schedule: Pickup[], date: string): Pickup[] {
  const { y, m, d } = parseYmd(date);
  if (m === 12 && d === 25) return [];
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return schedule.filter((p) => p.days.indexOf(weekday) >= 0 && (!p.week || Math.ceil(d / 7) === p.week));
}

const listOf = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** The House's reminder, or null when nothing needs to go out. It isn't stored, so it can't be deleted or go stale. */
export function pickupReminder(schedule: Pickup[], tz: string, now: Date = new Date()): Announcement | null {
  const n = localNow(tz, now);
  const evening = n.hour >= FROM_HOUR;
  if (!evening && n.hour >= UNTIL_HOUR) return null;
  const { y, m, d } = parseYmd(todayStr(tz, now));
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  const date = evening ? ymd(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate()) : ymd(y, m, d);
  const items = pickupsOn(schedule, date);
  if (!items.length) return null;
  const hours = evening ? n.hour - FROM_HOUR : n.hour + 24 - FROM_HOUR;
  const what = listOf(items.map((p) => p.name));
  return {
    id: `pickup-${date}`,
    house_id: '',
    text: `${evening ? `Put out the ${what} tonight!` : `Put out the ${what} by 7 am!`} ${items.map((p) => p.icon).join('')}`,
    author_id: null,
    expires_at: null,
    created_at: new Date(now.getTime() - (hours * 60 + n.minute) * 60e3).toISOString(),
  };
}
