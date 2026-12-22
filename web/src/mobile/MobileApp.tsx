import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { DEMO_HOUSE_ID } from '../lib/demo';
import { HouseProvider, useHouse } from '../lib/store';
import { ensureSession, errorMessage, supabase, supabaseConfigured } from '../lib/supabase';
import type { Person } from '../lib/types';
import { cx, PERSON_COLORS, SHOW_FUN } from '../lib/util';
import { Button, Card, Input, PersonDot, ToastProvider, useToast } from './ui';
import Home from './Home';
import Chores from './Chores';
import Money from './Money';
import Dates from './Dates';
import Fun from './Fun';
import More from './More';

const LS_HOUSE = 'hh.houseId';
const LS_PERSON = 'hh.personId';
const LS_DEMO = 'hh.demoMode';

// ------------------------------------------------------------------ "me" (the person using this phone)

interface MeCtx {
  me: Person;
  setMeId: (id: string | null) => void;
  leaveHouse: () => void;
}
const Me = createContext<MeCtx | null>(null);
export const useMe = () => useContext(Me)!;

// ------------------------------------------------------------------ theme

export type Theme = 'system' | 'light' | 'dark';
export function applyTheme(theme: Theme) {
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', !!dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0f172a' : '#f97316');
}

// ------------------------------------------------------------------ app shell

export default function MobileApp() {
  const demoParam = new URLSearchParams(location.search).has('demo');
  const [demo, setDemo] = useState(() => demoParam || localStorage.getItem(LS_DEMO) === '1');
  const [houseId, setHouseId] = useState<string | null>(() => (demo ? DEMO_HOUSE_ID : localStorage.getItem(LS_HOUSE)));

  useEffect(() => {
    applyTheme((localStorage.getItem('hh.theme') as Theme) || 'system');
  }, []);

  const startDemo = () => {
    localStorage.setItem(LS_DEMO, '1');
    setDemo(true);
    setHouseId(DEMO_HOUSE_ID);
  };

  const leaveHouse = () => {
    localStorage.removeItem(LS_HOUSE);
    localStorage.removeItem(LS_PERSON);
    localStorage.removeItem(LS_DEMO);
    setDemo(false);
    setHouseId(null);
  };

  return (
    <ToastProvider>
      <div className="min-h-screen bg-orange-50 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
        {!houseId ? (
          <Join
            onJoined={(id) => {
              localStorage.setItem(LS_HOUSE, id);
              setHouseId(id);
            }}
            onDemo={startDemo}
          />
        ) : (
          <ProviderWithToasts mode={demo ? 'demo' : 'live'} houseId={houseId}>
            <Gate leaveHouse={leaveHouse} />
          </ProviderWithToasts>
        )}
      </div>
    </ToastProvider>
  );
}

function ProviderWithToasts({ mode, houseId, children }: { mode: 'live' | 'demo'; houseId: string; children: ReactNode }) {
  const toast = useToast();
  return (
    <HouseProvider mode={mode} houseId={houseId} onError={(m) => toast(friendlyError(m), { error: true })}>
      {children}
    </HouseProvider>
  );
}

function friendlyError(m: string): string {
  if (/violates foreign key|restrict/i.test(m)) return "Can't delete: they still have expenses. Delete those first.";
  if (/row-level security|permission/i.test(m)) return "You don't have access to that. Try rejoining with the house code.";
  if (/fetch|network/i.test(m)) return 'Offline? Changes may not have saved.';
  return m;
}

// ------------------------------------------------------------------ join with the house code

