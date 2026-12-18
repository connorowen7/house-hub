import { describe, expect, it } from 'vitest';
import { makeDemo } from './demo';
import { applyRecurring, nextMonthly } from './recurring';

describe('recurring expenses', () => {
  it('finds the same day next month, using the last day of short months', () => {
    expect(nextMonthly('2026-12-15', 15)).toBe('2027-01-15');
    expect(nextMonthly('2027-01-31', 31)).toBe('2027-02-28');
    expect(nextMonthly('2027-02-28', 31)).toBe('2027-03-31'); // back to the 31st
  });
  it('posts each due month once', () => {
    const t = makeDemo().t;
    const r = { ...t.recurring_expense[0], day_of_month: 5, next_date: '2026-10-05' };
    const start = { ...t, expense: [], recurring_expense: [r] };
    expect(applyRecurring(start, '2026-10-04')).toBe(start);
    const after = applyRecurring(start, '2026-12-18');
    expect(after.expense.map((e) => e.date)).toEqual(['2026-10-05', '2026-11-05', '2026-12-05']);
    expect(after.recurring_expense[0].next_date).toBe('2027-01-05');
    expect(applyRecurring(after, '2026-12-18')).toBe(after);
  });
});
