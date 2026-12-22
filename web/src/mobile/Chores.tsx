import { useState } from 'react';
import { choreSections, choreViews, LAST_DAY, turnsFrom, type ChoreView } from '../lib/chores';
import { daysBetween, prettyDate, todayStr } from '../lib/dates';
import { useHouse } from '../lib/store';
import type { Chore, Frequency, Person } from '../lib/types';
import { alpha, cx, onColor, shuffle } from '../lib/util';
import { useMe } from './MobileApp';
import { Button, Card, Empty, Field, IconButton, Input, PageTitle, PersonDot, Progress, Segmented, Select, Sheet, useToast } from './ui';

export default function Chores() {
  const { t, tz, insert, update, remove, restore } = useHouse();
  const { me } = useMe();
  const toast = useToast();
  const [filter, setFilter] = useState<'mine' | 'all'>('all');
  const [editing, setEditing] = useState<Chore | 'new' | null>(null);
  const [showLater, setShowLater] = useState(false);

  const people = t.person;
  const today = todayStr(tz);
  const views = choreViews(t.chore, t.chore_done, people, tz);
  const sections = choreSections(filter === 'mine' ? views.filter((v) => v.assigneeId === me.id) : views, today);
  const hasDueDays = views.some((v) => v.due);
  // Only the next week is listed unless asked, so the page stays short. Monthly chores wait for their day.
  const soon = sections.upcoming.filter((v) => v.chore.frequency === 'weekly' && daysBetween(today, v.due!) <= 7);
  const later = sections.upcoming.length - soon.length;
  const comingUp = showLater ? sections.upcoming : soon;
  const personById = (id: string | null) => people.find((p) => p.id === id) || null;

  const toggle = async (v: ChoreView) => {
    if (v.doneRow) {
      await remove('chore_done', [v.doneRow.id]);
      return;
    }
    const row = await insert('chore_done', { chore_id: v.id, period_key: v.key, done_by: me.id, done_at: new Date().toISOString() });
    // A late chore moves straight on to its next turn, so give a way back.
    if (v.status === 'overdue') toast(`${v.name} done ✅`, { undo: () => remove('chore_done', [row.id]) });
  };

  const shareOut = async () => {
    if (people.length === 0) return;
    if (!confirm('Share out all chores randomly and evenly between everyone? This replaces the current assignments. Chores that take turns stay as they are.')) return;
    for (const freq of ['weekly', 'monthly'] as Frequency[]) {
      const chores = shuffle(t.chore.filter((c) => c.frequency === freq && !c.turns?.length));
      const order = shuffle(people);
      await Promise.all(chores.map((c, i) => update('chore', c.id, { assignee_id: order[i % order.length].id })));
    }
    toast('Chores shared out fairly 🎲');
  };

  const del = async (c: Chore) => {
    setEditing(null);
    const snap = await remove('chore', [c.id]);
    toast(`Deleted "${c.name}"`, { undo: () => restore(snap) });
  };

  const section = (title: string, list: ChoreView[], empty?: string) => {
    if (!list.length && !empty) return null;
    const done = list.filter((v) => v.doneRow).length;
    const isUpcoming = list === comingUp;
    return (
      <Card
        title={title}
        action={!isUpcoming && list.length > 0 && <span className="text-sm font-bold text-slate-500">{done} of {list.length} done</span>}
      >
        {!isUpcoming && list.length > 0 && <Progress value={done} total={list.length} />}
        {list.length === 0 ? (
          <Empty>{empty}</Empty>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-700">
            {list.map((v) => {
              const c = v.chore;
              const row = v.doneRow;
              const assignee = personById(v.assigneeId);
              const details = [v.due && (v.status === 'overdue' ? `Was due ${prettyDate(v.due)}` : v.due === today ? '' : prettyDate(v.due)), c.notes].filter(Boolean).join(' · ');
              const tickColor = (assignee || personById(row?.done_by || null) || me).color;
              return (
                <li key={c.id} className="flex items-center gap-2 py-2">
                  <button
                    type="button"
                    onClick={() => toggle(v)}
                    aria-pressed={!!row}
                    aria-label={`${row ? 'Untick' : 'Tick'} ${c.name}`}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
                  >
                    <span
                      className="flex h-8 w-8 items-center justify-center rounded-full border-[3px] text-lg font-black transition-all"
                      style={{ borderColor: tickColor, background: row ? tickColor : alpha(tickColor, 0.08), color: onColor(tickColor) }}
                    >
                      {row ? '✓' : ''}
                    </span>
                  </button>
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditing(c)}>
                    <span className={cx('block font-semibold leading-tight', row && 'text-slate-400 line-through dark:text-slate-500')}>{c.name}</span>
                    {details && <span className={cx('block truncate text-sm', v.status === 'overdue' ? 'font-bold text-red-600 dark:text-red-400' : 'text-slate-500')}>{details}</span>}
                  </button>
                  {c.turns?.length ? (
                    <button type="button" className="shrink-0" title="Takes turns" onClick={() => setEditing(c)}>
                      <span className="sr-only">{assignee?.name || 'Anyone'}'s turn. Change turns for {c.name}</span>
                      <PersonDot person={assignee} size={32} />
                    </button>
                  ) : (
                    <label className="relative shrink-0" title="Assignee">
                      <span className="sr-only">Assign {c.name}</span>
                      <PersonDot person={assignee} size={32} />
                      <select
                        className="absolute inset-0 cursor-pointer opacity-0"
                        value={c.assignee_id || ''}
                        onChange={(e) => update('chore', c.id, { assignee_id: e.target.value || null })}
                      >
                        <option value="">Anyone</option>
                        {people.map((p) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                    </label>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    );
  };

  return (
    <div className="space-y-4">
      <PageTitle action={<Button onClick={() => setEditing('new')}>+ Add</Button>}>Chores</PageTitle>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented value={filter} onChange={setFilter} options={[{ value: 'mine', label: 'Mine' }, { value: 'all', label: 'Everyone' }]} />
        <Button variant="soft" onClick={shareOut} className="text-sm">🎲 Share out fairly</Button>
      </div>
      {(hasDueDays || views.length === 0) && section('Today', sections.due, views.length === 0 ? 'No chores yet.' : filter === 'mine' ? 'Nothing due from you today 🎉' : 'Nothing due today 🎉')}
      {section('Any time this week', sections.week)}
      {section('Any Sunday this month', sections.month)}
      {section(showLater ? 'Coming up' : 'Next 7 days', comingUp)}
      {later > 0 && (
        <Button variant="ghost" className="w-full text-sm" onClick={() => setShowLater(!showLater)}>
          {showLater ? 'Hide later chores' : `Show ${later} later ${later === 1 ? 'chore' : 'chores'}`}
        </Button>
      )}
      <p className="px-2 text-center text-xs text-slate-500">Monthly chores only show on their day. Missed chores keep coming back until they're done or due again.</p>

      <ChoreSheet
        chore={editing}
        onClose={() => setEditing(null)}
        onDelete={del}
        onSave={async (data) => {
          if (editing === 'new') await insert('chore', data);
          else if (editing) await update('chore', editing.id, data);
          setEditing(null);
        }}
      />
    </div>
  );
}

function ChoreSheet({ chore, onClose, onSave, onDelete }: {
  chore: Chore | 'new' | null;
  onClose: () => void;
  onSave: (c: Partial<Chore>) => void;
  onDelete: (c: Chore) => void;
}) {
  const { t } = useHouse();
  const open = chore !== null;
  const existing = chore && chore !== 'new' ? chore : null;
  return (
    <Sheet open={open} onClose={onClose} title={existing ? 'Edit chore' : 'New chore'}>
      {open && <ChoreForm key={existing?.id || 'new'} chore={existing} people={t.person} onSave={onSave} onDelete={onDelete} />}
    </Sheet>
  );
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const REPEATS = [
  { value: 'weekly-1', label: 'Every week' },
  { value: 'weekly-2', label: 'Every 2 weeks' },
  { value: 'monthly-1', label: 'Every month' },
  { value: 'monthly-2', label: 'Every 2 months' },
  { value: 'monthly-3', label: 'Every 3 months' },
  { value: 'monthly-6', label: 'Every 6 months' },
];

function ChoreForm({ chore, people, onSave, onDelete }: {
  chore: Chore | null;
  people: Person[];
  onSave: (c: Partial<Chore>) => void;
  onDelete: (c: Chore) => void;
}) {
  const { tz } = useHouse();
  const today = todayStr(tz);
  const firstTurns = chore ? turnsFrom(chore, people, today) : [];
  const firstRepeat = chore ? `${chore.frequency}-${chore.every || 1}` : 'weekly-1';
  const firstDay = chore?.due_day ?? null;
  const firstWeek = chore?.due_week || 1;
  const [name, setName] = useState(chore?.name || '');
  const [repeat, setRepeat] = useState(firstRepeat);
  const [day, setDay] = useState<number | null>(firstDay);
  const [week, setWeek] = useState(firstWeek);
  const [sharing, setSharing] = useState<'one' | 'turns'>(firstTurns.length ? 'turns' : 'one');
  const [assignee, setAssignee] = useState(chore?.assignee_id || '');
  const [turns, setTurns] = useState<string[]>(firstTurns);
  const [starts, setStarts] = useState(chore?.starts_on && chore.starts_on > today ? chore.starts_on : today);
  const [notes, setNotes] = useState(chore?.notes || '');

  const [frequency, every] = [repeat.split('-')[0] as Frequency, Number(repeat.split('-')[1])];
  const monthly = frequency === 'monthly';
  const scheduled = sharing === 'turns' || day !== null || every > 1;
  const valid = !!name.trim() && !!starts && (sharing === 'one' || turns.length >= 2);
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name || 'Someone';

  const save = () => {
    const data: Partial<Chore> = { name: name.trim(), frequency, notes: notes.trim() || null, assignee_id: sharing === 'one' ? assignee || null : null };
    const before = chore ? { turns: firstTurns, day: firstDay, week: firstWeek, repeat: firstRepeat } : null;
    const wasScheduled = !!chore && (!!chore.turns?.length || firstDay !== null || (chore.every || 1) > 1);
    if (scheduled || wasScheduled) {
      const after = { turns: sharing === 'turns' ? turns : [], day, week, repeat };
      const startChanged = !!chore?.starts_on && chore.starts_on > today && starts !== chore.starts_on;
      // Only restart the turns when something about the schedule changed: fixing a typo shouldn't move anyone's turn.
      if (JSON.stringify(before) !== JSON.stringify(after) || startChanged || starts > today) {
        Object.assign(data, { turns: sharing === 'turns' ? turns : null, due_day: day, due_week: monthly && day !== null && day !== LAST_DAY ? week : null, every, starts_on: scheduled ? starts : null });
      }
    }
    onSave(data);
  };

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (valid) save(); }}>
      <Field label="Chore">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Take out the bins" autoFocus={!chore} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="How often">
          <Select value={repeat} onChange={(e) => {
            setRepeat(e.target.value);
            if (e.target.value.startsWith('weekly') && day === LAST_DAY) setDay(null); // only months have a last day
          }}>
            {REPEATS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </Select>
        </Field>
        <Field label="Due">
          <Select value={day === null ? '' : day} onChange={(e) => setDay(e.target.value === '' ? null : Number(e.target.value))}>
            <option value="">{monthly ? 'Any Sunday that month' : 'Any time that week'}</option>
            {DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
            {monthly && <option value={LAST_DAY}>Last day of the month</option>}
          </Select>
        </Field>
      </div>
      {monthly && day !== null && day !== LAST_DAY && (
        <Field label="Which one">
          <Select value={week} onChange={(e) => setWeek(Number(e.target.value))}>
            {['1st', '2nd', '3rd', '4th'].map((n, i) => <option key={n} value={i + 1}>{n} {DAYS[day]} of the month</option>)}
          </Select>
        </Field>
      )}
      <div>
        <span className="mb-1 block text-sm font-bold text-slate-600 dark:text-slate-300">Who</span>
        <Segmented value={sharing} onChange={setSharing} options={[{ value: 'one', label: 'Same person' }, { value: 'turns', label: '🔁 Take turns' }]} />
        {sharing === 'one' ? (
          <Select value={assignee} onChange={(e) => setAssignee(e.target.value)} aria-label="Who" className="mt-2">
            <option value="">Anyone</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        ) : (
          <>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {people.map((p) => {
                const n = turns.indexOf(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={n >= 0}
                    onClick={() => setTurns(n >= 0 ? turns.filter((x) => x !== p.id) : [...turns, p.id])}
                    className={cx('flex min-h-[48px] items-center gap-2 rounded-2xl px-3 text-left ring-2', n >= 0 ? 'ring-orange-400' : 'ring-slate-200 dark:ring-slate-700')}
                  >
                    <PersonDot person={p} size={24} />
                    <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
                    {n >= 0 && <span className="font-extrabold text-orange-600">{n + 1}</span>}
                  </button>
                );
              })}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {turns.length < 2 ? 'Tap at least two people, in the order they go.' : `${turns.map(nameOf).join(', then ')}, then back to ${nameOf(turns[0])}.`}
            </p>
          </>
        )}
      </div>
      {scheduled && (
        <Field label="Starting from" hint={`${sharing === 'turns' && turns.length ? `${nameOf(turns[0])} goes first. ` : ''}Nothing is due before this date.`}>
          <Input type="date" value={starts} min={today} onChange={(e) => setStarts(e.target.value)} />
        </Field>
      )}
      <Field label="Notes (optional)">
        <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="How to do it, what to use…" />
      </Field>
      <div className="flex gap-2">
        {chore && (
          <IconButton label="Delete chore" className="h-12 w-12 bg-red-50 text-red-600 dark:bg-red-950" onClick={() => onDelete(chore)}>🗑</IconButton>
        )}
        <Button type="submit" className="flex-1" disabled={!valid}>{chore ? 'Save' : 'Add chore'}</Button>
      </div>
    </form>
  );
}
