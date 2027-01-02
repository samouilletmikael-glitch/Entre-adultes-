import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

function isValidHttpUrl(value: string | undefined): value is string {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const isSupabaseConfigured =
  isValidHttpUrl(supabaseUrl) && Boolean(supabaseAnonKey && supabaseAnonKey.length > 20);

/**
 * Client Supabase initialisé uniquement si les variables d'environnement
 * de votre projet existant sont renseignées (VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY).
 * Aucune configuration existante n'est écrasée et aucun nouveau projet n'est créé.
 */
export const supabase: SupabaseClient | null =
  isValidHttpUrl(supabaseUrl) && supabaseAnonKey && supabaseAnonKey.length > 20
    ? createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: true,
          flowType: 'pkce',
        },
      })
    : null;
