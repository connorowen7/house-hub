import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseConfigured = !!(url && anonKey);

export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(url!, anonKey!, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'hh.auth' },
    })
  : null;

/** Every device (phone or TV) gets an anonymous Supabase user, remembered on the device. */
export async function ensureSession() {
  if (!supabase) throw new Error('Supabase is not configured');
  const { data } = await supabase.auth.getSession();
  if (data.session) return data.session;
  const res = await supabase.auth.signInAnonymously();
  if (res.error) {
    throw new Error(
      res.error.message.toLowerCase().includes('anonymous')
        ? 'Anonymous sign-ins are disabled. Turn them on in Supabase → Authentication → Sign In / Providers.'
        : res.error.message,
    );
  }
  return res.data.session!;
}

export function errorMessage(e: unknown): string {
  if (!e) return 'Something went wrong';
  if (typeof e === 'string') return e;
  const m = (e as { message?: string }).message;
  return m || 'Something went wrong';
}
