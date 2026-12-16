/**
 * Server-Side Supabase Client (Node.js / Express context only)
 * 
 * SECURITY DIRECTIVE:
 * This module is STRICTLY for server-side use. It accesses process.env.SUPABASE_SERVICE_ROLE_KEY.
 * It is NEVER bundled or exposed to the client-side browser.
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';

let serverSupabaseClient: SupabaseClient | null = null;
let publicAuthSupabaseClient: SupabaseClient | null = null;

export function getServerSupabase(): SupabaseClient | null {
  if (serverSupabaseClient) {
    return serverSupabaseClient;
  }

  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!url || !serviceKey) {
    return null;
  }

  try {
    serverSupabaseClient = createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    return serverSupabaseClient;
  } catch (err) {
    console.error('[Server Supabase] Failed to initialize server client:', err);
    return null;
  }
}

export function getPublicAuthSupabase(): SupabaseClient | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const anonKey = (process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '').trim();

  if (!url || !anonKey) {
    return null;
  }

  try {
    return createClient(url, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  } catch (err) {
    console.error('[Server Supabase] Failed to initialize public auth client:', err);
    return null;
  }
}

export function getServerAuthVerificationClient(): SupabaseClient | null {
  const publicClient = getPublicAuthSupabase();
  if (publicClient) return publicClient;

  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !serviceKey) {
    return null;
  }

  try {
    return createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  } catch (err) {
    console.error('[Server Supabase] Failed to initialize fallback auth verification client:', err);
    return null;
  }
}
