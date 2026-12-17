import { useState } from 'react';
import { shortDate, todayStr } from '../lib/dates';
import { balances, fmtMoney, parseMoney, settle, shares } from '../lib/money';
import { useHouse } from '../lib/store';
import type { Expense } from '../lib/types';
import { cx } from '../lib/util';
import { useMe } from './MobileApp';
import { Button, Card, Empty, Field, IconButton, Input, PageTitle, PersonDot, Select, Sheet, useToast } from './ui';

export default function Money() {
  const { t, tz, insert, remove, restore } = useHouse();
  const { me } = useMe();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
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
            onSave={async (e) => {
              await insert('expense', e);
              setAdding(false);
              toast('Expense added');
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

function ExpenseForm({ onSave }: { onSave: (e: Partial<Expense>) => void }) {
  const { t, tz } = useHouse();
  const { me } = useMe();
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [paidBy, setPaidBy] = useState(me.id);
  const [split, setSplit] = useState<string[]>(t.person.map((p) => p.id));
  const [date, setDate] = useState(todayStr(tz));
  const cents = parseMoney(amount);
  const valid = description.trim() && cents && split.length > 0;
  const each = cents && split.length ? shares(cents, split) : {};

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        // keep housemate order so leftover cents go to the same people every time
        const ordered = t.person.map((p) => p.id).filter((id) => split.indexOf(id) >= 0);
        onSave({ description: description.trim(), amount_cents: cents!, paid_by: paidBy, split_between: ordered, date, kind: 'expense' });
      }}
    >
      <Field label="What for">
        <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Groceries, internet, pizza…" autoFocus />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount">
          <Input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="$0.00" inputMode="decimal" />
        </Field>
        <Field label="Date">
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
      <Button type="submit" className="w-full" disabled={!valid}>Add expense</Button>
    </form>
  );
}
