// News-channel ticker along the bottom of the TV: market prices, weather alerts, local headlines, scores and house news.
import { memo, useEffect, useRef, useState, type CSSProperties } from 'react';
import { useHouse } from '../lib/store';
import { fetchScores, mergeScores, type Score } from '../lib/scores';
import { pickupReminder, pickupsFor } from '../lib/pickup';
import { Markets } from './Markets';
import { fetchAlerts, fetchTickerCache, houseNews, type TickerCache, type TickerItem } from '../lib/ticker';

export const TICKER_HEIGHT = 76;
const SPEED = 130; // px per second on the 1920px stage
const SCORES_KEY = 'hh.scores.v1';
const SCORES_EVERY = 3 * 3600e3;

/** Run now and then every `ms`. Every source is optional: if one fails, the last good data stays up. */
function usePoll(fn: () => Promise<void>, ms: number, deps: unknown[]) {
  useEffect(() => {
    const run = () => { fn().catch(() => { /* optional */ }); };
    run();
    const iv = setInterval(run, ms);
    return () => clearInterval(iv);
  }, deps);
}

function readScores(): { at: number; list: Score[] } {
  try {
    const v = JSON.parse(localStorage.getItem(SCORES_KEY) || '');
    if (v && Array.isArray(v.list)) return v;
  } catch { /* nothing saved yet */ }
  return { at: 0, list: [] };
}

function useScores(tz: string): Score[] {
  const [list, setList] = useState<Score[]>(() => mergeScores(readScores().list, [], new Date()));
  usePoll(async () => {
    // Saved between reloads, so the nightly reload doesn't hammer the free scores service.
    if (Date.now() - readScores().at < SCORES_EVERY) return;
    const fresh = await fetchScores(tz);
    const merged = mergeScores(readScores().list, fresh, new Date());
    setList(merged);
    if (!fresh.length) return;
    try { localStorage.setItem(SCORES_KEY, JSON.stringify({ at: Date.now(), list: merged })); } catch { /* storage full or off */ }
  }, 30 * 60e3, [tz]);
  return list;
}

export default function Ticker({ now }: { now: Date }) {
  const { house, t, tz, mode } = useHouse();
  const [cache, setCache] = useState<TickerCache | null>(null);
  const [alerts, setAlerts] = useState<string[]>([]);
  const scores = useScores(tz);
  const lat = house ? house.lat : null;
  const lon = house ? house.lon : null;
  const houseId = house ? house.id : '';

  usePoll(async () => {
    if (mode !== 'demo' && houseId) setCache(await fetchTickerCache(houseId));
  }, 5 * 60e3, [mode, houseId]);
  usePoll(async () => {
    if (lat != null && lon != null) setAlerts(await fetchAlerts(lat, lon, tz));
  }, 5 * 60e3, [lat, lon, tz]);

  const city = house && house.city ? house.city.split(',')[0] : 'Local';
  const items: TickerItem[] = [];
  // Stale headlines (the fetch job has stopped) are worse than none.
  const newsFresh = cache && cache.fetched_at && now.getTime() - new Date(cache.fetched_at).getTime() < 24 * 3600e3;
  alerts.forEach((a) => items.push({ label: 'WEATHER ALERT', color: '#dc2626', icon: '🚨', text: a }));
  if (cache && newsFresh) cache.news.forEach((n) => items.push({ label: city.toUpperCase(), color: '#2563eb', icon: '📰', text: n.title, source: n.source || undefined }));
  if (mode === 'demo') items.push({ label: city.toUpperCase(), color: '#2563eb', icon: '📰', text: 'Local headlines appear here in your real house' });
  if (mode === 'demo') items.push({ label: 'SCORES', color: '#15803d', icon: '🐉', text: 'Stranahan Mighty Dragons boys basketball lost to Cardinal Gibbons 69-59 (Dec 15), 1-5 this season' });
  if (cache) cache.notes.forEach((n) => items.push({ label: 'SCORES', color: '#15803d', icon: n.icon, text: n.text }));
  scores.forEach((s) => items.push({ label: 'SCORES', color: '#15803d', icon: s.icon, text: s.text }));
  houseNews(t, tz, now, pickupReminder(pickupsFor(house), tz, now)).forEach((n) => items.push({ label: 'HOUSE NEWS', color: '#c2410c', icon: n.icon, text: n.text }));

  if (!items.length) return null;
  return <Track json={JSON.stringify(items)} />;
}

/** Only re-renders when the words change, so the scroll doesn't restart every time the clock ticks. */
const Track = memo(function Track({ json }: { json: string }) {
  const items: TickerItem[] = JSON.parse(json);
  const half = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [markets, setMarkets] = useState(false); // prices take up room only once they've loaded
  useEffect(() => {
    const measure = () => { if (half.current) setWidth(half.current.offsetWidth); };
    measure();
    const tm = setTimeout(measure, 3000); // again once the fonts have loaded
    return () => clearTimeout(tm);
  }, [json, markets]);

  const duration = `${Math.max(15, Math.round((width || 6000) / SPEED))}s`;
  const row = items.map((it, i) => (
    <span key={i}>
      {(i === 0 || items[i - 1].label !== it.label) && (
        <span style={{ background: it.color, padding: '8px 22px', marginRight: 30, borderRadius: 10, fontSize: 30, fontWeight: 900, letterSpacing: 2 }}>{it.label}</span>
      )}
      <span style={{ marginRight: 16 }}>{it.icon}</span>
      {it.text}
      {it.source && <span style={{ opacity: 0.65, fontSize: 30, marginLeft: 16 }}>{it.source}</span>}
      <span style={{ opacity: 0.4, margin: '0 34px' }}>•</span>
    </span>
  ));
  return (
    <div className="tv-ticker">
      <div className="tv-ticker-track" style={{ animationDuration: duration, WebkitAnimationDuration: duration } as CSSProperties}>
        {/* Each half is at least a screen wide, so a short list never leaves a gap. */}
        <div ref={half} style={{ minWidth: 1920 }}><Markets ready={markets} onLoad={() => setMarkets(true)} />{row}</div>
        <div style={{ minWidth: 1920 }} aria-hidden="true"><Markets ready={markets} onLoad={() => setMarkets(true)} />{row}</div>
      </div>
    </div>
  );
});
