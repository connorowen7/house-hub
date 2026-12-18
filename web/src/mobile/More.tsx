import { useState } from 'react';
import { timeAgo, todayStr } from '../lib/dates';
import { DEMO_KEY } from '../lib/demo';
import { useHouse } from '../lib/store';
import { errorMessage, supabase } from '../lib/supabase';
import { pickupsFor } from '../lib/pickup';
import type { Person, Pickup } from '../lib/types';
import { geocode, type GeoResult } from '../lib/weather';
import { applyTheme, ColorPicker, useMe, type Theme } from './MobileApp';
import Photos from './Photos';
import { Button, Card, Empty, Field, IconButton, Input, PageTitle, PersonDot, Segmented, Select, Sheet, useToast } from './ui';

export default function More() {
  return (
    <div className="space-y-4">
      <PageTitle>More</PageTitle>
      <Dinner />
      <Announcements />
      <Photos />
      <TrashDay />
      <Wifi />
      <Housemates />
      <HouseSettings />
      <TvAndAccess />
      <Appearance />
    </div>
  );
}

// ------------------------------------------------------------------ dinner suggester

function Dinner() {
  const { t, tz, insert, update, remove, restore } = useHouse();
  const toast = useToast();
  const today = todayStr(tz);
  const pick = t.dinner_pick.find((d) => d.date === today);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [editIdeas, setEditIdeas] = useState(false);
  const [newIdea, setNewIdea] = useState('');
  const ideas = t.dinner_idea.slice().sort((a, b) => a.name.localeCompare(b.name));

  const suggest = () => {
    const pool = ideas.filter((i) => i.name !== suggestion && i.name !== pick?.meal);
    const list = pool.length ? pool : ideas;
    if (list.length) setSuggestion(list[Math.floor(Math.random() * list.length)].name);
  };

  const choose = async (meal: string) => {
    if (pick) await update('dinner_pick', pick.id, { meal });
    else await insert('dinner_pick', { date: today, meal });
    setSuggestion(null);
    toast(`Tonight: ${meal} 🍽️`);
  };

  return (
    <Card title="🍽️ Dinner tonight">
      {pick && (
        <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl bg-orange-500 p-3 text-white">
          <span className="font-display text-xl font-semibold">{pick.meal}</span>
          <button className="min-h-[40px] rounded-xl px-3 text-sm font-bold hover:bg-white/20" onClick={() => remove('dinner_pick', [pick.id])}>Clear</button>
        </div>
      )}
      {suggestion ? (
        <div className="anim-rise mb-3 rounded-2xl bg-slate-50 p-4 text-center dark:bg-slate-900">
          <p className="text-sm font-bold text-slate-500">How about…</p>
          <p className="font-display text-3xl font-semibold">{suggestion}</p>
          <div className="mt-3 flex gap-2">
            <Button variant="soft" className="flex-1" onClick={suggest}>Another</Button>
            <Button className="flex-1" onClick={() => choose(suggestion)}>Let's make this</Button>
          </div>
        </div>
      ) : (
        <Button className="w-full" onClick={suggest} disabled={!ideas.length}>🎲 Suggest dinner</Button>
      )}
      <button className="mt-2 min-h-[44px] w-full text-sm font-bold text-slate-500" onClick={() => setEditIdeas(true)}>Edit dinner ideas ({ideas.length})</button>

      <Sheet open={editIdeas} onClose={() => setEditIdeas(false)} title="Dinner ideas">
        <form
          className="mb-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (newIdea.trim()) insert('dinner_idea', { name: newIdea.trim() });
            setNewIdea('');
          }}
        >
          <Input value={newIdea} onChange={(e) => setNewIdea(e.target.value)} placeholder="Add a meal" />
          <Button type="submit" disabled={!newIdea.trim()}>Add</Button>
        </form>
        <ul className="divide-y divide-slate-100 dark:divide-slate-700">
          {ideas.map((i) => (
            <li key={i.id} className="flex items-center gap-2 py-1">
              <button className="min-h-[44px] flex-1 text-left font-semibold" onClick={() => { choose(i.name); setEditIdeas(false); }}>{i.name}</button>
              <IconButton
                label={`Delete ${i.name}`}
                onClick={async () => {
                  const snap = await remove('dinner_idea', [i.id]);
                  toast(`Removed ${i.name}`, { undo: () => restore(snap) });
                }}
              >🗑</IconButton>
            </li>
          ))}
        </ul>
      </Sheet>
    </Card>
  );
}

// ------------------------------------------------------------------ announcements

