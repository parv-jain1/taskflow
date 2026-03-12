/**
 * db.js — Supabase client singleton
 *
 * Uses the SERVICE ROLE KEY so the backend can bypass RLS policies
 * and manage data freely. Never expose this key to the browser.
 *
 * All controllers import `supabase` from this file.
 */

const { createClient } = require('@supabase/supabase-js');

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
  console.error('❌  SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env');
  process.exit(1);
}

const supabase = createClient(url, key, {
  auth: {
    // We manage auth ourselves with JWT — disable Supabase Auth auto-refresh
    autoRefreshToken : false,
    persistSession   : false,
    detectSessionInUrl: false,
  },
});

module.exports = supabase;
