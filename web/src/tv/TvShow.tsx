// The TV slideshow. Laid out on a fixed 1920x1080 stage (see TvApp), using flexbox + margins
// rather than newer CSS (flex gap, inset, etc.) so it renders on older smart-TV browsers.
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { choreSections, choreViews, groupByPerson, type ChoreView } from '../lib/chores';
import { clockParts, daysBetween, eventLabel, prettyDate, relativeDays, timeAgo, todayStr, upcoming, type Occurrence } from '../lib/dates';
import { balances, fmtMoney, settle } from '../lib/money';
import { mixed, photosForRound, photoUrl } from '../lib/photos';
import { useHouse } from '../lib/store';
import type { Person, Photo, WeatherData } from '../lib/types';
import { alpha, onColor, SHOW_FUN } from '../lib/util';
import { describe, fetchWeather, nextHours, temp } from '../lib/weather';
import { pickupReminder, pickupsFor } from '../lib/pickup';
import Ticker, { TICKER_HEIGHT } from './Ticker';
import words from '../lib/words.json';

const SLIDE_MS = 12000;
const shrink = `scale(${(1080 - TICKER_HEIGHT) / 1080})`;
const display: CSSProperties = { fontFamily: 'Fredoka, Nunito, sans-serif', fontWeight: 600 };

// ------------------------------------------------------------------ hooks

let cantFill = false;

/** Hides the browser's own bars. Browsers only allow this on a press, so the first press does it. False: nothing to do. */
function fillScreen(): boolean {
  const d = document as any;
  const root = document.documentElement as any;
  const ask = root.requestFullscreen || root.webkitRequestFullscreen;
  if (cantFill || !ask || d.fullscreenElement || d.webkitFullscreenElement || window.innerHeight >= window.screen.height - 2) return false;
  const failed = () => { cantFill = true; };
  try {
    const p = ask.call(root);
    if (p && p.catch) p.catch(failed);
  } catch {
    failed();
    return false;
  }
  return true;
}

function useNow(ms = 10000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const iv = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(iv);
  }, [ms]);
  return now;
}

/** Weather comes from the helper's cache in Supabase; if that's missing or stale, fetch Open-Meteo directly. */
function useWeather(): WeatherData | null {
  const { house, weatherCache } = useHouse();
  const [live, setLive] = useState<WeatherData | null>(null);
  const age = weatherCache ? Date.now() - new Date(weatherCache.fetched_at).getTime() : Infinity;
  const fresh = age < 3 * 3600e3;
  const lat = house?.lat;
  const lon = house?.lon;
  useEffect(() => {
    if (fresh || lat == null || lon == null) return;
    let stop = false;
    const load = () => fetchWeather(lat, lon).then((d) => !stop && setLive(d)).catch(() => { /* weather is optional */ });
    load();
    const iv = setInterval(load, 30 * 60e3);
    return () => {
      stop = true;
      clearInterval(iv);
    };
  }, [fresh, lat, lon]);
  if (lat == null) return null;
  if (fresh) return weatherCache!.data;
  return live || (age < 24 * 3600e3 ? weatherCache!.data : null);
}

/** Every couple of minutes, nudge everything a few pixels to avoid burn-in. */
function useDrift(range: number, ms: number) {
  const [d, setD] = useState({ x: 0, y: 0 });
  useEffect(() => {
    const iv = setInterval(() => setD({ x: Math.round((Math.random() * 2 - 1) * range), y: Math.round((Math.random() * 2 - 1) * range) }), ms);
    return () => clearInterval(iv);
  }, [range, ms]);
  return `translate(${d.x}px, ${d.y}px)`;
}

/** Loads photos ahead of time and says which are ready, so the TV never shows a half-loaded or missing one. */
function useLoaded(urls: string[]) {
  const [ready, setReady] = useState<Record<string, boolean>>({});
  useEffect(() => {
    urls.filter((u) => !ready[u]).forEach((u) => {
      const img = new Image();
      img.onload = () => setReady((r) => ({ ...r, [u]: true }));
      img.src = u;
    });
  }, [urls.join('|')]);
  return ready;
}

