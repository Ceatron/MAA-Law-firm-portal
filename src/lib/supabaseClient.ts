import { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../types/database';
import {
  getSupabaseClient as getSharedSupabaseClient,
  isSupabaseConfigured as isSharedSupabaseConfigured,
  hydrateRuntimeSupabaseConfig,
} from '../utils/supabaseClient';

/**
 * Supabase Client Factory for Muthoni Ahago Advocates Web Portal
 * Delegates to utils/supabaseClient so build-time AND runtime-injected
 * Supabase credentials work consistently across all modules.
 */

let hasLoggedConfigNotice = false;

export const isSupabaseConfigured = (): boolean => {
  return isSharedSupabaseConfigured();
};

export const getSupabaseClient = (): SupabaseClient<Database> | null => {
  const client = getSharedSupabaseClient();
  if (!client && !hasLoggedConfigNotice) {
    console.info(
      '[Supabase Foundation] Supabase public credentials are not configured yet.'
    );
    hasLoggedConfigNotice = true;
  }
  return client;
};

export { hydrateRuntimeSupabaseConfig };

/**
 * Lightweight connection test for System Administrators.
 * Strictly read-only; does NOT write, mutate, or migrate any data.
 */
export const testSupabaseConnection = async (): Promise<{
  connected: boolean;
  message: string;
  latencyMs?: number;
}> => {
  await hydrateRuntimeSupabaseConfig();
  const client = getSupabaseClient();
  if (!client) {
    return {
      connected: false,
      message: 'Supabase credentials (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) are not configured in environment variables.',
    };
  }

  const startTime = Date.now();
  try {
    const { error } = await client.from('staff_users').select('id').limit(1);
    const latencyMs = Date.now() - startTime;

    if (error) {
      if (error.code === '42P01') {
        return {
          connected: true,
          message: `Connected to Supabase endpoint (${latencyMs}ms), but database schema migrations have not been applied yet.`,
          latencyMs,
        };
      }
      return {
        connected: false,
        message: `Supabase responded with code ${error.code}: ${error.message}`,
        latencyMs,
      };
    }

    return {
      connected: true,
      message: `Successfully connected to Supabase PostgreSQL (${latencyMs}ms). Ready for future verified migrations.`,
      latencyMs,
    };
  } catch (err: any) {
    return {
      connected: false,
      message: `Network or connection failure: ${err?.message || 'Unknown error'}`,
    };
  }
};
