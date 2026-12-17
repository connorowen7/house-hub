import { useState } from 'react';
import { byName, choreState } from '../lib/chores';
import { useHouse } from '../lib/store';
import type { Chore, Frequency } from '../lib/types';
import { alpha, cx, onColor, shuffle } from '../lib/util';
import { useMe } from './MobileApp';
import { Button, Card, Empty, Field, IconButton, Input, PageTitle, PersonDot, Progress, Segmented, Select, Sheet, useToast } from './ui';

export default function Chores() {
  const { t, tz, insert, update, remove, restore } = useHouse();
  const { me } = useMe();
  const toast = useToast();
  const [filter, setFilter] = useState<'mine' | 'all'>('all');
  const [editing, setEditing] = useState<Chore | 'new' | null>(null);

  const state = choreState(t.chore_done, tz);
  const people = t.person;
  const personById = (id: string | null) => people.find((p) => p.id === id) || null;

  const toggle = async (c: Chore) => {
    const row = state.doneRow(c);
    if (row) await remove('chore_done', [row.id]);
    else await insert('chore_done', { chore_id: c.id, period_key: state.keys[c.frequency], done_by: me.id, done_at: new Date().toISOString() });
  };

  const shareOut = async () => {
    if (people.length === 0) return;
    if (!confirm('Share out all chores randomly and evenly between everyone? This replaces the current assignments.')) return;
    for (const freq of ['weekly', 'monthly'] as Frequency[]) {
      const chores = shuffle(t.chore.filter((c) => c.frequency === freq));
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

  const section = (freq: Frequency, title: string) => {
    const all = t.chore.filter((c) => c.frequency === freq).sort(byName);
    const list = filter === 'mine' ? all.filter((c) => c.assignee_id === me.id) : all;
    const done = list.filter((c) => state.doneRow(c)).length;
    return (
      <Card
        title={title}
        action={<span className="text-sm font-bold text-slate-500">{done} of {list.length} done</span>}
      >
        <Progress value={done} total={list.length} />
        {list.length === 0 ? (
          <Empty>{filter === 'mine' ? 'Nothing assigned to you. Nice.' : 'No chores yet.'}</Empty>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-700">
            {list.map((c) => {
              const row = state.doneRow(c);
              const assignee = personById(c.assignee_id);
              const tickColor = (assignee || personById(row?.done_by || null) || me).color;
              return (
                <li key={c.id} className="flex items-center gap-2 py-2">
                  <button
                    type="button"
                    onClick={() => toggle(c)}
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
                    {c.notes && <span className="block truncate text-sm text-slate-500">{c.notes}</span>}
                  </button>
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
      {section('weekly', 'This week')}
      {section('monthly', 'This month')}
      <p className="px-2 text-center text-xs text-slate-500">Weekly ticks clear every Monday, monthly ticks on the 1st.</p>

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

function ChoreForm({ chore, people, onSave, onDelete }: {
  chore: Chore | null;
  people: { id: string; name: string }[];
  onSave: (c: Partial<Chore>) => void;
  onDelete: (c: Chore) => void;
}) {
  const [name, setName] = useState(chore?.name || '');
  const [frequency, setFrequency] = useState<Frequency>(chore?.frequency || 'weekly');
  const [assignee, setAssignee] = useState(chore?.assignee_id || '');
  const [notes, setNotes] = useState(chore?.notes || '');
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onSave({ name: name.trim(), frequency, assignee_id: assignee || null, notes: notes.trim() || null });
      }}
    >
      <Field label="Chore">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Take out the bins" autoFocus={!chore} />
      </Field>
      <Field label="How often">
        <Segmented value={frequency} onChange={setFrequency} options={[{ value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }]} />
      </Field>
      <Field label="Who">
        <Select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
          <option value="">Anyone</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </Select>
      </Field>
      <Field label="Notes (optional)">
        <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="How to do it, what to use…" />
      </Field>
      <div className="flex gap-2">
        {chore && (
          <IconButton label="Delete chore" className="h-12 w-12 bg-red-50 text-red-600 dark:bg-red-950" onClick={() => onDelete(chore)}>🗑</IconButton>
        )}
        <Button type="submit" className="flex-1" disabled={!name.trim()}>{chore ? 'Save' : 'Add chore'}</Button>
      </div>
    </form>
  );
}