const EXPIRY = [
  { value: '', label: 'Until deleted' },
  { value: '12', label: '12 hours' },
  { value: '24', label: '1 day' },
  { value: '72', label: '3 days' },
  { value: '168', label: '1 week' },
];

function Announcements() {
  const { t, insert, remove, restore } = useHouse();
  const { me } = useMe();
  const toast = useToast();
  const [text, setText] = useState('');
  const [expiry, setExpiry] = useState('24');
  const [asHouse, setAsHouse] = useState(false);
  const active = t.announcement
    .filter((a) => !a.expires_at || new Date(a.expires_at) > new Date())
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const person = (id: string | null) => t.person.find((p) => p.id === id);

  const post = async () => {
    await insert('announcement', {
      text: text.trim(),
      author_id: asHouse ? null : me.id,
      expires_at: expiry ? new Date(Date.now() + parseInt(expiry, 10) * 3600e3).toISOString() : null,
    });
    setText('');
    toast('Posted to the TV 📺');
  };

  return (
    <Card title="📣 Announcements">
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) post(); }}>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, 200))}
          rows={2}
          placeholder="Shows on the TV. e.g. Bins go out tonight!"
          className="w-full rounded-2xl border border-slate-300 bg-white p-3 text-base focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-200 dark:border-slate-600 dark:bg-slate-900"
          aria-label="Announcement"
        />
        <div className="flex flex-wrap gap-2">
          <Select value={asHouse ? 'house' : 'me'} onChange={(e) => setAsHouse(e.target.value === 'house')} aria-label="Post as" className="!w-full">
            <option value="me">From {me.name}</option>
            <option value="house">🏠 From The House</option>
          </Select>
          <Select value={expiry} onChange={(e) => setExpiry(e.target.value)} aria-label="Show for" className="flex-1">
            {EXPIRY.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
          <Button type="submit" disabled={!text.trim()}>Post</Button>
        </div>
      </form>
      {active.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-700">
          {active.map((a) => (
            <li key={a.id} className="flex items-start gap-3 py-2">
              {a.author_id ? <PersonDot person={person(a.author_id)} size={28} /> : <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center text-xl" aria-hidden>🏠</span>}
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{a.text}</p>
                <p className="text-xs text-slate-500">{a.author_id ? person(a.author_id)?.name || 'Someone' : 'The House'} · {timeAgo(a.created_at)}{a.expires_at ? ` · until ${new Date(a.expires_at).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : ''}</p>
              </div>
              <IconButton label="Delete announcement" onClick={async () => {
                const snap = await remove('announcement', [a.id]);
                toast('Announcement deleted', { undo: () => restore(snap) });
              }}>🗑</IconButton>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ trash day

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const NTH = ['', '1st', '2nd', '3rd', '4th'];
const capital = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1);

function TrashDay() {
  const { house, updateHouse } = useHouse();
  const toast = useToast();
  const [draft, setDraft] = useState<Pickup[] | null>(null);
  if (!house) return null;
  const when = (p: Pickup) => {
    if (!p.days.length) return 'Off';
    const days = p.days.map((d) => DAYS[d]).join(' and ');
    return p.week ? `${NTH[p.week]} ${days} of the month` : days;
  };
  const change = (i: number, patch: Partial<Pickup>) => setDraft((d) => d && d.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const save = async () => {
    try {
      await updateHouse({ pickups: draft!.map((p) => ({ ...p, name: p.name.trim() })) });
      setDraft(null);
      toast('Trash days saved');
    } catch (e) {
      toast(errorMessage(e), { error: true });
    }
  };

  return (
    <Card title="🗑️ Trash day">
      <ul className="divide-y divide-slate-100 dark:divide-slate-700">
        {pickupsFor(house).map((p, i) => (
          <li key={i} className="flex items-center gap-3 py-2">
            <span className="text-xl" aria-hidden>{p.icon}</span>
            <span className="flex-1 font-semibold">{capital(p.name)}</span>
            <span className="text-right text-sm text-slate-500">{when(p)}</span>
          </li>
        ))}
      </ul>
      <Button variant="ghost" className="mt-2 w-full text-sm" onClick={() => setDraft(pickupsFor(house))}>Edit trash days</Button>
      <p className="mt-1 text-xs text-slate-500">The House reminds everyone from 4 pm the day before until 7 am.</p>
      <Sheet open={!!draft} onClose={() => setDraft(null)} title="Trash days">
        {draft && (
          <div className="space-y-4">
            {draft.map((p, i) => (
              <div key={i} className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-900">
                <div className="flex items-center gap-2">
                  <span className="text-xl" aria-hidden>{p.icon}</span>
                  <Input value={p.name} onChange={(e) => change(i, { name: e.target.value.slice(0, 30) })} placeholder="What's collected" aria-label="What's collected" />
                  <IconButton label={`Remove ${p.name}`} onClick={() => setDraft(draft.filter((_, j) => j !== i))}>🗑</IconButton>
                </div>
                <div className="mt-2 flex gap-1">
                  {DAYS.map((d, n) => {
                    const on = p.days.indexOf(n) >= 0;
                    return (
                      <button
                        key={d}
                        type="button"
                        aria-label={d}
                        aria-pressed={on}
                        onClick={() => change(i, { days: on ? p.days.filter((x) => x !== n) : [...p.days, n].sort() })}
                        className={`min-h-[44px] min-w-0 flex-1 rounded-xl text-sm font-bold ${on ? 'bg-orange-500 text-white' : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'}`}
                      >{d.slice(0, 2)}</button>
                    );
                  })}
                </div>
                <Select value={p.week || ''} onChange={(e) => change(i, { week: Number(e.target.value) || null })} aria-label={`How often: ${p.name}`} className="mt-2">
                  <option value="">Every week</option>
                  {NTH.slice(1).map((n, w) => <option key={n} value={w + 1}>{n} of the month only</option>)}
                </Select>
              </div>
            ))}
            <Button variant="soft" className="w-full" onClick={() => setDraft([...draft, { name: '', icon: '🚛', days: [], week: null }])}>+ Add a pickup</Button>
            <Button className="w-full" disabled={draft.some((p) => !p.name.trim())} onClick={save}>Save</Button>
          </div>
        )}
      </Sheet>
    </Card>
  );
}

