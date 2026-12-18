import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { browserTimeZone, todayStr } from './dates';
import { DEMO_KEY, loadDemo, saveDemo, type DemoState } from './demo';
import { applyRecurring } from './recurring';
import { supabase } from './supabase';
import {
  emptyTables, TABLE_NAMES,
  type House, type HouseSecret, type Row, type TableName, type Tables, type WeatherData,
} from './types';
import { uid } from './util';

export type Snapshot = { table: TableName; rows: any[] }[];

export interface HouseStore {
  mode: 'live' | 'demo';
  readOnly: boolean;
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  house: House | null;
  secret: HouseSecret | null;
  t: Tables;
  weatherCache: { data: WeatherData; fetched_at: string } | null;
  tz: string;
  insert<T extends TableName>(table: T, row: Partial<Row<T>>): Promise<Row<T>>;
  update<T extends TableName>(table: T, id: string, patch: Partial<Row<T>>): Promise<void>;
  /** Deletes rows and returns a snapshot that `restore` can put back (for Undo). */
  remove(table: TableName, ids: string[]): Promise<Snapshot>;
  restore(snap: Snapshot): Promise<void>;
  updateHouse(patch: Partial<House>): Promise<void>;
  updateSecret(patch: Partial<Pick<HouseSecret, 'wifi_name' | 'wifi_password'>>): Promise<void>;
  refresh(): Promise<void>;
}

const Ctx = createContext<HouseStore | null>(null);

export function useHouse(): HouseStore {
  const s = useContext(Ctx);
  if (!s) throw new Error('useHouse outside HouseProvider');
  return s;
}

// Added after launch and not in the realtime publication: the TV and phones see changes at the next refresh.
const ADDED_LATER: TableName[] = ['recurring_expense', 'photo'];

const CHORE_DONE_DAYS = 70; // older ticks are irrelevant (periods are a week or a month)

async function fetchAll(table: TableName, houseId: string): Promise<any[]> {
  const sb = supabase!;
  const out: any[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    let q = sb.from(table).select('*').eq('house_id', houseId);
    if (table === 'chore_done') q = q.gte('done_at', new Date(Date.now() - CHORE_DONE_DAYS * 864e5).toISOString());
    const { data, error } = await q.order('id').range(from, from + page - 1);
    // An empty list until its SQL has been run, rather than breaking the whole app.
    if (error && ADDED_LATER.indexOf(table) >= 0 && (error.code === 'PGRST205' || error.code === '42P01')) return [];
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < page) return out;
  }
}

/** Demo mode has no database to post repeating expenses, so do it here. */
function withRecurring(d: DemoState): DemoState {
  const t = applyRecurring(d.t, todayStr(d.house.timezone));
  return t === d.t ? d : { ...d, t };
}

interface Props {
  mode: 'live' | 'demo';
  houseId: string;
  readOnly?: boolean;
  onError?: (message: string) => void;
  children: ReactNode;
}

