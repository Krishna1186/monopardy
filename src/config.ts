// Single place that reads deploy-time configuration.
// Vite inlines VITE_* variables at build time, so changing them on Vercel
// requires a redeploy.

const url = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

export const supabaseConfig = url && anonKey ? { url, anonKey } : null;

/** 'supabase' when both env vars are set, otherwise same-browser 'local' mode. */
export const realtimeMode: 'supabase' | 'local' = supabaseConfig ? 'supabase' : 'local';
