// Monthly repeating expenses. In a real house the database posts them (see the recurring_expenses migration);
// applyRecurring does the same job for demo mode.
import { parseYmd, ymd } from './dates';
import type { Expense, RecurringExpense, Tables } from './types';
import { uid } from './util';

/** Same day next month; months too short for `day` use their last day. */
export function nextMonthly(date: string, day: number): string {
  const { y, m } = parseYmd(date);
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return ymd(ny, nm, Math.min(day, last));
}

/** Add every expense that has come due. Returns the same object when there's nothing to do. */
export function applyRecurring(t: Tables, today: string): Tables {
  const added: Expense[] = [];
  const recurring = t.recurring_expense.map((r): RecurringExpense => {
    if (r.next_date > today) return r;
    let due = r.next_date;
    while (due <= today) {
      added.push({
        id: uid(), house_id: r.house_id, description: r.description, amount_cents: r.amount_cents, paid_by: r.paid_by,
        split_between: r.split_between, date: due, kind: 'expense', created_at: new Date().toISOString(),
      });
      due = nextMonthly(due, r.day_of_month);
    }
    return { ...r, next_date: due };
  });
  return added.length ? { ...t, expense: [...t.expense, ...added], recurring_expense: recurring } : t;
}
