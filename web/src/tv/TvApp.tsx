import { useEffect, useState } from 'react';
import { DEMO_HOUSE_ID } from '../lib/demo';
import { HouseProvider } from '../lib/store';
import { ensureSession, errorMessage, supabase, supabaseConfigured } from '../lib/supabase';
import TvShow from './TvShow';

const LOADED_AT = Date.now();
/** Once a TV has connected it remembers its token, so plain /tv is enough from then on. */
const LS_TOKEN = 'hh.tvToken';

/** Reload once a night (~4am device time) to pick up new deploys and clear memory creep. */
function useNightlyReload() {
  useEffect(() => {
    const iv = setInterval(() => {
      const d = new Date();
      if (d.getHours() === 4 && d.getMinutes() < 10 && Date.now() - LOADED_AT > 3 * 3600e3) location.reload();
    }, 60e3);
    return () => clearInterval(iv);
  }, []);
}

/** Scale the 1920x1080 stage to whatever size the TV browser reports, centered in any space left over. */
function useStageScale() {
  const calc = () => {
    const scale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    const x = Math.round((window.innerWidth - 1920 * scale) / 2);
    const y = Math.round((window.innerHeight - 1080 * scale) / 2);
    return `translate(${x}px, ${y}px) scale(${scale})`;
  };
  const [transform, setTransform] = useState(calc);
  useEffect(() => {
    const onResize = () => setTransform(calc());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return transform;
}

export default function TvApp() {
  const params = new URLSearchParams(location.search);
  const demo = params.has('demo') || params.get('token') === 'demo';
  const token = params.get('token') || localStorage.getItem(LS_TOKEN) || '';
  const [houseId, setHouseId] = useState<string | null>(demo ? DEMO_HOUSE_ID : null);
  const [error, setError] = useState<string | null>(null);
  const transform = useStageScale();
  useNightlyReload();

  useEffect(() => {
    document.title = 'House Hub TV';
    if (demo) return;
    if (!supabaseConfigured) {
      setError('Supabase is not configured for this site.');
      return;
    }
    if (!token) {
      setError('This TV isn’t signed in yet.');
      return;
    }
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout>;
    const connect = async (attempt: number) => {
      try {
        await ensureSession();
        const { data, error } = await supabase!.rpc('register_display', { p_token: token });
        if (error) throw error;
        localStorage.setItem(LS_TOKEN, token);
        if (!cancelled) {
          setHouseId(data as string);
          setError(null);
        }
      } catch (e) {
        if (cancelled) return;
        const msg = errorMessage(e);
        setError(msg);
        // Wi-Fi drops after a power cut etc.: keep trying, slower each time (max 5 min).
        if (/Unknown display token/i.test(msg)) localStorage.removeItem(LS_TOKEN);
        else retry = setTimeout(() => connect(attempt + 1), Math.min(300e3, 5e3 * Math.pow(2, attempt)));
      }
    };
    connect(0);
    return () => {
      cancelled = true;
      clearTimeout(retry);
    };
  }, [token, demo]);

  return (
    <div className="tv-root">
      <div className="tv-stage" style={{ transform, WebkitTransform: transform } as any}>
        {houseId ? (
          <HouseProvider mode={demo ? 'demo' : 'live'} houseId={houseId} readOnly>
            <TvShow />
          </HouseProvider>
        ) : (
          <div className="tv-bg tv-gradient">
            <div style={{ padding: 120, textAlign: 'center', paddingTop: 360 }}>
              <div style={{ fontSize: 140 }}>🏡</div>
              <div className="tv-title">House Hub</div>
              <p style={{ marginTop: 32, opacity: 0.85 }}>{error || 'Connecting…'}</p>
              {error && supabaseConfigured && (
                <p style={{ marginTop: 48 }}>
                  <a href="/" autoFocus style={{ display: 'inline-block', padding: '24px 48px', borderRadius: 24, background: '#fff', color: '#c2410c', fontWeight: 700 }}>
                    Enter the house code
                  </a>
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
