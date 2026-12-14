/// <reference types="vite/client" />
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

export const isSupabaseFrontendConfigured = Boolean(
  /^https?:\/\//i.test(supabaseUrl) && supabaseAnonKey.length > 0
);

export const supabase = isSupabaseFrontendConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;
