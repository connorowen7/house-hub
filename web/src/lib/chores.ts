import { daysBetween, isoWeekKey, monthKey, parseYmd, todayStr, ymd } from './dates';
import type { Chore, ChoreDone, Person } from './types';

// 'anytime' chores have no due day: they can be done whenever in their week or month.
export type ChoreStatus = 'overdue' | 'today' | 'anytime' | 'done' | 'upcoming';

/** A chore's current turn: the one that's due, or the next one coming up. */
export interface ChoreView {
  chore: Chore;
  id: string;
  name: string;
  assigneeId: string | null;
  status: ChoreStatus;
  key: string; // the chore_done period this turn belongs to
  due: string | null; // for an upcoming 'anytime' chore, the day its week or month starts
  doneRow?: ChoreDone;
}

const EPOCH = '1970-01-05'; // a Monday
export const LAST_DAY = 7; // due_day for "the last day of the month"

const addDays = (date: string, n: number) => {
  const { y, m, d } = parseYmd(date);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return ymd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
};

/** Weeks (Monday to Sunday) and months as plain numbers, so they can be counted. */
function periodOf(c: Chore, date: string): number {
  if (c.frequency === 'weekly') return Math.floor(daysBetween(EPOCH, date) / 7);
  const { y, m } = parseYmd(date);
  return y * 12 + m - 1;
}

const periodStart = (c: Chore, p: number) => (c.frequency === 'weekly' ? addDays(EPOCH, p * 7) : ymd(Math.floor(p / 12), (p % 12) + 1, 1));

function keyOf(c: Chore, p: number): string {
  const { y, m, d } = parseYmd(periodStart(c, p));
  return c.frequency === 'weekly' ? isoWeekKey(y, m, d) : monthKey(y, m);
}

function dueIn(c: Chore, p: number): string {
  const start = periodStart(c, p);
  const day = c.due_day!;
  if (day === LAST_DAY) return addDays(periodStart(c, p + 1), -1);
  if (c.frequency === 'weekly') return addDays(start, (day + 6) % 7);
  const { y, m, d } = parseYmd(start);
  const first = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addDays(start, ((day - first + 7) % 7) + 7 * ((c.due_week || 1) - 1));
}

const startOf = (c: Chore) => c.starts_on || null;
const hasDay = (c: Chore) => c.due_day !== null && c.due_day !== undefined;

/** Does this chore happen in period p? */
function happens(c: Chore, p: number): boolean {
  const start = startOf(c);
  if (!start) return true;
  const n = p - periodOf(c, start);
  return n >= 0 && n % (c.every || 1) === 0;
}

function assigneeIn(c: Chore, p: number, people: Person[]): string | null {
  const turns = (c.turns || []).filter((id) => people.some((x) => x.id === id));
  if (!turns.length) return c.assignee_id;
  const start = startOf(c);
  const n = Math.floor((start ? p - periodOf(c, start) : p) / (c.every || 1));
  return turns[((n % turns.length) + turns.length) % turns.length];
}

export function choreView(c: Chore, done: ChoreDone[], people: Person[], today: string): ChoreView {
  const now = periodOf(c, today);
  const start = startOf(c);
  const row = (key: string) => done.find((d) => d.chore_id === c.id && d.period_key === key);
  const view = (p: number, status: ChoreStatus, due: string | null): ChoreView => {
    const key = keyOf(c, p);
    return { chore: c, id: c.id, name: c.name, assigneeId: assigneeIn(c, p, people), status, key, due, doneRow: row(key) };
  };
  const upcoming = (ok: (p: number) => boolean) => {
    let p = Math.max(now, start ? periodOf(c, start) : now);
    while (!happens(c, p) || !ok(p)) p++;
    const v = view(p, 'upcoming', hasDay(c) ? dueIn(c, p) : periodStart(c, p));
    return v.doneRow ? { ...v, status: 'done' as const } : v; // ticked early
  };

  if (!hasDay(c)) {
    if (!happens(c, now)) return upcoming(() => true);
    const v = view(now, 'anytime', null);
    return v.doneRow ? { ...v, status: 'done' } : v;
  }

  // The latest due date so far stays up until it's done or the next one is due, even into a new week or month.
  for (let p = now; p >= now - (c.every || 1); p--) {
    if (!happens(c, p)) continue;
    const due = dueIn(c, p);
    if (due > today) continue;
    if (start && due < start) break;
    if (!start && p < now) break; // never had a start date: don't dig up old weeks
    const v = view(p, due === today ? 'today' : 'overdue', due);
    if (!v.doneRow) return v;
    if (due === today) return { ...v, status: 'done' };
    break;
  }
  return upcoming((p) => dueIn(c, p) > today && (!start || dueIn(c, p) >= start));
}

const ORDER: ChoreStatus[] = ['overdue', 'today', 'anytime', 'upcoming', 'done'];

export function choreViews(chores: Chore[], done: ChoreDone[], people: Person[], tz: string, now?: Date): ChoreView[] {
  const today = todayStr(tz, now);
  return chores
    .map((c) => choreView(c, done, people, today))
    .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || (a.due || '').localeCompare(b.due || '') || byName(a, b));
}

/**
 * Monthly chores only show on their own weekday (Sunday if they don't have one), so they don't hang around all week.
 * A missed one comes back on that day the next week. Last-day-of-the-month ones stay up until they're done.
 */
function showsOn(c: Chore, today: string): boolean {
  if (c.frequency !== 'monthly' || c.due_day === LAST_DAY) return true;
  const { y, m, d } = parseYmd(today);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === (c.due_day ?? 0);
}

/** Splits chores into what's due now, what can be done any time this week or month, and what's still to come or not showing today. */
export function choreSections(views: ChoreView[], today: string) {
  const anytime = (v: ChoreView) => v.due === null;
  const dueNow = (v: ChoreView) => v.status === 'overdue' || v.status === 'today' || (v.status === 'done' && v.due === today);
  const showing = views.filter((v) => showsOn(v.chore, today));
  const isUpcoming = (v: ChoreView) => !showsOn(v.chore, today) || (!anytime(v) && !dueNow(v));
  return {
    due: showing.filter((v) => !anytime(v) && dueNow(v)),
    week: showing.filter((v) => anytime(v) && v.chore.frequency === 'weekly'),
    month: showing.filter((v) => anytime(v) && v.chore.frequency === 'monthly'),
    upcoming: views.filter(isUpcoming).sort((a, b) => (a.due || '').localeCompare(b.due || '') || byName(a, b)),
  };
}

/** Whose turn it is now, first in line, for editing. */
export function turnsFrom(c: Chore, people: Person[], today: string): string[] {
  const turns = (c.turns || []).filter((id) => people.some((x) => x.id === id));
  const i = turns.indexOf(choreView(c, [], people, today).assigneeId || '');
  return i > 0 ? [...turns.slice(i), ...turns.slice(0, i)] : turns;
}

export interface ChoreGroup {
  person: Person | null;
  chores: ChoreView[];
}

/** Chores grouped by whose turn it is (in housemate order), unassigned last. */
export function groupByPerson(chores: ChoreView[], people: Person[]): ChoreGroup[] {
  const groups: ChoreGroup[] = people.map((p) => ({ person: p, chores: chores.filter((c) => c.assigneeId === p.id) }));
  const known = new Set(people.map((p) => p.id));
  groups.push({ person: null, chores: chores.filter((c) => !c.assigneeId || !known.has(c.assigneeId)) });
  return groups.filter((g) => g.chores.length > 0);
}

export const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
