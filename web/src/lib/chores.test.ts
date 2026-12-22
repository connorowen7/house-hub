import { describe, expect, it } from 'vitest';
import { choreSections, choreView, choreViews, turnsFrom } from './chores';
import type { Chore, ChoreDone, Person } from './types';

const people = ['A', 'C', 'M'].map((id) => ({ id, name: id, house_id: 'h', color: '#000000', avatar_url: null, created_at: '' })) as Person[];
const chore = (x: Partial<Chore>): Chore => ({ id: 'x', house_id: 'h', name: 'x', frequency: 'weekly', assignee_id: null, notes: null, created_at: '', ...x });
const tick = (key: string): ChoreDone => ({ id: key, house_id: 'h', chore_id: 'x', period_key: key, done_by: null, done_at: '' });
const see = (c: Chore, today: string, done: ChoreDone[] = []) => {
  const v = choreView(c, done, people, today);
  return [v.status, v.assigneeId, v.due, v.key];
};

describe('chores', () => {
  // 2026-12-18 is a Friday; weeks run Monday to Sunday.
  const kitchen = chore({ turns: ['C', 'A', 'M'], due_day: 0, starts_on: '2026-12-18' });

  it('takes turns every week', () => {
    expect(see(kitchen, '2026-12-18')).toEqual(['upcoming', 'C', '2026-12-20', '2026-W51']);
    expect(see(kitchen, '2026-12-20')).toEqual(['today', 'C', '2026-12-20', '2026-W51']);
    const all = ['2026-W51', '2026-W52', '2026-W53'].map(tick);
    expect(see(kitchen, '2026-12-27', all.slice(0, 1))[1]).toBe('A');
    expect(see(kitchen, '2027-01-03', all.slice(0, 2))).toEqual(['today', 'M', '2027-01-03', '2026-W53']);
    expect(see(kitchen, '2027-01-10', all)).toEqual(['today', 'C', '2027-01-10', '2027-W01']);
  });
  it('keeps a missed chore up, still on the same person, until done or due again', () => {
    expect(see(kitchen, '2026-12-21')).toEqual(['overdue', 'C', '2026-12-20', '2026-W51']);
    expect(see(kitchen, '2026-12-26')[0]).toBe('overdue');
    expect(see(kitchen, '2026-12-27')).toEqual(['today', 'A', '2026-12-27', '2026-W52']);
    expect(see(kitchen, '2026-12-21', [tick('2026-W51')])).toEqual(['upcoming', 'A', '2026-12-27', '2026-W52']);
    expect(see(kitchen, '2026-12-20', [tick('2026-W51')])[0]).toBe('done');
  });
  it('splits the bathroom between two people, swapping each week', () => {
    const a = chore({ turns: ['C', 'A'], due_day: 0, starts_on: '2026-12-18' });
    const b = chore({ turns: ['A', 'C'], due_day: 0, starts_on: '2026-12-18' });
    for (const [day, x, y] of [['2026-12-20', 'C', 'A'], ['2026-12-27', 'A', 'C'], ['2027-01-03', 'C', 'A']]) {
      expect([see(a, day)[1], see(b, day)[1]]).toEqual([x, y]);
    }
  });
  it('is never overdue from before it started', () => {
    expect(see(chore({ due_day: 2, starts_on: '2026-12-18' }), '2026-12-18')).toEqual(['upcoming', null, '2026-12-22', '2026-W52']);
    expect(see(chore({ due_day: 2 }), '2026-12-21')).toEqual(['upcoming', null, '2026-12-22', '2026-W52']);
  });
  it('handles set Sundays and every few months', () => {
    const oven = chore({ frequency: 'monthly', assignee_id: 'C', due_day: 0, due_week: 2, starts_on: '2026-12-18' });
    expect(see(oven, '2026-12-18')).toEqual(['upcoming', 'C', '2027-01-10', '2027-01']);
    expect(see(oven, '2027-02-01')).toEqual(['overdue', 'C', '2027-01-10', '2027-01']);
    const fans = chore({ frequency: 'monthly', turns: ['A', 'C', 'M'], every: 3, due_day: 0, due_week: 3, starts_on: '2027-01-01' });
    expect(see(fans, '2026-12-18')).toEqual(['upcoming', 'A', '2027-01-17', '2027-01']);
    expect(see(fans, '2027-01-18', [tick('2027-01')])).toEqual(['upcoming', 'C', '2027-04-18', '2027-04']);
    expect(see(fans, '2027-03-30')).toEqual(['overdue', 'A', '2027-01-17', '2027-01']);
  });
  it('leaves chores without a due day as they were', () => {
    const c = chore({ assignee_id: 'M' });
    expect(see(c, '2026-12-20')).toEqual(['anytime', 'M', null, '2026-W51']);
    expect(see(c, '2026-12-20', [tick('2026-W51')])[0]).toBe('done');
    expect(see(c, '2026-12-21', [tick('2026-W51')])[0]).toBe('anytime');
  });
  it('skips housemates who have moved out', () => {
    expect(see(chore({ turns: ['gone', 'M'], due_day: 0, starts_on: '2026-12-18' }), '2026-12-20')[1]).toBe('M');
  });
  it('shows only what is due in the due section, and puts whoever is up first when editing', () => {
    const views = choreViews([kitchen, chore({ id: 'y', name: 'y' })], [], people, 'America/New_York', new Date('2026-12-18T17:00:00Z'));
    const s = choreSections(views, '2026-12-18');
    expect([s.due.length, s.week.length, s.month.length, s.upcoming.length]).toEqual([0, 1, 0, 1]);
    expect(turnsFrom(kitchen, people, '2026-12-27')).toEqual(['A', 'M', 'C']);
  });
  it('can be due on the last day of the month', () => {
    const c = chore({ frequency: 'monthly', assignee_id: 'M', due_day: 7, starts_on: '2026-12-19' });
    expect(see(c, '2026-12-30')).toEqual(['upcoming', 'M', '2026-12-31', '2026-12']);
    expect(see(c, '2026-12-31')[0]).toBe('today');
    expect(see(c, '2027-01-02')).toEqual(['overdue', 'M', '2026-12-31', '2026-12']);
    expect(see(c, '2027-01-02', [tick('2026-12')])).toEqual(['upcoming', 'M', '2027-01-31', '2027-01']);
    expect(see(c, '2027-02-28', [tick('2027-01')])).toEqual(['today', 'M', '2027-02-28', '2027-02']);
    expect(choreSections(choreViews([c], [], people, 'America/New_York', new Date('2027-01-02T17:00:00Z')), '2027-01-02').due.length).toBe(1);
  });
  it('shows monthly chores only on their day, and brings a missed one back the next week', () => {
    const fans = chore({ id: 'f', name: 'fans', frequency: 'monthly', due_day: 0, due_week: 3, starts_on: '2026-12-20' });
    const oven = chore({ id: 'o', name: 'oven', frequency: 'monthly' }); // no day of its own: Sundays
    const on = (today: string) => {
      const s = choreSections(choreViews([fans, oven], [], people, 'America/New_York', new Date(`${today}T17:00:00Z`)), today);
      return [s.due, s.month, s.upcoming].map((l) => l.map((v) => v.name).join());
    };
    expect(on('2026-12-19')).toEqual(['', '', 'oven,fans']);
    expect(on('2026-12-20')).toEqual(['fans', 'oven', '']);
    expect(on('2026-12-21')).toEqual(['', '', 'oven,fans']);
    expect(on('2026-12-27')).toEqual(['fans', 'oven', '']);
  });
});