// ------------------------------------------------------------------ housemates

function Housemates() {
  const { t, insert, update, remove, restore } = useHouse();
  const { me, setMeId } = useMe();
  const toast = useToast();
  const [editing, setEditing] = useState<Person | 'new' | null>(null);

  const del = async (p: Person) => {
    if ([...t.expense, ...t.recurring_expense].some((e) => e.paid_by === p.id || e.split_between.indexOf(p.id) >= 0)) {
      toast(`${p.name} still has expenses. Delete those first so balances stay right.`, { error: true });
      return;
    }
    if (!confirm(`Remove ${p.name} from the house? Their chores become unassigned.`)) return;
    setEditing(null);
    const snap = await remove('person', [p.id]);
    toast(`Removed ${p.name}`, { undo: () => restore(snap) });
  };

  return (
    <Card title="🏠 Housemates" action={<Button variant="soft" className="text-sm" onClick={() => setEditing('new')}>+ Add</Button>}>
      <ul className="divide-y divide-slate-100 dark:divide-slate-700">
        {t.person.map((p) => (
          <li key={p.id}>
            <button className="flex min-h-[52px] w-full items-center gap-3 text-left" onClick={() => setEditing(p)}>
              <PersonDot person={p} size={36} />
              <span className="flex-1 font-bold">{p.name}{p.id === me.id && <span className="ml-2 text-xs font-bold text-orange-600">YOU</span>}</span>
              <span className="text-slate-400">Edit</span>
            </button>
          </li>
        ))}
      </ul>
      <button className="mt-2 min-h-[44px] w-full text-sm font-bold text-slate-500" onClick={() => setMeId(null)}>Not {me.name}? Switch person</button>

      <Sheet open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add housemate' : 'Edit housemate'}>
        {editing !== null && (
          <PersonForm
            key={editing === 'new' ? 'new' : editing.id}
            person={editing === 'new' ? null : editing}
            usedColors={t.person.map((p) => p.color)}
            onDelete={del}
            onSave={async (name, color) => {
              if (editing === 'new') await insert('person', { name, color, avatar_url: null });
              else await update('person', editing.id, { name, color });
              setEditing(null);
            }}
          />
        )}
      </Sheet>
    </Card>
  );
}

function PersonForm({ person, usedColors, onSave, onDelete }: { person: Person | null; usedColors: string[]; onSave: (name: string, color: string) => void; onDelete: (p: Person) => void }) {
  const [name, setName] = useState(person?.name || '');
  const [color, setColor] = useState(person?.color || ['#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899'].find((c) => usedColors.indexOf(c) < 0) || '#64748b');
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onSave(name.trim(), color); }}>
      <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} autoFocus={!person} /></Field>
      <Field label="Color"><ColorPicker value={color} onChange={setColor} /></Field>
      <div className="flex gap-2">
        {person && <Button variant="danger" onClick={() => onDelete(person)}>Remove</Button>}
        <Button type="submit" className="flex-1" disabled={!name.trim()}>Save</Button>
      </div>
    </form>
  );
}

