import type { Expense } from './types';

/** Even split in integer cents; leftover cents go to the first people so the total always matches. */
export function shares(amountCents: number, split: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  if (split.length === 0) return out;
  const base = Math.floor(amountCents / split.length);
  let left = amountCents - base * split.length;
  for (const id of split) {
    out[id] = (out[id] || 0) + base + (left > 0 ? 1 : 0);
    if (left > 0) left--;
  }
  return out;
}

/** Balance per person = what they paid − their share. Positive = owed money. */
export function balances(expenses: Expense[], personIds: string[]): Record<string, number> {
  const bal: Record<string, number> = {};
  for (const id of personIds) bal[id] = 0;
  for (const e of expenses) {
    bal[e.paid_by] = (bal[e.paid_by] || 0) + e.amount_cents;
    const s = shares(e.amount_cents, e.split_between);
    for (const id in s) bal[id] = (bal[id] || 0) - s[id];
  }
  return bal;
}

export interface Debt {
  from: string;
  to: string;
  cents: number;
}

/** Greedy settle-up: the largest debtor pays the largest creditor until everyone is square. */
export function settle(bal: Record<string, number>): Debt[] {
  const debtors = Object.keys(bal).filter((k) => bal[k] < 0).map((k) => ({ id: k, amt: -bal[k] }));
  const creditors = Object.keys(bal).filter((k) => bal[k] > 0).map((k) => ({ id: k, amt: bal[k] }));
  const out: Debt[] = [];
  while (debtors.length && creditors.length) {
    debtors.sort((a, b) => b.amt - a.amt);
    creditors.sort((a, b) => b.amt - a.amt);
    const d = debtors[0];
    const c = creditors[0];
    const pay = Math.min(d.amt, c.amt);
    if (pay > 0) out.push({ from: d.id, to: c.id, cents: pay });
    d.amt -= pay;
    c.amt -= pay;
    if (d.amt === 0) debtors.shift();
    if (c.amt === 0) creditors.shift();
  }
  return out;
}

export function fmtMoney(cents: number, signed = false): string {
  const abs = Math.abs(cents);
  const str = `$${Math.floor(abs / 100).toLocaleString('en-US')}.${String(abs % 100).padStart(2, '0')}`;
  if (cents < 0) return `-${str}`;
  return signed && cents > 0 ? `+${str}` : str;
}

/** Parse '12', '12.5', '$12.50' into cents; null if invalid or not positive. */
export function parseMoney(input: string): number | null {
  const clean = input.replace(/[$,\s]/g, '');
  if (!/^\d*(\.\d{0,2})?$/.test(clean) || clean === '' || clean === '.') return null;
  const cents = Math.round(parseFloat(clean) * 100);
  return cents > 0 ? cents : null;
}
