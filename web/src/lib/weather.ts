import type { WeatherData } from './types';

/** Same query the helper server uses, so cached and live data look identical. Always °C. */
export function openMeteoUrl(lat: number, lon: number): string {
  return (
    'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${lat}&longitude=${lon}` +
    '&current=temperature_2m,weather_code,is_day' +
    '&hourly=temperature_2m,weather_code' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min' +
    '&timezone=auto&forecast_days=2'
  );
}

export async function fetchWeather(lat: number, lon: number): Promise<WeatherData> {
  const res = await fetch(openMeteoUrl(lat, lon));
  if (!res.ok) throw new Error(`Weather ${res.status}`);
  return res.json();
}

export interface GeoResult {
  name: string;
  latitude: number;
  longitude: number;
  timezone: string;
  country?: string;
  admin1?: string;
}

export async function geocode(query: string): Promise<GeoResult[]> {
  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&name=${encodeURIComponent(query)}`);
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  const json = await res.json();
  return json.results || [];
}

export function temp(c: number | undefined, unit: 'celsius' | 'fahrenheit'): string {
  if (c === undefined || c === null || isNaN(c)) return '–';
  return `${Math.round(unit === 'fahrenheit' ? c * 1.8 + 32 : c)}°`;
}

/** WMO weather code → emoji + label. */
export function describe(code: number | undefined, isDay = true): { icon: string; label: string } {
  if (code === undefined) return { icon: '🌡️', label: '' };
  if (code === 0) return { icon: isDay ? '☀️' : '🌙', label: 'Clear' };
  if (code === 1) return { icon: isDay ? '🌤️' : '🌙', label: 'Mostly clear' };
  if (code === 2) return { icon: '⛅', label: 'Partly cloudy' };
  if (code === 3) return { icon: '☁️', label: 'Cloudy' };
  if (code === 45 || code === 48) return { icon: '🌫️', label: 'Foggy' };
  if (code >= 51 && code <= 57) return { icon: '🌦️', label: 'Drizzle' };
  if (code >= 61 && code <= 67) return { icon: '🌧️', label: 'Rain' };
  if (code >= 71 && code <= 77) return { icon: '🌨️', label: 'Snow' };
  if (code >= 80 && code <= 82) return { icon: '🌦️', label: 'Showers' };
  if (code === 85 || code === 86) return { icon: '🌨️', label: 'Snow showers' };
  if (code >= 95) return { icon: '⛈️', label: 'Thunderstorms' };
  return { icon: '🌡️', label: '' };
}

/** The next `count` hourly slots after now, `step` hours apart. */
export function nextHours(w: WeatherData, count = 5, step = 2): { label: string; temp: number; code: number }[] {
  if (!w.hourly || !w.current) return [];
  const { time, temperature_2m, weather_code } = w.hourly;
  let i = 0;
  while (i < time.length && time[i] <= w.current.time) i++;
  const out: { label: string; temp: number; code: number }[] = [];
  for (let k = i; k < time.length && out.length < count; k += step) {
    const h = parseInt(time[k].slice(11, 13), 10);
    out.push({ label: `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`, temp: temperature_2m[k], code: weather_code[k] });
  }
  return out;
}