// ------------------------------------------------------------------ house settings

function HouseSettings() {
  const { house, updateHouse, mode } = useHouse();
  const toast = useToast();
  const [name, setName] = useState(house?.name || '');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeoResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [uploading, setUploading] = useState(false);
  if (!house) return null;

  const search = async () => {
    setSearching(true);
    try {
      setResults(await geocode(query.trim()));
    } catch (e) {
      toast(errorMessage(e), { error: true });
    } finally {
      setSearching(false);
    }
  };

  const pickCity = async (r: GeoResult) => {
    await updateHouse({ city: [r.name, r.admin1].filter(Boolean).join(', '), lat: r.latitude, lon: r.longitude, timezone: r.timezone });
    setResults(null);
    setQuery('');
    toast(`Weather set to ${r.name}`);
  };

  const upload = async (file: File) => {
    if (mode === 'demo' || !supabase) {
      toast('Photo upload needs Supabase (not available in the demo).', { error: true });
      return;
    }
    setUploading(true);
    try {
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
      const path = `${house.id}/background-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from('house-photos').upload(path, file, { upsert: true, contentType: file.type });
      if (error) throw error;
      const { data } = supabase.storage.from('house-photos').getPublicUrl(path);
      await updateHouse({ background_url: data.publicUrl });
      toast('TV background updated 🖼️');
    } catch (e) {
      toast(errorMessage(e), { error: true });
    } finally {
      setUploading(false);
    }
  };

  return (
    <Card title="⚙️ House settings">
      <div className="space-y-4">
        <Field label="House name">
          <div className="flex gap-2">
            <Input value={name} onChange={(e) => setName(e.target.value)} />
            <Button variant="soft" disabled={!name.trim() || name === house.name} onClick={() => updateHouse({ name: name.trim() }).then(() => toast('Saved'))}>Save</Button>
          </div>
        </Field>

        <Field label="City (for weather and time zone)" hint={house.city ? `Now: ${house.city} · ${house.timezone || ''}` : 'Not set yet: the TV hides the weather until you pick one.'}>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (query.trim()) search(); }}>
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search a city" />
            <Button type="submit" variant="soft" disabled={!query.trim() || searching}>{searching ? '…' : 'Search'}</Button>
          </form>
        </Field>
        {results && (
          results.length === 0 ? <Empty>No matches.</Empty> : (
            <ul className="divide-y divide-slate-100 rounded-2xl ring-1 ring-slate-200 dark:divide-slate-700 dark:ring-slate-700">
              {results.map((r) => (
                <li key={`${r.latitude},${r.longitude}`}>
                  <button className="min-h-[48px] w-full px-3 text-left" onClick={() => pickCity(r)}>
                    <span className="font-bold">{r.name}</span> <span className="text-sm text-slate-500">{[r.admin1, r.country].filter(Boolean).join(', ')}</span>
                  </button>
                </li>
              ))}
            </ul>
          )
        )}

        <Field label="Temperature">
          <Segmented
            value={house.temp_unit}
            onChange={(v) => updateHouse({ temp_unit: v })}
            options={[{ value: 'celsius', label: '°C' }, { value: 'fahrenheit', label: '°F' }]}
          />
        </Field>

        <Field label="TV background photo">
          <div className="flex items-center gap-3">
            {house.background_url ? (
              <img src={house.background_url} alt="" className="h-16 w-28 rounded-xl object-cover" />
            ) : (
              <div className="tv-gradient h-16 w-28 rounded-xl" />
            )}
            <label className="inline-flex min-h-[44px] cursor-pointer items-center rounded-2xl bg-slate-100 px-4 font-bold hover:bg-slate-200 dark:bg-slate-700">
              {uploading ? 'Uploading…' : 'Choose photo'}
              <input type="file" accept="image/*" className="sr-only" disabled={uploading} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
            </label>
            {house.background_url && <Button variant="ghost" onClick={() => updateHouse({ background_url: null })}>Remove</Button>}
          </div>
        </Field>
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------ Wi-Fi (members only: never shown on the TV)

function Wifi() {
  const { secret, updateSecret } = useHouse();
  const toast = useToast();
  const [show, setShow] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  if (!secret) return null;
  const hasWifi = !!(secret.wifi_name || secret.wifi_password);

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} copied`);
    } catch {
      prompt(`Copy the ${what.toLowerCase()}:`, text);
    }
  };
  const startEdit = () => {
    setName(secret.wifi_name || '');
    setPassword(secret.wifi_password || '');
    setEditing(true);
  };
  const save = async () => {
    try {
      await updateSecret({ wifi_name: name.trim() || null, wifi_password: password || null });
      setEditing(false);
      toast('Wi-Fi saved');
    } catch (e) {
      toast(errorMessage(e), { error: true });
    }
  };

  return (
    <Card title="📶 Wi-Fi">
      {!hasWifi ? (
        <Empty>No Wi-Fi saved yet. Add it so housemates can find it here.</Empty>
      ) : (
        <div className="space-y-3">
          {secret.wifi_name && (
            <div>
              <p className="text-sm font-bold text-slate-500">Network</p>
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-lg font-bold">{secret.wifi_name}</span>
                <Button variant="soft" onClick={() => copy(secret.wifi_name!, 'Network name')}>Copy</Button>
              </div>
            </div>
          )}
          {secret.wifi_password && (
            <div>
              <p className="text-sm font-bold text-slate-500">Password</p>
              <div className="flex items-center gap-2">
                <span className={`min-w-0 flex-1 font-mono text-lg ${show ? 'break-all' : 'truncate'}`}>{show ? secret.wifi_password : '•'.repeat(10)}</span>
                <Button variant="ghost" onClick={() => setShow((v) => !v)}>{show ? 'Hide' : 'Show'}</Button>
                <Button variant="soft" onClick={() => copy(secret.wifi_password!, 'Password')}>Copy</Button>
              </div>
            </div>
          )}
        </div>
      )}
      <Button variant="ghost" className="mt-2 w-full text-sm" onClick={startEdit}>{hasWifi ? 'Edit Wi-Fi' : 'Add Wi-Fi'}</Button>
      <p className="mt-1 text-xs text-slate-500">Only housemates who joined with the house code can see this. It never shows on the TV.</p>
      <Sheet open={editing} onClose={() => setEditing(false)} title="Wi-Fi">
        <div className="space-y-3">
          <Field label="Network name">
            <Input value={name} onChange={(e) => setName(e.target.value)} autoCapitalize="off" autoCorrect="off" />
          </Field>
          <Field label="Password">
            <Input value={password} onChange={(e) => setPassword(e.target.value)} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
          </Field>
          <Button className="w-full" onClick={save}>Save</Button>
        </div>
      </Sheet>
    </Card>
  );
}

