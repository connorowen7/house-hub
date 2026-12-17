import { periodKey } from './dates';
import type { Chore, ChoreDone, Frequency, Person } from './types';

export interface ChoreState {
  keys: Record<Frequency, string>;
  doneRow: (c: Chore) => ChoreDone | undefined;
}

/** "Done" means a chore_done row for the chore's current period, so ticks reset by themselves. */
export function choreState(done: ChoreDone[], tz: string, now?: Date): ChoreState {
  const keys = { weekly: periodKey('weekly', tz, now), monthly: periodKey('monthly', tz, now) };
  const map: Record<string, ChoreDone> = {};
  for (const d of done) map[`${d.chore_id}|${d.period_key}`] = d;
  return { keys, doneRow: (c) => map[`${c.id}|${keys[c.frequency]}`] };
}

export interface ChoreGroup {
  person: Person | null;
  chores: Chore[];
}

/** Chores grouped by assignee (in housemate order), unassigned last. */
export function groupByPerson(chores: Chore[], people: Person[]): ChoreGroup[] {
  const groups: ChoreGroup[] = people.map((p) => ({ person: p, chores: chores.filter((c) => c.assignee_id === p.id) }));
  const known = new Set(people.map((p) => p.id));
  groups.push({ person: null, chores: chores.filter((c) => !c.assignee_id || !known.has(c.assignee_id)) });
  return groups.filter((g) => g.chores.length > 0);
}

export const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
