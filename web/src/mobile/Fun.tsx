import { useState } from 'react';
import { useHouse } from '../lib/store';
import type { FunItem } from '../lib/types';
import { cx } from '../lib/util';
import { Button, Card, Empty, IconButton, Input, PageTitle, useToast } from './ui';

export default function Fun() {
  const { t, insert, update, remove, restore } = useHouse();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const todo = t.fun_item.filter((f) => !f.done).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const done = t.fun_item.filter((f) => f.done).sort((a, b) => b.created_at.localeCompare(a.created_at));

  const add = async () => {
    const text = title.trim();
    if (!text) return;
    setTitle('');
    await insert('fun_item', { title: text, done: false });
  };

  const del = async (f: FunItem) => {
    const snap = await remove('fun_item', [f.id]);
    toast(`Deleted "${f.title}"`, { undo: () => restore(snap) });
  };

  const row = (f: FunItem) => (
    <li key={f.id} className="flex items-center gap-2 py-1.5">
      <label className="flex min-h-[44px] flex-1 cursor-pointer items-center gap-3">
        <input type="checkbox" className="h-6 w-6 shrink-0 accent-orange-500" checked={f.done} onChange={() => update('fun_item', f.id, { done: !f.done })} />
        <span className={cx('font-semibold', f.done && 'text-slate-400 line-through')}>{f.title}</span>
      </label>
      <IconButton label={`Delete ${f.title}`} onClick={() => del(f)}>🗑</IconButton>
    </li>
  );

  return (
    <div className="space-y-4">
      <PageTitle>Fun together</PageTitle>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Something fun to do…" aria-label="New fun thing" />
        <Button type="submit" disabled={!title.trim()}>Add</Button>
      </form>
      <Card>
        {todo.length === 0 ? <Empty>Add something fun to do together ✨</Empty> : <ul>{todo.map(row)}</ul>}
      </Card>
      {done.length > 0 && (
        <Card title={`Done (${done.length})`}>
          <ul>{done.map(row)}</ul>
        </Card>
      )}
    </div>
  );
}
