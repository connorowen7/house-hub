// What the TV's news ticker says, and where it comes from.
import { choreSections, choreViews, type ChoreView } from './chores';
import { eventLabel, relativeDays, todayStr, upcoming } from './dates';
import { balances, fmtMoney, settle } from './money';
import { supabase } from './supabase';
import type { Announcement, Tables } from './types';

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
export function houseNews(t: Tables, tz: string, now: Date, pickup: Announcement | null = null): { icon: string; text: string }[] {
  const out: { icon: string; text: string }[] = [];
  const today = todayStr(tz, now);
  const name = (id: string) => (t.person.find((p) => p.id === id) || { name: 'Someone' }).name;

  if (pickup) out.push({ icon: '🏠', text: pickup.text });

  const dinner = t.dinner_pick.find((d) => d.date === today);
  if (dinner) out.push({ icon: '🍽️', text: `Tonight's dinner: ${dinner.meal}` });

  const chores = choreSections(choreViews(t.chore, t.chore_done, t.person, tz, now), today);
  const names = (list: ChoreView[]) => list.map((c) => c.name).join(', ');
  const all = [...chores.due, ...chores.week];
  if (all.length && all.every((c) => c.doneRow)) out.push({ icon: '✅', text: chores.week.length ? "All of this week's chores are done" : "All of today's chores are done" });
  for (const p of t.person) {
    const mine = (list: ChoreView[]) => list.filter((c) => c.assigneeId === p.id && !c.doneRow);
    const due = mine(chores.due);
    const week = mine(chores.week);
    if (due.length) out.push({ icon: '✅', text: `${p.name} is up today: ${names(due)}` });
    if (week.length) out.push({ icon: '✅', text: `${p.name} has ${week.length} chore${week.length === 1 ? '' : 's'} left this week: ${names(week)}` });
  }

  for (const d of settle(balances(t.expense, t.person.map((p) => p.id))).slice(0, 4)) {
    out.push({ icon: '💸', text: `${name(d.from)} still owes ${name(d.to)} ${fmtMoney(d.cents)}` });
  }
  for (const o of upcoming(t.event, today, 14).slice(0, 3)) {
    out.push({ icon: o.event.kind === 'birthday' ? '🎂' : '📅', text: `${eventLabel(o.event)}: ${relativeDays(o.days).toLowerCase()}` });
  }
  return out;
}
