import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const supabase: SupabaseClient | null = (supabaseUrl && supabaseAnonKey)
  ? (() => {
      try {
        return createClient(supabaseUrl, supabaseAnonKey);
      } catch (error) {
        console.error("Invalid Supabase configuration:");
        return null;
      }
    })()
  : null;

if (!supabase && typeof window === 'undefined') {
  console.warn('Supabase credentials are missing in environment. Supabase client is not initialized.');
}