function Join({ onJoined, onDemo }: { onJoined: (houseId: string) => void; onDemo: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const join = async () => {
    if (!supabase) return;
    setBusy(true);
    setErr(null);
    try {
      await ensureSession();
      const { data, error } = await supabase.rpc('join_house', { p_code: code });
      if (error) throw error;
      onJoined(data as string);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 p-6">
      <div className="text-center">
        <div className="mb-2 text-6xl" aria-hidden>🏡</div>
        <h1 className="font-display text-4xl font-semibold text-slate-900 dark:text-white">House Hub</h1>
        <p className="mt-2 text-slate-600 dark:text-slate-300">Chores, money and plans for the whole house.</p>
      </div>
      {supabaseConfigured ? (
        <Card>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (code.trim()) join();
            }}
            className="space-y-3"
          >
            <label className="block">
              <span className="mb-1 block font-bold">House code</span>
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="e.g. 7F3A2C"
                autoCapitalize="characters"
                autoComplete="off"
                autoFocus
                className="text-center font-display text-2xl tracking-widest"
              />
            </label>
            {err && <p className="text-sm font-semibold text-red-600">{err}</p>}
            <Button type="submit" className="w-full" disabled={busy || !code.trim()}>
              {busy ? 'Joining…' : 'Join house'}
            </Button>
          </form>
        </Card>
      ) : (
        <Card>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            This copy isn't connected to Supabase yet. Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> (see README), or try the demo.
          </p>
        </Card>
      )}
      <button type="button" onClick={onDemo} className="min-h-[44px] font-bold text-orange-600 underline-offset-4 hover:underline dark:text-orange-400">
        Try the demo with sample data
      </button>
    </div>
  );
}

// ------------------------------------------------------------------ pick (or add) who I am

function Gate({ leaveHouse }: { leaveHouse: () => void }) {
  const store = useHouse();
  const [meId, setMeIdState] = useState<string | null>(() => localStorage.getItem(LS_PERSON));
  const setMeId = (id: string | null) => {
    if (id) localStorage.setItem(LS_PERSON, id);
    else localStorage.removeItem(LS_PERSON);
    setMeIdState(id);
  };

  if (store.status === 'loading') {
    return <div className="flex min-h-screen items-center justify-center text-5xl" aria-label="Loading">🏡</div>;
  }
  if (store.status === 'error') {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-6 text-center">
        <p className="text-lg font-bold">Couldn't load the house.</p>
        <p className="text-sm text-slate-500">{store.error}</p>
        <Button onClick={() => store.refresh()}>Try again</Button>
        <Button variant="ghost" onClick={leaveHouse}>Use a different house code</Button>
      </div>
    );
  }

  const me = store.t.person.find((p) => p.id === meId);
  if (!me) return <PickPerson onPick={setMeId} leaveHouse={leaveHouse} />;

  return (
    <Me.Provider value={{ me, setMeId, leaveHouse }}>
      <Tabs />
    </Me.Provider>
  );
}

function PickPerson({ onPick, leaveHouse }: { onPick: (id: string) => void; leaveHouse: () => void }) {
  const { t, house, secret, insert, mode } = useHouse();
  const [name, setName] = useState('');
  const used = new Set(t.person.map((p) => p.color));
  const [color, setColor] = useState(() => PERSON_COLORS.find((c) => !used.has(c)) || PERSON_COLORS[0]);

  const add = async () => {
    const p = await insert('person', { name: name.trim(), color, avatar_url: null });
    onPick(p.id);
  };

  // The TV signs in as the house, not a person. It drops the member sign-in it just used and
  // comes back with the display token, so the shared screen can only look (and never sees the Wi-Fi).
  const openAsTv = async () => {
    if (mode === 'demo') return location.assign('/tv?demo');
    if (!secret) return;
    const url = `/tv?token=${encodeURIComponent(secret.display_token)}`;
    await supabase?.auth.signOut({ scope: 'local' });
    leaveHouse();
    location.assign(url);
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-5 p-6">
      <div className="text-center">
        <p className="font-semibold text-orange-600">{house?.name}</p>
        <h1 className="font-display text-3xl font-semibold">Who are you?</h1>
        <p className="mt-1 text-slate-500">This phone will remember you.</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {t.person.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onPick(p.id)}
            className="flex min-h-[64px] items-center gap-3 rounded-3xl bg-white p-3 text-left text-lg font-bold shadow-sm ring-1 ring-slate-200 hover:ring-orange-400 dark:bg-slate-800 dark:ring-slate-700"
          >
            <PersonDot person={p} size={40} />
            {p.name}
          </button>
        ))}
        <button
          type="button"
          onClick={openAsTv}
          disabled={mode === 'live' && !secret}
          className="col-span-2 flex min-h-[64px] items-center gap-3 rounded-3xl bg-orange-100 p-3 text-left shadow-sm ring-1 ring-orange-200 hover:ring-orange-400 dark:bg-slate-800 dark:ring-slate-700"
        >
          <span className="text-4xl" aria-hidden>📺</span>
          <span>
            <span className="block text-lg font-bold">The House</span>
            <span className="block text-sm text-slate-600 dark:text-slate-300">This screen is the house TV</span>
          </span>
        </button>
      </div>
      <Card title="Not listed? Add yourself">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) add();
          }}
        >
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="given-name" />
          <ColorPicker value={color} onChange={setColor} />
          <Button type="submit" className="w-full" disabled={!name.trim()}>That's me</Button>
        </form>
      </Card>
    </div>
  );
}