export function HouseProvider({ mode, houseId, readOnly = false, onError, children }: Props) {
  const [status, setStatus] = useState<HouseStore['status']>('loading');
  const [error, setError] = useState<string | null>(null);
  const [house, setHouse] = useState<House | null>(null);
  const [secret, setSecret] = useState<HouseSecret | null>(null);
  const [t, setT] = useState<Tables>(emptyTables);
  const [weatherCache, setWeatherCache] = useState<HouseStore['weatherCache']>(null);

  const pending = useRef<Record<string, number>>({});
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const report = (e: unknown) => onErrorRef.current?.((e as { message?: string })?.message || String(e));

  // ---------------------------------------------------------------- demo mode
  const demoRef = useRef<DemoState | null>(null);
  const commitDemo = useCallback((fn: (d: DemoState) => DemoState) => {
    const next = withRecurring(fn(demoRef.current || loadDemo()));
    demoRef.current = next;
    saveDemo(next);
    setHouse(next.house);
    setSecret(next.secret);
    setT(next.t);
  }, []);

  // ---------------------------------------------------------------- loading
  const loadTable = useCallback(async (name: string) => {
    if (mode !== 'live' || !supabase) return;
    try {
      if (name === 'house') {
        const { data, error } = await supabase.from('house').select('*').eq('id', houseId).single();
        if (error) throw error;
        setHouse(data as House);
      } else if (name === 'weather_cache') {
        const { data } = await supabase.from('weather_cache').select('data,fetched_at').eq('house_id', houseId).maybeSingle();
        setWeatherCache((data as any) || null);
      } else {
        const rows = await fetchAll(name as TableName, houseId);
        setT((prev) => ({ ...prev, [name]: rows }));
      }
    } catch (e) {
      report(e);
    }
  }, [mode, houseId]);

  const loadAll = useCallback(async () => {
    if (mode === 'demo') {
      const saved = loadDemo();
      const d = withRecurring(saved);
      if (d !== saved) saveDemo(d);
      demoRef.current = d;
      setHouse(d.house);
      setSecret(d.secret);
      setT(d.t);
      setStatus('ready');
      return;
    }
    if (!supabase) return;
    try {
      const sb = supabase;
      const [h, s, w, ...rows] = await Promise.all([
        sb.from('house').select('*').eq('id', houseId).single(),
        sb.from('house_secret').select('*').eq('house_id', houseId).maybeSingle(),
        sb.from('weather_cache').select('data,fetched_at').eq('house_id', houseId).maybeSingle(),
        ...TABLE_NAMES.map((n) => fetchAll(n, houseId)),
      ]);
      if (h.error) throw h.error;
      setHouse(h.data as House);
      setSecret((s.data as HouseSecret) || null);
      setWeatherCache((w.data as any) || null);
      const next = emptyTables();
      TABLE_NAMES.forEach((n, i) => ((next as any)[n] = rows[i]));
      setT(next);
      setStatus('ready');
      setError(null);
    } catch (e) {
      const msg = (e as { message?: string })?.message || String(e);
      setError(msg);
      setStatus((prev) => (prev === 'ready' ? 'ready' : 'error'));
      report(e);
    }
  }, [mode, houseId]);

  const scheduleLoad = useCallback((name: string, delay = 250) => {
    clearTimeout(timers.current[name]);
    timers.current[name] = setTimeout(() => {
      if (pending.current[name]) return scheduleLoad(name, 400); // wait for our own write to land
      loadTable(name);
    }, delay);
  }, [loadTable]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // ---------------------------------------------------------------- realtime
  useEffect(() => {
    if (mode === 'demo') {
      // Other tabs (e.g. the TV demo) write to localStorage: pick up their changes.
      const onStorage = (e: StorageEvent) => {
        if (e.key === DEMO_KEY) loadAll();
      };
      window.addEventListener('storage', onStorage);
      return () => window.removeEventListener('storage', onStorage);
    }
    if (!supabase) return;
    const sb = supabase;
    let joinedOnce = false;
    const channel = sb.channel(`house-${houseId}`);
    // Delete events can't be filtered server-side, so listen to whole tables (RLS still limits
    // inserts/updates to our house) and simply refetch the table that changed.
    for (const name of [...TABLE_NAMES.filter((n) => ADDED_LATER.indexOf(n) < 0), 'house', 'weather_cache']) {
      channel.on('postgres_changes' as any, { event: '*', schema: 'public', table: name }, () => scheduleLoad(name));
    }
    channel.subscribe((s: string) => {
      if (s === 'SUBSCRIBED') {
        if (joinedOnce) loadAll(); // reconnected: catch up on anything missed
        joinedOnce = true;
      }
    });
    // Belt and braces: full refresh every few minutes and whenever the app comes back to the foreground.
    const iv = setInterval(loadAll, readOnly ? 5 * 60e3 : 10 * 60e3);
    const onVis = () => {
      if (document.visibilityState === 'visible') loadAll();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(iv);
      document.removeEventListener('visibilitychange', onVis);
      sb.removeChannel(channel);
    };
  }, [mode, houseId, readOnly, loadAll, scheduleLoad]);

  // ---------------------------------------------------------------- writes
  const guard = () => {
    if (readOnly) throw new Error('Read-only display');
  };

  const track = async (table: string, fn: () => PromiseLike<{ error: any }>) => {
    pending.current[table] = (pending.current[table] || 0) + 1;
    try {
      const { error } = await fn();
      if (error) throw error;
    } finally {
      pending.current[table]--;
      scheduleLoad(table, 50);
    }
  };

  const insert = useCallback(async <T extends TableName>(table: T, row: Partial<Row<T>>): Promise<Row<T>> => {
    guard();
    const full = { id: uid(), house_id: houseId, created_at: new Date().toISOString(), ...row } as any;
    if (table === 'chore_done') delete full.created_at;
    if (mode === 'demo') {
      commitDemo((d) => ({ ...d, t: { ...d.t, [table]: [...d.t[table], full] } }));
      return full;
    }
    setT((prev) => ({ ...prev, [table]: [...prev[table], full] }));
    const { created_at, ...toSend } = full;
    void created_at;
    try {
      await track(table, () => supabase!.from(table).insert(toSend));
    } catch (e: any) {
      if (e?.code === '23505') return full; // someone else did it first (e.g. ticked the same chore)
      report(e);
      throw e;
    }
    return full;
  }, [mode, houseId, readOnly]);

  const update = useCallback(async <T extends TableName>(table: T, id: string, patch: Partial<Row<T>>) => {
    guard();
    const apply = (rows: any[]) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r));
    if (mode === 'demo') {
      commitDemo((d) => ({ ...d, t: { ...d.t, [table]: apply(d.t[table]) } }));
      return;
    }
    setT((prev) => ({ ...prev, [table]: apply(prev[table]) }));
    try {
      await track(table, () => supabase!.from(table).update(patch as any).eq('id', id));
    } catch (e) {
      report(e);
      throw e;
    }
  }, [mode, readOnly]);

  const tRef = useRef(t);
  tRef.current = t;

  const remove = useCallback(async (table: TableName, ids: string[]): Promise<Snapshot> => {
    guard();
    const cur = mode === 'demo' ? (demoRef.current || loadDemo()).t : tRef.current;
    const idSet = new Set(ids);
    const snap: Snapshot = [{ table, rows: (cur[table] as any[]).filter((r) => idSet.has(r.id)) }];
    if (table === 'chore') snap.push({ table: 'chore_done', rows: cur.chore_done.filter((d) => idSet.has(d.chore_id)) });
    const strip = (tables: Tables): Tables => {
      const next = { ...tables, [table]: (tables[table] as any[]).filter((r) => !idSet.has(r.id)) };
      if (table === 'chore') next.chore_done = tables.chore_done.filter((d) => !idSet.has(d.chore_id));
      return next;
    };
    if (mode === 'demo') {
      commitDemo((d) => ({ ...d, t: strip(d.t) }));
      return snap;
    }
    setT((prev) => strip(prev));
    try {
      await track(table, () => supabase!.from(table).delete().in('id', ids));
    } catch (e) {
      report(e);
      throw e;
    }
    return snap;
  }, [mode, readOnly]);

  const restore = useCallback(async (snap: Snapshot) => {
    guard();
    for (const { table, rows } of snap) {
      if (!rows.length) continue;
      if (mode === 'demo') {
        commitDemo((d) => ({ ...d, t: { ...d.t, [table]: [...d.t[table], ...rows] } }));
        continue;
      }
      setT((prev) => ({ ...prev, [table]: [...prev[table], ...rows] }));
      try {
        await track(table, () => supabase!.from(table).insert(rows));
      } catch (e) {
        report(e);
      }
    }
  }, [mode, readOnly]);

  const updateHouse = useCallback(async (patch: Partial<House>) => {
    guard();
    if (mode === 'demo') {
      commitDemo((d) => ({ ...d, house: { ...d.house, ...patch } }));
      return;
    }
    setHouse((h) => (h ? { ...h, ...patch } : h));
    try {
      await track('house', () => supabase!.from('house').update(patch).eq('id', houseId));
    } catch (e) {
      report(e);
      throw e;
    }
  }, [mode, houseId, readOnly]);

  const updateSecret = useCallback(async (patch: Partial<Pick<HouseSecret, 'wifi_name' | 'wifi_password'>>) => {
    guard();
    if (mode === 'demo') {
      commitDemo((d) => ({ ...d, secret: { ...d.secret, ...patch } }));
      return;
    }
    setSecret((s) => (s ? { ...s, ...patch } : s));
    try {
      await track('house_secret', () => supabase!.from('house_secret').update(patch).eq('house_id', houseId));
    } catch (e) {
      report(e);
      throw e;
    }
  }, [mode, houseId, readOnly]);

  const value = useMemo<HouseStore>(() => ({
    mode, readOnly, status, error, house, secret, t, weatherCache,
    tz: house?.timezone || browserTimeZone(),
    insert, update, remove, restore, updateHouse, updateSecret, refresh: loadAll,
  }), [mode, readOnly, status, error, house, secret, t, weatherCache, insert, update, remove, restore, updateHouse, updateSecret, loadAll]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
