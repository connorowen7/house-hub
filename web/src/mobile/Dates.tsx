import { useState } from 'react';
import { eventLabel, prettyDate, relativeDays, todayStr, upcoming, ymd } from '../lib/dates';
import { useHouse } from '../lib/store';
import type { HouseEvent } from '../lib/types';
import { cx } from '../lib/util';
import { Button, Card, Empty, Field, IconButton, Input, PageTitle, Segmented, Select, Sheet, useToast } from './ui';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export default function Dates() {
  const { t, tz, insert, remove, restore } = useHouse();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const today = todayStr(tz);
  const list = upcoming(t.event, today);
  const past = t.event.filter((e) => !e.repeats_yearly && e.kind !== 'birthday' && e.date < today).sort((a, b) => b.date.localeCompare(a.date));

  const del = async (e: HouseEvent) => {
    const snap = await remove('event', [e.id]);
    toast(`Deleted "${eventLabel(e)}"`, { undo: () => restore(snap) });
  };

  return (
    <div className="space-y-4">
      <PageTitle action={<Button onClick={() => setAdding(true)}>+ Add</Button>}>Dates</PageTitle>
      <Card>
        {list.length === 0 ? (
          <Empty>No birthdays or events yet.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-700">
            {list.map((o) => (
              <li key={o.event.id} className="flex items-center gap-3 py-2.5">
                <span className="text-3xl" aria-hidden>{o.event.kind === 'birthday' ? '🎂' : '📅'}</span>
                <div className="min-w-0 flex-1">
                  <div className="font-bold leading-tight">{eventLabel(o.event)}</div>
                  <div className="text-sm text-slate-500">
                    {prettyDate(o.date)}
                    {o.turns ? ` · turns ${o.turns}` : ''}
                    {o.event.notes ? ` · ${o.event.notes}` : ''}
                  </div>
                </div>
                <span className={cx('shrink-0 rounded-full px-3 py-1 text-sm font-extrabold', o.days === 0 ? 'bg-orange-500 text-white' : o.days <= 7 ? 'bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300')}>
                  {relativeDays(o.days)}
                </span>
                <IconButton label={`Delete ${o.event.title}`} onClick={() => del(o.event)}>🗑</IconButton>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {past.length > 0 && (
        <details className="rounded-3xl bg-white p-4 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
          <summary className="cursor-pointer font-bold text-slate-500">Past events ({past.length})</summary>
          <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-700">
            {past.map((e) => (
              <li key={e.id} className="flex items-center gap-3 py-2 text-slate-500">
                <span className="flex-1">{e.title} · {prettyDate(e.date)}</span>
                <IconButton label={`Delete ${e.title}`} onClick={() => del(e)}>🗑</IconButton>
              </li>
            ))}
          </ul>
        </details>
      )}
      <Sheet open={adding} onClose={() => setAdding(false)} title="Add a date">
        {adding && (
          <EventForm
            today={today}
            onSave={async (e) => {
              await insert('event', e);
              setAdding(false);
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

function EventForm({ today, onSave }: { today: string; onSave: (e: Partial<HouseEvent>) => void }) {
  const [kind, setKind] = useState<'birthday' | 'event'>('birthday');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(today);
  const [yearly, setYearly] = useState(false);
  const [month, setMonth] = useState(parseInt(today.slice(5, 7), 10));
  const [day, setDay] = useState(parseInt(today.slice(8, 10), 10));
  const [year, setYear] = useState('');
  const [notes, setNotes] = useState('');
  const yearNum = parseInt(year, 10);
  const yearOk = !year || (yearNum > 1900 && yearNum <= parseInt(today.slice(0, 4), 10));

  const submit = () => {
    if (!title.trim()) return;
    if (kind === 'birthday') {
      onSave({ kind, title: title.trim(), date: ymd(year ? yearNum : 2000, month, day), repeats_yearly: true, has_year: !!year, notes: notes.trim() || null });
    } else {
      onSave({ kind, title: title.trim(), date, repeats_yearly: yearly, has_year: true, notes: notes.trim() || null });
    }
  };

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <Segmented value={kind} onChange={setKind} options={[{ value: 'birthday', label: '🎂 Birthday' }, { value: 'event', label: '📅 Event' }]} />
      <Field label={kind === 'birthday' ? 'Whose birthday' : 'What'}>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={kind === 'birthday' ? 'Name' : 'House BBQ, inspection…'} autoFocus />
      </Field>
      {kind === 'birthday' ? (
        <div className="grid grid-cols-3 gap-2">
          <Field label="Day">
            <Select value={day} onChange={(e) => setDay(parseInt(e.target.value, 10))}>
              {Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </Select>
          </Field>
          <Field label="Month">
            <Select value={month} onChange={(e) => setMonth(parseInt(e.target.value, 10))}>
              {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m.slice(0, 3)}</option>)}
            </Select>
          </Field>
          <Field label="Year (optional)">
            <Input value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="1999" inputMode="numeric" />
          </Field>
        </div>
      ) : (
        <>
          <Field label="Date">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <label className="flex min-h-[44px] items-center gap-3 font-semibold">
            <input type="checkbox" className="h-5 w-5 accent-orange-500" checked={yearly} onChange={(e) => setYearly(e.target.checked)} />
            Repeats every year
          </label>
        </>
      )}
      <Field label="Notes (optional)">
        <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      {!yearOk && <p className="text-sm font-semibold text-red-600">That year doesn't look right.</p>}
      <Button type="submit" className="w-full" disabled={!title.trim() || !yearOk}>Save</Button>
    </form>
  );
}
