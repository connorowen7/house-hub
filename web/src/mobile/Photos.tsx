import { useState } from 'react';
import { PHOTO_BUCKET, photoUrl, shrinkPhoto, toJpeg } from '../lib/photos';
import { useHouse } from '../lib/store';
import { errorMessage, supabase } from '../lib/supabase';
import type { Photo } from '../lib/types';
import { uid } from '../lib/util';
import { useMe } from './MobileApp';
import { Button, Card, Empty, Field, Select, Sheet, useToast } from './ui';

const HOW_OFTEN = [
  { value: 1, label: 'Every time around' },
  { value: 2, label: 'Every other time around' },
  { value: 3, label: 'Every 3rd time around' },
  { value: 5, label: 'Every 5th time around' },
  { value: 0, label: 'Never' },
];
const PREVIEW = 8;

/** The album the TV shows like a digital picture frame. */
export default function Photos() {
  const { house, t, mode, insert, remove, updateHouse } = useHouse();
  const { me } = useMe();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<Photo | null>(null);
  if (!house) return null;
  const photos = t.photo.slice().sort((a, b) => b.created_at.localeCompare(a.created_at));

  const add = async (files: File[]) => {
    let added = 0;
    let problem = '';
    for (let i = 0; i < files.length; i++) {
      setBusy(`Adding ${i + 1} of ${files.length}…`);
      try {
        if (mode === 'demo' || !supabase) {
          const c = await shrinkPhoto(files[i], 1280); // the demo has to fit in the browser's small storage
          await insert('photo', { path: c.toDataURL('image/jpeg', 0.7), added_by: me.id });
        } else {
          const path = `${house.id}/album/${uid()}.jpg`;
          const blob = await toJpeg(await shrinkPhoto(files[i]));
          const store = supabase.storage.from(PHOTO_BUCKET);
          const { error } = await store.upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
          if (error) throw error;
          try {
            await insert('photo', { path, added_by: me.id });
          } catch (e) {
            await store.remove([path]);
            throw e;
          }
        }
        added++;
      } catch (e) {
        problem = errorMessage(e);
      }
    }
    setBusy(null);
    if (added) toast(`${added} photo${added === 1 ? '' : 's'} added 📺`);
    if (problem) toast(`${files.length - added} not added: ${problem}`, { error: true });
  };

  const del = async (p: Photo) => {
    if (!confirm('Delete this photo for everyone? This can’t be undone.')) return;
    setOpen(null);
    try {
      await remove('photo', [p.id]);
      if (mode === 'live' && supabase) {
        const { error } = await supabase.storage.from(PHOTO_BUCKET).remove([p.path]);
        if (error) throw error;
      }
      toast('Photo deleted');
    } catch (e) {
      toast(errorMessage(e), { error: true });
    }
  };

  return (
    <Card
      title="🖼️ TV photos"
      action={(
        <label className={`inline-flex min-h-[44px] cursor-pointer items-center rounded-2xl bg-slate-100 px-4 text-sm font-bold focus-within:ring-2 focus-within:ring-orange-400 dark:bg-slate-700 ${busy ? 'opacity-60' : ''}`}>
          {busy || '+ Add photos'}
          <input type="file" accept="image/*" multiple className="sr-only" disabled={!!busy} onChange={(e) => {
            const files = Array.from(e.target.files || []);
            e.target.value = '';
            if (files.length) add(files);
          }} />
        </label>
      )}
    >
      {photos.length === 0 ? <Empty>Add some and the TV shows them like a picture frame.</Empty> : (
        <>
          <ul className="grid grid-cols-4 gap-2">
            {(all ? photos : photos.slice(0, PREVIEW)).map((p, i) => (
              <li key={p.id}>
                <button type="button" aria-label={`Open photo ${i + 1}`} className="block w-full overflow-hidden rounded-xl" onClick={() => setOpen(p)}>
                  <img src={photoUrl(p)} alt="" loading="lazy" className="aspect-square w-full object-cover" />
                </button>
              </li>
            ))}
          </ul>
          {photos.length > PREVIEW && <Button variant="ghost" className="mt-2 w-full text-sm" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${photos.length}`}</Button>}
          <div className="mt-3">
            <Field label="Show on the TV" hint="Two photos each time, working through the whole album.">
              <Select value={house.photo_every ?? 2} onChange={(e) => updateHouse({ photo_every: Number(e.target.value) }).then(() => toast('Saved'), () => { /* already reported */ })}>
                {HOW_OFTEN.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            </Field>
          </div>
        </>
      )}
      <Sheet open={!!open} onClose={() => setOpen(null)} title="Photo">
        {open && (
          <>
            <img src={photoUrl(open)} alt="" className="mx-auto max-h-[60vh] rounded-2xl" />
            <p className="mt-3 text-center text-sm text-slate-500">Added by {t.person.find((p) => p.id === open.added_by)?.name || 'someone'}</p>
            <Button variant="danger" className="mt-3 w-full" onClick={() => del(open)}>Delete photo</Button>
          </>
        )}
      </Sheet>
    </Card>
  );
}
