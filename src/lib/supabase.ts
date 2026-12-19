import { createClient } from '@supabase/supabase-js';

const DEFAULT_SUPABASE_URL = 'https://aqfpxluhifhekjulxxdz.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_JlvhQtCxoDAckWUv46TXfw_CR2PqVAo';

const envUrl =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL
    ? String(import.meta.env.VITE_SUPABASE_URL).trim()
    : '';

const envAnonKey =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_ANON_KEY
    ? String(import.meta.env.VITE_SUPABASE_ANON_KEY).trim()
    : '';

export const SUPABASE_URL = envUrl || DEFAULT_SUPABASE_URL;
export const SUPABASE_ANON_KEY = envAnonKey || DEFAULT_SUPABASE_ANON_KEY;

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});
