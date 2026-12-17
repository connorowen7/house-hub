// House Hub helper: a tiny always-on service with scheduled jobs.
//   1. keep-awake (daily): touch every listed Supabase project so free-plan projects never pause
//   2. weather (hourly):   fetch Open-Meteo for each house and cache it in Supabase for the TV
// Exposes GET /health for Render's health check.
//
// Holds the Supabase *service role* key. Never ship that key to the browser.
import { createServer } from 'node:http';
import { Cron } from 'croner';

// ------------------------------------------------------------------ config

const env = (name: string, fallback?: string) => {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === '') throw new Error(`Missing env var ${name}`);
  return v;
};

interface Project {
  name: string;
  url: string;
  key: string;
}

const main: Project = {
  name: 'house-hub',
  url: env('SUPABASE_URL').replace(/\/+$/, ''),
  key: env('SUPABASE_SERVICE_ROLE_KEY'),
};

/** Extra projects to keep awake: "name|https://xyz.supabase.co|service-role-key;name2|url|key" */
function extraProjects(): Project[] {
  const raw = process.env.KEEPALIVE_PROJECTS || '';
  return raw
    .split(/[;\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((entry, i) => {
      const parts = entry.split('|').map((p) => p.trim());
      if (parts.length === 2) return { name: `extra-${i + 1}`, url: parts[0].replace(/\/+$/, ''), key: parts[1] };
      if (parts.length === 3) return { name: parts[0], url: parts[1].replace(/\/+$/, ''), key: parts[2] };
      throw new Error(`KEEPALIVE_PROJECTS entry ${i + 1} should be "name|url|key"`);
    });
}

const projects = [main, ...extraProjects()];
const KEEPALIVE_CRON = process.env.KEEPALIVE_CRON || '0 6 * * *'; // daily, 06:00 UTC
const WEATHER_CRON = process.env.WEATHER_CRON || '2 * * * *'; // hourly, at :02
const PORT = parseInt(process.env.PORT || '10000', 10);

// ------------------------------------------------------------------ logging + status

const status: Record<string, { lastRun?: string; ok?: boolean; detail?: string }> = { keepalive: {}, weather: {} };

const log = (job: string, msg: string) => console.log(`${new Date().toISOString()} [${job}] ${msg}`);
const fail = (job: string, msg: string) => console.error(`${new Date().toISOString()} [${job}] ERROR ${msg}`);

async function runJob(job: string, fn: () => Promise<string>) {
  const started = Date.now();
  try {
    const detail = await fn();
    status[job] = { lastRun: new Date().toISOString(), ok: true, detail };
    log(job, `ok in ${Date.now() - started}ms: ${detail}`);
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    status[job] = { lastRun: new Date().toISOString(), ok: false, detail };
    fail(job, detail);
  }
}

// ------------------------------------------------------------------ Supabase REST helpers

function headers(p: Project, extra: Record<string, string> = {}) {
  return { apikey: p.key, Authorization: `Bearer ${p.key}`, 'Content-Type': 'application/json', ...extra };
}

async function rest(p: Project, path: string, init: RequestInit = {}) {
  const res = await fetch(`${p.url}/rest/v1/${path}`, { ...init, signal: AbortSignal.timeout(20000) });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const err = new Error(`${p.name}: ${init.method || 'GET'} ${path} -> ${res.status} ${body.slice(0, 200)}`) as Error & { status: number };
    err.status = res.status;
    throw err;
  }
  return res;
}

// ------------------------------------------------------------------ job 1: keep-awake

async function keepAwake(): Promise<string> {
  const results: string[] = [];
  const errors: string[] = [];
  for (const p of projects) {
    try {
      // Upsert a row in a tiny keepalive table: a real write, which definitely counts as activity.
      await rest(p, 'keepalive', {
        method: 'POST',
        headers: headers(p, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
        body: JSON.stringify({ id: 'house-hub-helper', pinged_at: new Date().toISOString() }),
      });
      results.push(`${p.name}: upserted`);
    } catch (e) {
      const st = (e as { status?: number }).status;
      if (st === 404 || st === 400) {
        // That project has no keepalive table: fall back to a plain query of its API schema.
        try {
          await rest(p, '', { headers: headers(p) });
          results.push(`${p.name}: pinged (no keepalive table)`);
        } catch (e2) {
          errors.push(e2 instanceof Error ? e2.message : String(e2));
        }
      } else {
        errors.push(e instanceof Error ? e.message : String(e));
      }
    }
  }
  if (errors.length) throw new Error(`${errors.join(' | ')} (succeeded: ${results.join(', ') || 'none'})`);
  return results.join(', ');
}

// ------------------------------------------------------------------ job 2: weather cache

function openMeteoUrl(lat: number, lon: number) {
  // Keep in sync with web/src/lib/weather.ts. Temperatures are always °C; the TV converts.
  return (
    'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${lat}&longitude=${lon}` +
    '&current=temperature_2m,weather_code,is_day' +
    '&hourly=temperature_2m,weather_code' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min' +
    '&timezone=auto&forecast_days=2'
  );
}

async function refreshWeather(): Promise<string> {
  const res = await rest(main, 'house?select=id,name,lat,lon&lat=not.is.null&lon=not.is.null', { headers: headers(main) });
  const houses = (await res.json()) as { id: string; name: string; lat: number; lon: number }[];
  if (!houses.length) return 'no houses with a location yet (set a city in the app)';
  const done: string[] = [];
  for (const h of houses) {
    const wr = await fetch(openMeteoUrl(h.lat, h.lon), { signal: AbortSignal.timeout(20000) });
    if (!wr.ok) throw new Error(`Open-Meteo ${wr.status} for ${h.name}`);
    const data = await wr.json();
    await rest(main, 'weather_cache', {
      method: 'POST',
      headers: headers(main, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
      body: JSON.stringify({ house_id: h.id, data, fetched_at: new Date().toISOString() }),
    });
    done.push(`${h.name} ${Math.round(data?.current?.temperature_2m)}°C`);
  }
  return done.join(', ');
}

// ------------------------------------------------------------------ schedule + health server

const jobs = [
  new Cron(KEEPALIVE_CRON, { protect: true, timezone: 'UTC' }, () => runJob('keepalive', keepAwake)),
  new Cron(WEATHER_CRON, { protect: true, timezone: 'UTC' }, () => runJob('weather', refreshWeather)),
];

createServer((req, res) => {
  if (req.url === '/health' || req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, projects: projects.map((p) => p.name), jobs: status, next: jobs.map((j) => j.nextRun()?.toISOString()) }));
    return;
  }
  res.writeHead(404).end();
}).listen(PORT, () => {
  log('server', `listening on :${PORT}; keeping ${projects.length} project(s) awake; keepalive "${KEEPALIVE_CRON}", weather "${WEATHER_CRON}" (UTC)`);
  // Run both once at boot so a fresh deploy has data straight away.
  runJob('keepalive', keepAwake);
  runJob('weather', refreshWeather);
});