export function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Color">
      {PERSON_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={c}
          onClick={() => onChange(c)}
          className={cx('h-11 w-11 rounded-full ring-offset-2 dark:ring-offset-slate-800', value === c && 'ring-4 ring-slate-800 dark:ring-white')}
          style={{ background: c }}
        />
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ tabs

const ALL_TABS = [
  { id: 'home', label: 'Home', icon: '🏠' },
  { id: 'chores', label: 'Chores', icon: '🧽' },
  { id: 'money', label: 'Money', icon: '💸' },
  { id: 'dates', label: 'Dates', icon: '🎂' },
  { id: 'fun', label: 'Fun', icon: '🎉' },
  { id: 'more', label: 'More', icon: '⚙️' },
] as const;
type TabId = (typeof ALL_TABS)[number]['id'];
const TABS = ALL_TABS.filter((t) => t.id !== 'fun' || SHOW_FUN);

function Tabs() {
  const store = useHouse();
  const initial = (location.hash.slice(1) as TabId) || 'home';
  const [tab, setTabState] = useState<TabId>(TABS.some((t) => t.id === initial) ? initial : 'home');
  const setTab = (id: TabId) => {
    setTabState(id);
    history.replaceState(null, '', `${location.pathname}${location.search}#${id}`);
    window.scrollTo(0, 0);
  };

  return (
    <>
      {store.mode === 'demo' && (
        <div className="bg-violet-600 px-4 py-1.5 text-center text-sm font-bold text-white">
          Demo mode: changes stay on this device. <a className="underline" href="/tv?demo" target="_blank" rel="noreferrer">Open TV demo</a>
        </div>
      )}
      <main className="mx-auto max-w-lg px-4 pb-28 pt-5">
        {tab === 'home' && <Home go={setTab} />}
        {tab === 'chores' && <Chores />}
        {tab === 'money' && <Money />}
        {tab === 'dates' && <Dates />}
        {tab === 'fun' && <Fun />}
        {tab === 'more' && <More />}
      </main>
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
        <div className={cx('mx-auto grid max-w-lg', SHOW_FUN ? 'grid-cols-6' : 'grid-cols-5')}>
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-current={tab === t.id ? 'page' : undefined}
              className={cx(
                'flex min-h-[60px] flex-col items-center justify-center gap-0.5 text-xs font-bold',
                tab === t.id ? 'text-orange-600 dark:text-orange-400' : 'text-slate-500 dark:text-slate-400',
              )}
            >
              <span className={cx('text-2xl transition-transform', tab === t.id && 'scale-110')} aria-hidden>{t.icon}</span>
              {t.label}
            </button>
          ))}
        </div>
      </nav>
    </>
  );
}
