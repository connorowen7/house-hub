// What the TV's news ticker says, and where it comes from.
import { choreState } from './chores';
import { eventLabel, relativeDays, todayStr, upcoming } from './dates';
import { balances, fmtMoney, settle } from './money';
import { pickupReminder } from './pickup';
import { supabase } from './supabase';
import type { Tables } from './types';

export interface TickerItem {
  label: string;
  color: string;
  icon: string;
  text: string;
  source?: string;
}

export interface TickerCache {
  news: { title: string; source: string | null }[];
  notes: { icon: string; text: string }[];
  fetched_at: string | null;
}

/** Headlines (fetched by the database every 30 minutes) and hand-entered notes. Null until the ticker SQL has been run. */
export async function fetchTickerCache(houseId: string): Promise<TickerCache | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('ticker_cache').select('news,notes,fetched_at').eq('house_id', houseId).maybeSingle();
  if (error) throw error;
  return data as TickerCache | null;
}

/** Active National Weather Service alerts for a point (US only; public domain, readable from the browser). */
export async function fetchAlerts(lat: number, lon: number, tz: string): Promise<string[]> {
  const res = await fetch(`https://api.weather.gov/alerts/active?point=${lat.toFixed(4)},${lon.toFixed(4)}`);
  if (!res.ok) throw new Error(`Alerts: ${res.status}`);
  const body = await res.json();
  const out: string[] = [];
  for (const f of body.features || []) {
    const p = f.properties || {};
    if (!p.event || p.status !== 'Actual') continue;
    const end = p.ends || p.expires;
    const until = end
      ? ` until ${new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(end))}`
      : '';
    const text = `${p.event}${until}`;
    if (out.indexOf(text) < 0) out.push(text);
  }
  return out;
}

/** Headlines about the house itself. */
export function houseNews(t: Tables, tz: string, now: Date): { icon: string; text: string }[] {
  const out: { icon: string; text: string }[] = [];
  const today = todayStr(tz, now);
  const name = (id: string) => (t.person.find((p) => p.id === id) || { name: 'Someone' }).name;

  const pickup = pickupReminder(tz, now);
  if (pickup) out.push({ icon: '🏠', text: pickup.text });

  const dinner = t.dinner_pick.find((d) => d.date === today);
  if (dinner) out.push({ icon: '🍽️', text: `Tonight's dinner: ${dinner.meal}` });

  const state = choreState(t.chore_done, tz, now);
  const weekly = t.chore.filter((c) => c.frequency === 'weekly');
  const left = weekly.filter((c) => !state.doneRow(c));
  if (weekly.length && !left.length) out.push({ icon: '🧽', text: "All of this week's chores are done" });
  for (const p of t.person) {
    const mine = left.filter((c) => c.assignee_id === p.id);
    if (mine.length) out.push({ icon: '🧽', text: `${p.name} has ${mine.length} chore${mine.length === 1 ? '' : 's'} left this week: ${mine.map((c) => c.name).join(', ')}` });
  }

  for (const d of settle(balances(t.expense, t.person.map((p) => p.id))).slice(0, 4)) {
    out.push({ icon: '💸', text: `${name(d.from)} still owes ${name(d.to)} ${fmtMoney(d.cents)}` });
  }
  for (const o of upcoming(t.event, today, 14).slice(0, 3)) {
    out.push({ icon: o.event.kind === 'birthday' ? '🎂' : '📅', text: `${eventLabel(o.event)}: ${relativeDays(o.days).toLowerCase()}` });
  }
  return out;
}