// ------------------------------------------------------------------ TV link + join code

function TvAndAccess() {
  const { secret } = useHouse();
  const { leaveHouse } = useMe();
  const toast = useToast();
  if (!secret) return null;
  const tvUrl = `${location.origin}/tv?token=${secret.display_token}`;
  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} copied`);
    } catch {
      prompt(`Copy the ${what.toLowerCase()}:`, text);
    }
  };
  return (
    <Card title="📺 TV and invites">
      <div className="space-y-3">
        <div>
          <p className="text-sm font-bold text-slate-500">House code (give this to new housemates)</p>
          <div className="flex items-center gap-2">
            <span className="flex-1 font-display text-3xl font-semibold tracking-widest">{secret.join_code}</span>
            <Button variant="soft" onClick={() => copy(secret.join_code, 'House code')}>Copy</Button>
          </div>
        </div>
        <div>
          <p className="text-sm font-bold text-slate-500">TV link (open this on the TV's browser)</p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-xl bg-slate-100 px-2 py-2 text-xs dark:bg-slate-900">{tvUrl}</code>
            <Button variant="soft" onClick={() => copy(tvUrl, 'TV link')}>Copy</Button>
          </div>
          <a href={tvUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block min-h-[44px] py-2 text-sm font-bold text-orange-600">Preview the TV view →</a>
        </div>
        <Button variant="ghost" className="w-full text-sm" onClick={() => { if (confirm('Leave this house on this phone? You can rejoin with the code.')) leaveHouse(); }}>
          Leave house on this phone
        </Button>
      </div>
    </Card>
  );
}

function Appearance() {
  const { mode } = useHouse();
  const { leaveHouse } = useMe();
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem('hh.theme') as Theme) || 'system');
  const change = (v: Theme) => {
    setTheme(v);
    localStorage.setItem('hh.theme', v);
    applyTheme(v);
  };
  return (
    <Card title="🎨 Appearance">
      <Segmented value={theme} onChange={change} options={[{ value: 'system', label: 'Auto' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
      {mode === 'demo' && (
        <div className="mt-4 flex gap-2">
          <Button variant="soft" className="flex-1 text-sm" onClick={() => { localStorage.removeItem(DEMO_KEY); location.reload(); }}>Reset demo data</Button>
          <Button variant="soft" className="flex-1 text-sm" onClick={leaveHouse}>Exit demo</Button>
        </div>
      )}
    </Card>
  );
}
