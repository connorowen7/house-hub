// Sample data for demo mode (?demo or "Try the demo"): lives in localStorage, no Supabase needed.
// Open / and /tv?demo in two tabs of the same browser and changes sync between them.
import { nextMonthly } from './recurring';
import { periodKey, todayStr, ymd, localNow } from './dates';
import type { House, HouseSecret, Tables } from './types';
import { uid } from './util';

// Bump the version when the sample data changes, so saved demos start fresh.
export const DEMO_KEY = 'hh.demo.v10';
export const DEMO_HOUSE_ID = 'demo-house';

export interface DemoState {
  house: House;
  secret: HouseSecret;
  t: Tables;
}

/** A little drawn scene to stand in for a photo. */
const scene = (w: number, h: number, sky: string, sun: string, land: string) => 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${sky}"/><circle cx="${w * 0.7}" cy="${h * 0.4}" r="${h * 0.12}" fill="${sun}"/><ellipse cx="${w * 0.3}" cy="${h}" rx="${w * 0.7}" ry="${h * 0.35}" fill="${land}"/></svg>`,
);

export function makeDemo(): DemoState {
  const h = DEMO_HOUSE_ID;
  const now = new Date().toISOString();
  const base = { house_id: h, created_at: now };
  const aaron = { ...base, id: uid(), name: 'Aaron', color: '#3b82f6', avatar_url: null };
  const connor = { ...base, id: uid(), name: 'Connor', color: '#f97316', avatar_url: null };
  const sam = { ...base, id: uid(), name: 'Sam', color: '#22c55e', avatar_url: null };
  const people = [aaron, connor, sam];
  const mike = { ...base, id: uid(), name: 'Mike', color: '#a855f7', avatar_url: null };

  const tz = 'America/New_York';
  const n = localNow(tz);
  const inDays = (d: number) => {
    const dt = new Date(Date.UTC(n.y, n.m - 1, n.d + d));
    return ymd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  };
  // Due days are relative to today, so the demo always has something to show.
  const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
  const weekly = (name: string, turns: string[], due: string) => ({
    ...base, id: uid(), name, notes: null, frequency: 'weekly' as const, assignee_id: null, turns, due_day: weekday(due), due_week: null, every: 1, starts_on: todayStr(tz),
  });
  const monthly = (name: string, who: string, notes: string | null = null) => ({ ...base, id: uid(), name, notes, frequency: 'monthly' as const, assignee_id: who });
  const chore = [
    weekly('Kitchen and fridge', [connor.id, sam.id, aaron.id], inDays(0)),
    weekly('Vacuum and hot mop house', [aaron.id, connor.id, sam.id], inDays(0)),
    weekly('Bathroom: shower and floor', [connor.id, aaron.id], inDays(0)),
    weekly('Bathroom: sink and toilet', [aaron.id, connor.id], inDays(0)),
    weekly('Take out the bins', [sam.id, aaron.id, connor.id], inDays(1)),
    monthly('Descale dishwasher', connor.id, 'Use a descaler product'),
    monthly('Wipe ivory couch', sam.id, 'Bucket, wet rag, then dry'),
    monthly('Power wash the patio', aaron.id),
  ];
  const chore_done = [chore[3], chore[6]].map((c) => ({
    id: uid(), house_id: h, chore_id: c.id, period_key: periodKey(c.frequency, tz), done_by: c === chore[3] ? aaron.id : sam.id, done_at: now,
  }));
  const bday = inDays(4);

  return {
    house: {
      id: h, name: '1728 House (demo)', city: 'Fort Lauderdale', lat: 26.1224, lon: -80.1373, timezone: 'America/New_York',
      temp_unit: 'fahrenheit', background_url: null,
    },
    secret: { house_id: h, join_code: 'DEMO42', display_token: 'demo', wifi_name: '1728 House', wifi_password: 'chores-before-scores' },
    t: {
      person: [...people, mike],
      chore,
      chore_done,
      expense: [
        { ...base, id: uid(), description: 'Groceries', amount_cents: 9000, paid_by: connor.id, split_between: people.map((p) => p.id), date: todayStr(tz), kind: 'expense' },
        { ...base, id: uid(), description: 'Internet', amount_cents: 7500, paid_by: aaron.id, split_between: people.map((p) => p.id), date: inDays(-3), kind: 'expense' },
        { ...base, id: uid(), description: 'Dishwasher tablets', amount_cents: 1499, paid_by: sam.id, split_between: [sam.id, connor.id], date: inDays(-6), kind: 'expense' },
      ],
      recurring_expense: [
        { ...base, id: uid(), description: 'Internet', amount_cents: 7500, paid_by: aaron.id, split_between: people.map((p) => p.id), day_of_month: Number(inDays(-3).slice(8)), next_date: nextMonthly(inDays(-3), Number(inDays(-3).slice(8))) },
      ],
      event: [
        { ...base, id: uid(), title: 'Sam', date: '1999' + bday.slice(4), kind: 'birthday', repeats_yearly: true, has_year: true, notes: null },
        { ...base, id: uid(), title: 'House BBQ', date: inDays(9), kind: 'event', repeats_yearly: false, has_year: true, notes: null },
        { ...base, id: uid(), title: 'Rent due', date: inDays(1), kind: 'event', repeats_yearly: false, has_year: true, notes: null },
      ],
      fun_item: [
        'Bake banana bread', 'Buy a living room rug on Marketplace', 'Wine glasses', 'Clean cars in the driveway #noshirts #hotboycarwash',
      ].map((title) => ({ ...base, id: uid(), title, done: false })),
      announcement: [
        { ...base, id: uid(), text: 'Plumber coming Thursday morning, please leave the side gate unlocked 🔧', author_id: aaron.id, expires_at: null },
      ],
      dinner_pick: [{ ...base, id: uid(), date: todayStr(tz), meal: 'Tacos' }],
      dinner_idea: ['Tacos', 'Stir-fry', 'Homemade pizza', 'Chili', 'Chicken curry', 'Burrito bowls', 'Pasta bake', 'Fajitas', 'Ramen night', 'Breakfast for dinner']
        .map((name) => ({ ...base, id: uid(), name })),
      photo: [
        scene(1600, 900, '#fb923c', '#fef3c7', '#0f766e'), scene(900, 1600, '#38bdf8', '#fde047', '#16a34a'), scene(1600, 1200, '#1e3a8a', '#f1f5f9', '#312e81'),
      ].map((path) => ({ ...base, id: uid(), path, added_by: connor.id })),
    },
  };
}

export function loadDemo(): DemoState {
  try {
    const raw = localStorage.getItem(DEMO_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* fall through */
  }
  const d = makeDemo();
  saveDemo(d);
  return d;
}

export function saveDemo(d: DemoState) {
  try {
    localStorage.setItem(DEMO_KEY, JSON.stringify(d));
  } catch {
    /* storage full or blocked: demo just won't persist */
  }
}
