import { describe, expect, it } from 'vitest';
import { isoWeekKey, monthKey, nextOccurrence, periodKey } from './dates';
import { balances, parseMoney, settle, shares } from './money';
import type { Expense, HouseEvent } from './types';

const exp = (paid_by: string, amount_cents: number, split_between: string[], kind: Expense['kind'] = 'expense'): Expense => ({
  id: Math.random().toString(), house_id: 'h', description: 'x', amount_cents, paid_by, split_between, date: '2026-12-16', kind, created_at: '',
});

describe('money', () => {
  it('splits leftover cents to the first people', () => {
    expect(shares(1000, ['a', 'b', 'c'])).toEqual({ a: 334, b: 333, c: 333 });
  });

  it('$30 split 3 ways: each non-payer owes $10, and Mark paid zeroes it', () => {
    const ids = ['a', 'b', 'c'];
    const list = [exp('a', 3000, ids)];
    const debts = settle(balances(list, ids));
    expect(debts).toEqual([
      { from: 'b', to: 'a', cents: 1000 },
      { from: 'c', to: 'a', cents: 1000 },
    ].sort((x, y) => (x.from < y.from ? -1 : 1)) as any);
    for (const d of debts) list.push(exp(d.from, d.cents, [d.to], 'settle_up'));
    const after = balances(list, ids);
    expect(Object.values(after).every((v) => v === 0)).toBe(true);
    expect(settle(after)).toEqual([]);
  });

  it('parses money input', () => {
    expect(parseMoney('$12.5')).toBe(1250);
    expect(parseMoney('0')).toBe(null);
    expect(parseMoney('abc')).toBe(null);
    expect(parseMoney('1,200')).toBe(120000);
  });
});

describe('periods', () => {
  it('ISO weeks start Monday', () => {
    expect(isoWeekKey(2026, 12, 13)).toBe('2026-W50'); // Sunday
    expect(isoWeekKey(2026, 12, 14)).toBe('2026-W51'); // Monday
    expect(isoWeekKey(2027, 1, 1)).toBe('2026-W53');
    expect(isoWeekKey(2024, 12, 30)).toBe('2025-W01');
  });

  it('weekly key changes on Monday and monthly on the 1st (house time zone)', () => {
    const tz = 'Australia/Brisbane'; // UTC+10, no DST
    expect(periodKey('weekly', tz, new Date('2026-12-20T13:59:00Z'))).toBe('2026-W51'); // Sun 23:59
    expect(periodKey('weekly', tz, new Date('2026-12-20T14:00:00Z'))).toBe('2026-W52'); // Mon 00:00
    expect(periodKey('monthly', tz, new Date('2026-12-31T13:59:00Z'))).toBe('2026-12');
    expect(periodKey('monthly', tz, new Date('2026-12-31T14:00:00Z'))).toBe(monthKey(2027, 1));
  });
});

describe('dates', () => {
  const ev = (date: string, kind: HouseEvent['kind'], has_year = true): HouseEvent => ({
    id: '1', house_id: 'h', title: 't', date, kind, repeats_yearly: kind === 'birthday', has_year, notes: null, created_at: '',
  });

  it('birthdays repeat yearly with an age', () => {
    expect(nextOccurrence(ev('1999-12-20', 'birthday'), '2026-12-16')).toMatchObject({ date: '2026-12-20', days: 4, turns: 27 });
    expect(nextOccurrence(ev('1999-01-02', 'birthday'), '2026-12-16')).toMatchObject({ date: '2027-01-02', days: 17, turns: 28 });
    expect(nextOccurrence(ev('2000-12-16', 'birthday', false), '2026-12-16')).toMatchObject({ days: 0, turns: null });
  });

  it('past one-off events disappear', () => {
    expect(nextOccurrence(ev('2026-12-01', 'event'), '2026-12-16')).toBeNull();
  });
});
