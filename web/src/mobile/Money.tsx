import { useState } from 'react';
import { shortDate, todayStr } from '../lib/dates';
import { balances, fmtMoney, parseMoney, settle, shares } from '../lib/money';
import { useHouse } from '../lib/store';
import { nextMonthly } from '../lib/recurring';
import type { Expense, RecurringExpense } from '../lib/types';
import { cx } from '../lib/util';
import { useMe } from './MobileApp';
import { Button, Card, Empty, Field, IconButton, Input, PageTitle, PersonDot, Select, Sheet, useToast } from './ui';

export default function Money() {
  const { t, tz, insert, update, remove, restore } = useHouse();
  const { me } = useMe();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<RecurringExpense | null>(null);
  const [limit, setLimit] = useState(25);

  const people = t.person;
  const name = (id: string) => people.find((p) => p.id === id)?.name || 'Someone';
  const person = (id: string) => people.find((p) => p.id === id);
  const bal = balances(t.expense, people.map((p) => p.id));
  const debts = settle(bal);
  const history = t.expense.slice().sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));

  const markPaid = async (from: string, to: string, cents: number) => {
    if (!confirm(`Record that ${name(from)} paid ${name(to)} ${fmtMoney(cents)}?`)) return;
    await insert('expense', { description: 'Settled up', amount_cents: cents, paid_by: from, split_between: [to], date: todayStr(tz), kind: 'settle_up' });
    toast(`${name(from)} → ${name(to)} ${fmtMoney(cents)} recorded ✅`);
  };

  const del = async (e: Expense) => {
    const snap = await remove('expense', [e.id]);
    toast(`Deleted "${e.description}"`, { undo: () => restore(snap) });
  };

  const recurring = t.recurring_expense.slice().sort((a, b) => a.next_date.localeCompare(b.next_date));
  const dayOf = (date: string) => Number(date.slice(8));

  const stop = async (r: RecurringExpense) => {
    const snap = await remove('recurring_expense', [r.id]);
    setEditing(null);
    toast(`"${r.description}" won't repeat any more`, { undo: () => restore(snap) });
  };

  return (
    <div className="space-y-4">
      <PageTitle action={<Button onClick={() => setAdding(true)}>+ Expense</Button>}>Money</PageTitle>

      <div className="flex flex-wrap gap-2">
        {people.map((p) => {
          const b = bal[p.id] || 0;
          return (
            <div key={p.id} className="flex items-center gap-2 rounded-full bg-white py-1.5 pl-1.5 pr-3 shadow-sm ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
              <PersonDot person={p} size={28} />
              <span className="font-bold">{p.name}</span>
              <span className={cx('font-extrabold', b > 0 ? 'text-emerald-600' : b < 0 ? 'text-red-600' : 'text-slate-400')}>
                {b === 0 ? 'square' : fmtMoney(b, true)}
              </span>
            </div>
          );
        })}
      </div>

      <Card title="Who owes whom">
        {debts.length === 0 ? (
          <Empty>Everyone's square 🎉</Empty>
        ) : (
          <ul className="space-y-2">
            {debts.map((d) => (
              <li key={`${d.from}-${d.to}`} className={cx('flex items-center gap-3 rounded-2xl p-3', d.from === me.id || d.to === me.id ? 'bg-orange-50 dark:bg-slate-700' : 'bg-slate-50 dark:bg-slate-900')}>
                <PersonDot person={person(d.from)} size={32} />
                <div className="min-w-0 flex-1">
                  <span className="font-bold">{name(d.from)}</span> owes <span className="font-bold">{name(d.to)}</span>
                  <div className="font-display text-xl font-semibold">{fmtMoney(d.cents)}</div>
                </div>
                <Button variant="soft" className="text-sm" onClick={() => markPaid(d.from, d.to, d.cents)}>Mark paid</Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="🔁 Every month">
        {recurring.length === 0 ? (
          <Empty>Nothing repeats yet. Add an expense and tick “Repeat every month”.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-700">
            {recurring.map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-2.5">
                <PersonDot person={person(r.paid_by)} size={32} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{r.description}</div>
                  <div className="text-xs text-slate-500">Next {shortDate(r.next_date)} · {name(r.paid_by)} pays · split {r.split_between.length} ways</div>
                </div>
                <span className="font-extrabold">{fmtMoney(r.amount_cents)}</span>
                <Button variant="ghost" className="text-sm" onClick={() => setEditing(r)}>Edit</Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="History">
        {history.length === 0 ? (
          <Empty>No expenses yet.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-700">
            {history.slice(0, limit).map((e) => {
              const myShare = shares(e.amount_cents, e.split_between)[me.id] || 0;
              return (
                <li key={e.id} className="flex items-center gap-3 py-2.5">
                  <PersonDot person={person(e.paid_by)} size={32} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">
                      {e.kind === 'settle_up' ? `💸 ${name(e.paid_by)} paid ${name(e.split_between[0])}` : e.description}
                    </div>
                    <div className="text-xs text-slate-500">
                      {shortDate(e.date)} · {e.kind === 'settle_up' ? 'settle up' : `${name(e.paid_by)} paid · split ${e.split_between.length} ways`}
                      {e.kind === 'expense' && myShare > 0 && e.paid_by !== me.id && ` · your share ${fmtMoney(myShare)}`}
                    </div>
                  </div>
                  <span className="font-extrabold">{fmtMoney(e.amount_cents)}</span>
                  <IconButton label={`Delete ${e.description}`} onClick={() => del(e)}>🗑</IconButton>
                </li>
              );
            })}
          </ul>
        )}
        {history.length > limit && (
          <Button variant="ghost" className="mt-2 w-full" onClick={() => setLimit(limit + 50)}>Show more</Button>
        )}
      </Card>

      <Sheet open={adding} onClose={() => setAdding(false)} title="Add expense">
        {adding && (
          <ExpenseForm
            onSave={async ({ repeat, ...e }) => {
              // Repeat first: if it fails, nothing was added and trying again is safe.
              if (repeat) {
                const { date, ...rest } = e;
                await insert('recurring_expense', { ...rest, day_of_month: dayOf(date), next_date: nextMonthly(date, dayOf(date)) });
              }
              await insert('expense', { ...e, kind: 'expense' });
              setAdding(false);
              toast(repeat ? 'Expense added. It will repeat every month.' : 'Expense added');
            }}
          />
        )}
      </Sheet>

      <Sheet open={!!editing} onClose={() => setEditing(null)} title="Edit monthly expense">
        {editing && (
          <>
            <ExpenseForm
              key={editing.id}
              initial={editing}
              onSave={async ({ repeat, date, ...e }) => {
                void repeat;
                // Keep "the 31st" when the next date is only earlier because that month is short.
                const day = date === editing.next_date ? editing.day_of_month : dayOf(date);
                await update('recurring_expense', editing.id, { ...e, day_of_month: day, next_date: date });
                setEditing(null);
                toast('Saved. Past expenses stay as they were.');
              }}
            />
            <Button variant="ghost" className="mt-2 w-full" onClick={() => stop(editing)}>Stop repeating</Button>
          </>
        )}
      </Sheet>
    </div>
  );
}

type ExpenseDraft = Pick<Expense, 'description' | 'amount_cents' | 'paid_by' | 'split_between' | 'date'> & { repeat: boolean };

/** Adds an expense, or edits a monthly one when `initial` is given. */
function ExpenseForm({ initial, onSave }: { initial?: RecurringExpense; onSave: (e: ExpenseDraft) => void }) {
  const { t, tz } = useHouse();
  const { me } = useMe();
  const [description, setDescription] = useState(initial ? initial.description : '');
  const [amount, setAmount] = useState(initial ? (initial.amount_cents / 100).toFixed(2) : '');
  const [repeat, setRepeat] = useState(false);
  const [paidBy, setPaidBy] = useState(initial ? initial.paid_by : me.id);
  const [split, setSplit] = useState<string[]>(initial ? initial.split_between : t.person.map((p) => p.id));
  const [date, setDate] = useState(initial ? initial.next_date : todayStr(tz));
  const cents = parseMoney(amount);
  const valid = description.trim() && cents && split.length > 0 && date;
  const each = cents && split.length ? shares(cents, split) : {};

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        // keep housemate order so leftover cents go to the same people every time
        const ordered = t.person.map((p) => p.id).filter((id) => split.indexOf(id) >= 0);
        onSave({ description: description.trim(), amount_cents: cents!, paid_by: paidBy, split_between: ordered, date, repeat });
      }}
    >
      <Field label="What for">
        <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Groceries, internet, pizza…" autoFocus />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount">
          <Input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="$0.00" inputMode="decimal" />
        </Field>
        <Field label={initial ? 'Next date' : 'Date'}>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
      <Field label="Paid by">
        <Select value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
          {t.person.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </Select>
      </Field>
      <fieldset>
        <legend className="mb-1 text-sm font-bold text-slate-600 dark:text-slate-300">Split between</legend>
        <div className="grid grid-cols-2 gap-2">
          {t.person.map((p) => {
            const on = split.indexOf(p.id) >= 0;
            return (
              <label key={p.id} className={cx('flex min-h-[48px] cursor-pointer items-center gap-2 rounded-2xl px-3 ring-2', on ? 'ring-orange-400' : 'ring-slate-200 dark:ring-slate-700')}>
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-orange-500"
                  checked={on}
                  onChange={() => setSplit(on ? split.filter((x) => x !== p.id) : [...split, p.id])}
                />
                <PersonDot person={p} size={22} />
                <span className="flex-1 font-semibold">{p.name}</span>
                {on && cents ? <span className="text-xs text-slate-500">{fmtMoney(each[p.id] || 0)}</span> : null}
              </label>
            );
          })}
        </div>
      </fieldset>
      {!initial && (
        <label className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-2xl bg-slate-50 px-3 py-2 dark:bg-slate-900">
          <input type="checkbox" className="h-5 w-5 accent-orange-500" checked={repeat} onChange={() => setRepeat(!repeat)} />
          <span>
            <span className="block font-semibold">🔁 Repeat every month</span>
            {repeat && date && <span className="block text-xs text-slate-500">Next one {shortDate(nextMonthly(date, Number(date.slice(8))))}</span>}
          </span>
        </label>
      )}
      <Button type="submit" className="w-full" disabled={!valid}>{initial ? 'Save' : 'Add expense'}</Button>
    </form>
  );
}