/** Asks the browser not to dim or start a screen saver. Ignored by browsers that can't. */
function useKeepAwake() {
  useEffect(() => {
    const ask = () => {
      const lock = (navigator as any).wakeLock;
      if (lock && document.visibilityState === 'visible') lock.request('screen').catch(() => { /* not allowed here */ });
    };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => document.removeEventListener('visibilitychange', ask);
  }, []);
}

// ------------------------------------------------------------------ show

interface Slide {
  key: string;
  title?: string;
  node?: ReactNode;
  photo?: string; // fills the screen instead of a node
}

export default function TvShow() {
  const { house, t, tz, status } = useHouse();
  const now = useNow();
  const weather = useWeather();
  const drift = useDrift(8, 120e3);
  const [cur, setCur] = useState('home');
  const [paused, setPaused] = useState(false);
  const [round, setRound] = useState(0); // trips around the slides so far
  const [seed] = useState(() => Math.floor(Math.random() * 1e9));
  useKeepAwake();

  const today = todayStr(tz, now);
  const people = t.person;
  const coming = upcoming(t.event, today, 30);
  const birthdays = coming.filter((o) => o.days === 0 && o.event.kind === 'birthday');
  const pickup = pickupReminder(pickupsFor(house), tz, now);
  const posted = t.announcement
    .filter((a) => !a.expires_at || new Date(a.expires_at) > now)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, pickup ? 3 : 4);
  const announcements = pickup ? [pickup, ...posted] : posted;
  const fun = t.fun_item.filter((f) => !f.done).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const chores = choreSections(choreViews(t.chore, t.chore_done, people, tz, now), today);

  const slides: Slide[] = [];
  if (birthdays.length) slides.push({ key: 'birthday', node: <BirthdaySlide list={birthdays} /> });
  slides.push({ key: 'home', node: <HomeSlide now={now} weather={weather} /> });
  if (announcements.length) slides.push({ key: 'news', title: '📣 Announcements', node: <AnnouncementsSlide list={announcements} now={now} /> });
  if (chores.due.length) slides.push({ key: 'chores', title: '✅ Chores today', node: <ChoresSlide chores={chores.due} /> });
  if (chores.week.length) slides.push({ key: 'weekly', title: '✅ Chores this week', node: <ChoresSlide chores={chores.week} /> });
  if (chores.month.length) slides.push({ key: 'monthly', title: '✅ Chores this month', node: <ChoresSlide chores={chores.month} /> });
  if (people.length > 1) slides.push({ key: 'money', title: '💸 Money', node: <MoneySlide /> });
  if (coming.length) slides.push({ key: 'dates', title: '📅 Coming up', node: <DatesSlide list={coming} /> });
  if (SHOW_FUN && fun.length) slides.push({ key: 'fun', title: '🎉 Fun together', node: <FunSlide items={fun.map((f) => f.title)} /> });

  const album = mixed(t.photo, seed);
  const every = house?.photo_every ?? 2;
  const photos = photosForRound(album, round, every);
  const loaded = useLoaded([...photos, ...photosForRound(album, round + 1, every)].map(photoUrl));
  photos.forEach((p: Photo) => {
    const url = photoUrl(p);
    if (loaded[url]) slides.push({ key: `photo-${p.id}`, photo: url });
  });

  const idx = Math.max(0, slides.findIndex((s) => s.key === cur));
  const slide = slides[idx];
  const keysSig = slides.map((s) => s.key).join(',');

  const go = (delta: number) => {
    if (delta > 0 && idx === slides.length - 1) setRound((r) => r + 1);
    setCur(slides[(idx + delta + slides.length) % slides.length].key);
  };

  useEffect(() => {
    if (paused) return;
    const tm = setTimeout(() => go(1), SLIDE_MS);
    return () => clearTimeout(tm);
  }, [cur, idx, paused, keysSig, round]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key || '';
      const code = e.keyCode;
      const ok = k === 'Enter' || code === 13;
      if (ok && fillScreen()) { /* that press was for full screen */ }
      else if (k === 'ArrowRight' || k === 'Right' || code === 39) go(1);
      else if (k === 'ArrowLeft' || k === 'Left' || code === 37) go(-1);
      else if (k === 'Enter' || k === ' ' || k === 'MediaPlayPause' || code === 13 || code === 179) setPaused((p) => !p);
      else return;
      e.preventDefault();
    };
    // A click or tap anywhere (mouse, touch screen, or a TV browser's pointer) moves to the next slide.
    const onClick = () => { if (!fillScreen()) go(1); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('click', onClick);
    };
  });

  const clock = clockParts(tz, now);
  const bg = house?.background_url;

  return (
    <>
      {bg ? (
        <>
          <div className="tv-bg" style={{ backgroundImage: `url("${bg}")` }} />
          <div className="tv-shade" />
        </>
      ) : (
        <div className="tv-bg tv-gradient" />
      )}

      {slide.photo && (
        <div key={slide.key} className="anim-fade" style={{ position: 'absolute', top: 0, left: 0, width: 1920, height: 1080 - TICKER_HEIGHT, overflow: 'hidden', background: '#0b1020' }}>
          {/* A faint, zoomed copy fills the sides of photos that aren't widescreen. */}
          <div className="tv-bg" style={{ backgroundImage: `url("${slide.photo}")`, opacity: 0.3 }} />
          <div className="tv-bg" style={{ backgroundImage: `url("${slide.photo}")`, backgroundSize: 'contain', backgroundRepeat: 'no-repeat' }} />
          <div style={{ position: 'absolute', right: 50, bottom: 30, padding: '8px 28px', borderRadius: 30, background: 'rgba(8,12,28,0.55)', fontSize: 52, ...display }}>
            {clock.time}<span style={{ fontSize: 32 }}>{clock.ampm}</span>
          </div>
        </div>
      )}

      {/* Slides are designed for the full 1080px, so shrink them slightly to make room for the ticker. */}
      <div style={{ position: 'absolute', top: 0, left: 0, width: 1920, height: 1080, transform: shrink, WebkitTransform: shrink, transformOrigin: '50% 0', WebkitTransformOrigin: '50% 0' } as CSSProperties}>
      <div className="tv-drift" style={{ position: 'absolute', top: 0, left: 0, width: 1920, height: 1080, transform: drift, WebkitTransform: drift } as CSSProperties}>
        {status === 'loading' ? (
          <Center><span style={{ fontSize: 140 }}>🏡</span></Center>
        ) : !slide.photo && (
          <div key={slide.key} className="anim-fade" style={{ position: 'absolute', top: 0, left: 0, width: 1920, height: 1000 }}>
            {slide.title && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '70px 110px 0' }}>
                <div className="tv-title">{slide.title}</div>
                <div style={{ fontSize: 56, opacity: 0.85, ...display }}>
                  {weather?.current && <span style={{ marginRight: 40 }}>{describe(weather.current.weather_code, weather.current.is_day !== 0).icon} {temp(weather.current.temperature_2m, house?.temp_unit || 'celsius')}</span>}
                  {clock.time}<span style={{ fontSize: 36 }}>{clock.ampm}</span>
                </div>
              </div>
            )}
            <div style={{ position: 'absolute', top: slide.title ? 220 : 0, left: 0, right: 0, bottom: 0, padding: slide.title ? '0 110px' : 0 }}>{slide.node}</div>
          </div>
        )}

        {/* progress dots */}
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 44, textAlign: 'center' }}>
          {slides.map((s, i) => (
            <span
              key={s.key}
              style={{
                display: 'inline-block', height: 16, width: i === idx ? 56 : 16, borderRadius: 8, margin: '0 8px',
                background: i === idx ? '#fff' : 'rgba(255,255,255,0.35)', transition: 'width 0.4s ease', WebkitTransition: 'width 0.4s ease',
              } as CSSProperties}
            />
          ))}
          {paused && <span style={{ marginLeft: 24, fontSize: 30, fontWeight: 800, verticalAlign: 'middle', opacity: 0.9 }}>⏸ Paused</span>}
        </div>
      </div>
      </div>

      {status !== 'loading' && <Ticker now={now} />}
    </>
  );
}

