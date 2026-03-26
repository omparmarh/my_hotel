// js/supabase.js — Supabase client initialization
// Reads SUPABASE_URL and SUPABASE_ANON_KEY from window (injected by env or config)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// These values MUST be set in a <script> block in index.html OR replaced at build time.
// For local dev, create a js/config.js that sets window.SUPABASE_URL and window.SUPABASE_ANON_KEY
// For production, use Netlify/Vercel env variable injection.
const SUPABASE_URL  = window.SUPABASE_URL  || 'https://your-project.supabase.co';
const SUPABASE_ANON_KEY = window.SUPABASE_ANON_KEY || 'your-anon-key';

if (SUPABASE_URL === 'https://your-project.supabase.co') {
  console.warn(
    '[My-Hotel] Supabase URL not configured. ' +
    'Create /js/config.js with: window.SUPABASE_URL and window.SUPABASE_ANON_KEY'
  );
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
  realtime: {
    params: { eventsPerSecond: 10 },
  },
});

export default supabase;