function Center({ children }: { children: ReactNode }) {
  return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', flexDirection: 'column', textAlign: 'center' }}>{children}</div>;
}

function Dot({ person, size = 48 }: { person: Person | null | undefined; size?: number }) {
  const color = person?.color || '#94a3b8';
  return (
    <span
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: size, height: size, borderRadius: size / 2,
        background: color, color: onColor(color), fontWeight: 800, fontSize: size * 0.5, flexShrink: 0, verticalAlign: 'middle',
      }}
    >
      {person ? person.name.slice(0, 1).toUpperCase() : '?'}
    </span>
  );
}

// ------------------------------------------------------------------ 1. home

function HomeSlide({ now, weather }: { now: Date; weather: WeatherData | null }) {
  const { house, t, tz } = useHouse();
  const clockDrift = useDrift(14, 60e3);
  const clock = clockParts(tz, now);
  const today = todayStr(tz, now);
  // Counts days without restarting each year, so every word gets a turn. The list is ordered to keep similar words weeks apart.
  const word = words[daysBetween('1970-01-01', today) % words.length];
  const dinner = t.dinner_pick.find((d) => d.date === today);
  const unit = house?.temp_unit || 'celsius';

  return (
    <div style={{ display: 'flex', height: '100%', padding: '90px 110px 60px' }}>
      <div style={{ flex: '1 1 0', display: 'flex', flexDirection: 'column', justifyContent: 'center', marginRight: 70 }}>
        <div className="tv-drift" style={{ transform: clockDrift, WebkitTransform: clockDrift } as CSSProperties}>
          <div style={{ fontSize: 54, fontWeight: 700, opacity: 0.8 }}>{house?.name}</div>
          <div style={{ ...display, fontSize: 280, lineHeight: 1 }}>
            {clock.time}
            <span style={{ fontSize: 90, marginLeft: 16 }}>{clock.ampm}</span>
          </div>
          <div style={{ ...display, fontSize: 72, marginTop: 10 }}>{prettyDate(today, true)}</div>
        </div>
        {dinner && (
          <div className="tv-card" style={{ marginTop: 60, padding: '30px 40px', display: 'flex', alignItems: 'center' }}>
            <span style={{ fontSize: 80, marginRight: 30 }}>🍽️</span>
            <div>
              <div style={{ fontSize: 36, opacity: 0.8, fontWeight: 700 }}>Tonight's dinner</div>
              <div style={{ ...display, fontSize: 64 }}>{dinner.meal}</div>
            </div>
          </div>
        )}
      </div>

      <div style={{ width: 760, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        {weather?.current && (
          <div className="tv-card" style={{ padding: '36px 44px', marginBottom: 40 }}>
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <span style={{ fontSize: 130, lineHeight: 1, marginRight: 30 }}>{describe(weather.current.weather_code, weather.current.is_day !== 0).icon}</span>
              <div style={{ flex: 1 }}>
                <div style={{ ...display, fontSize: 110, lineHeight: 1 }}>{temp(weather.current.temperature_2m, unit)}</div>
                <div style={{ fontSize: 36, opacity: 0.85 }}>{describe(weather.current.weather_code).label}{house?.city ? ` · ${house.city.split(',')[0]}` : ''}</div>
              </div>
              {weather.daily && (
                <div style={{ textAlign: 'right', fontSize: 40, fontWeight: 800 }}>
                  <div>H {temp(weather.daily.temperature_2m_max[0], unit)}</div>
                  <div style={{ opacity: 0.7 }}>L {temp(weather.daily.temperature_2m_min[0], unit)}</div>
                </div>
              )}
            </div>
            <div style={{ display: 'flex', marginTop: 28, justifyContent: 'space-between' }}>
              {nextHours(weather, 5, 2).map((h) => (
                <div key={h.label} style={{ textAlign: 'center', fontSize: 32 }}>
                  <div style={{ opacity: 0.75, fontWeight: 700 }}>{h.label}</div>
                  <div style={{ fontSize: 52 }}>{describe(h.code).icon}</div>
                  <div style={{ fontWeight: 800 }}>{temp(h.temp, unit)}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="tv-card" style={{ padding: '36px 44px' }}>
          <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: 3, opacity: 0.75 }}>WORD OF THE DAY</div>
          <div style={{ ...display, fontSize: 76, lineHeight: 1.1, marginTop: 6, wordBreak: 'break-word' }}>{word.w}</div>
          <div style={{ fontSize: 32, fontStyle: 'italic', opacity: 0.8 }}>{word.p}</div>
          <div style={{ fontSize: 38, marginTop: 14 }}>{word.d}</div>
          <div style={{ fontSize: 32, marginTop: 14, opacity: 0.8 }}>“{word.e}”</div>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ birthday takeover

function BirthdaySlide({ list }: { list: Occurrence[] }) {
  return (
    <Center>
      <div style={{ fontSize: 180, lineHeight: 1 }}>🎂🎉🎈</div>
      {list.map((o) => (
        <div key={o.event.id} style={{ marginTop: 30 }}>
          <div style={{ ...display, fontSize: 130, lineHeight: 1.05 }}>Happy birthday, {o.event.title.replace(/'s birthday$/i, '')}!</div>
          {o.turns && <div style={{ fontSize: 64, fontWeight: 800, opacity: 0.9, marginTop: 10 }}>Turning {o.turns} today</div>}
        </div>
      ))}
    </Center>
  );
}

// ------------------------------------------------------------------ 2. announcements

function AnnouncementsSlide({ list, now }: { list: { id: string; text: string; author_id: string | null; created_at: string }[]; now: Date }) {
  const { t } = useHouse();
  const big = list.length <= 2;
  return (
    <div>
      {list.map((a) => {
        const p = t.person.find((x) => x.id === a.author_id);
        return (
          <div key={a.id} className="tv-card" style={{ padding: big ? '40px 50px' : '26px 44px', marginBottom: 28, borderLeft: `16px solid ${a.author_id ? p?.color || '#94a3b8' : '#f97316'}` }}>
            <div className="tv-clamp-2" style={{ fontSize: big ? 64 : 48, fontWeight: 800, lineHeight: 1.2 }}>{a.text}</div>
            <div style={{ fontSize: 32, marginTop: 12, opacity: 0.8, display: 'flex', alignItems: 'center' }}>
              {a.author_id ? <Dot person={p} size={40} /> : <span style={{ fontSize: 36 }}>🏠</span>}
              <span style={{ marginLeft: 14, fontWeight: 700 }}>{a.author_id ? p?.name || 'Someone' : 'The House'}</span>
              <span style={{ marginLeft: 14 }}>· {timeAgo(a.created_at, now)}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------ 3 & 4. chores

function ChoresSlide({ chores }: { chores: ChoreView[] }) {
  const { t } = useHouse();
  const done = chores.filter((c) => c.doneRow).length;
  const groups = groupByPerson(chores, t.person);
  const maxRows = Math.max(...groups.map((g) => g.chores.length));
  const rowFont = maxRows > 7 ? 34 : 40;
  const limit = 10;

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 40 }}>
        <div style={{ ...display, fontSize: 56, marginRight: 40, whiteSpace: 'nowrap' }}>{done} of {chores.length} done</div>
        <div className="tv-bar" style={{ flex: 1 }}>
          <div style={{ width: `${chores.length ? (done / chores.length) * 100 : 0}%`, background: done === chores.length ? '#22c55e' : '#f97316' }} />
        </div>
      </div>
      <div style={{ display: 'flex' }}>
        {groups.map((g, gi) => {
          const color = g.person?.color || '#94a3b8';
          const gDone = g.chores.filter((c) => c.doneRow).length;
          return (
            <div key={g.person?.id || 'anyone'} className="tv-card" style={{ flex: '1 1 0', minWidth: 0, marginLeft: gi ? 30 : 0, padding: '28px 32px', borderTop: `12px solid ${color}` }}>
              <div style={{ display: 'flex', alignItems: 'center', marginBottom: 18 }}>
                <Dot person={g.person} size={56} />
                <span style={{ ...display, fontSize: 52, marginLeft: 18, flex: 1, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{g.person?.name || 'Anyone'}</span>
                <span style={{ fontSize: 36, fontWeight: 800, opacity: 0.8 }}>{gDone}/{g.chores.length}</span>
              </div>
              {g.chores.slice(0, limit).map((c) => {
                const isDone = !!c.doneRow;
                return (
                  <div key={c.id} style={{ display: 'flex', alignItems: 'center', fontSize: rowFont, padding: '8px 0', opacity: isDone ? 0.6 : 1 }}>
                    <span
                      style={{
                        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: rowFont + 8, height: rowFont + 8, flexShrink: 0,
                        borderRadius: (rowFont + 8) / 2, border: `5px solid ${color}`, background: isDone ? color : alpha(color, 0.12),
                        color: onColor(color), fontWeight: 900, fontSize: rowFont * 0.7, marginRight: 18,
                      }}
                    >
                      {isDone ? '✓' : ''}
                    </span>
                    <span style={{ fontWeight: 700, textDecoration: isDone ? 'line-through' : 'none', lineHeight: 1.15 }}>{c.name}{c.status === 'overdue' && <span style={{ color: '#fca5a5', fontSize: rowFont * 0.75, marginLeft: 14, whiteSpace: 'nowrap' }}>overdue</span>}</span>
                  </div>
                );
              })}
              {g.chores.length > limit && <div style={{ fontSize: 32, opacity: 0.75, marginTop: 6 }}>+ {g.chores.length - limit} more</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ 5. money

function MoneySlide() {
  const { t } = useHouse();
  const debts = settle(balances(t.expense, t.person.map((p) => p.id)));
  const p = (id: string) => t.person.find((x) => x.id === id);
  if (debts.length === 0) {
    return (
      <Center>
        <div style={{ fontSize: 180, marginTop: -160 }}>🤝</div>
        <div style={{ ...display, fontSize: 110 }}>Everyone's square!</div>
      </Center>
    );
  }
  return (
    <div>
      {debts.slice(0, 5).map((d) => (
        <div key={d.from + d.to} className="tv-card" style={{ display: 'flex', alignItems: 'center', padding: '30px 50px', marginBottom: 28 }}>
          <Dot person={p(d.from)} size={80} />
          <div style={{ flex: 1, marginLeft: 36, fontSize: 64, fontWeight: 800 }}>
            {p(d.from)?.name} <span style={{ opacity: 0.7, fontWeight: 600 }}>owes</span> {p(d.to)?.name}
          </div>
          <div style={{ ...display, fontSize: 96 }}>{fmtMoney(d.cents)}</div>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ 6. coming up

function DatesSlide({ list }: { list: Occurrence[] }) {
  return (
    <div>
      {list.slice(0, 6).map((o) => (
        <div key={o.event.id} className="tv-card" style={{ display: 'flex', alignItems: 'center', padding: '20px 44px', marginBottom: 20 }}>
          <span style={{ fontSize: 72, marginRight: 34 }}>{o.event.kind === 'birthday' ? '🎂' : '📅'}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 54, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{eventLabel(o.event)}</div>
            <div style={{ fontSize: 34, opacity: 0.8 }}>{prettyDate(o.date, true)}{o.turns ? ` · turns ${o.turns}` : ''}</div>
          </div>
          <div
            style={{
              ...display, fontSize: 52, padding: '8px 34px', borderRadius: 40, whiteSpace: 'nowrap',
              background: o.days === 0 ? '#f97316' : o.days <= 7 ? 'rgba(249,115,22,0.35)' : 'rgba(255,255,255,0.15)',
            }}
          >
            {relativeDays(o.days)}
          </div>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ 7. fun list

function FunSlide({ items }: { items: string[] }) {
  const shown = items.slice(0, 10);
  const half = Math.ceil(shown.length / 2);
  const col = (list: string[], first: boolean) => (
    <div style={{ flex: '1 1 0', minWidth: 0, marginLeft: first ? 0 : 40 }}>
      {list.map((title) => (
        <div key={title} className="tv-card" style={{ display: 'flex', alignItems: 'center', padding: '24px 36px', marginBottom: 24 }}>
          <span style={{ fontSize: 56, marginRight: 24 }}>✨</span>
          <span className="tv-clamp-2" style={{ fontSize: 46, fontWeight: 800, lineHeight: 1.2 }}>{title}</span>
        </div>
      ))}
    </div>
  );
  return (
    <div style={{ display: 'flex' }}>
      {col(shown.slice(0, half), true)}
      {shown.length > 1 && col(shown.slice(half), false)}
    </div>
  );
}
