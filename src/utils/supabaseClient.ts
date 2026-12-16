/**
 * Supabase Client Export & Configuration Bridge
 * Location: src/utils/supabaseClient.ts
 * 
 * Supports both Vite build-time env vars (VITE_SUPABASE_*) and
 * runtime config injected by the Express server (window.__CHAMBERS_PUBLIC_CONFIG__ / /api/config/public).
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../types/database';

export interface ChambersPublicConfig {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
}

const getRuntimePublicConfig = (): ChambersPublicConfig | undefined => {
  if (typeof window !== 'undefined' && (window as any).__CHAMBERS_PUBLIC_CONFIG__) {
    return (window as any).__CHAMBERS_PUBLIC_CONFIG__ as ChambersPublicConfig;
  }
  return undefined;
};

const getEnvVar = (name: string): string | undefined => {
  if (typeof import.meta !== 'undefined' && (import.meta as any).env) {
    const val = (import.meta as any).env[name];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  if (typeof process !== 'undefined' && process.env) {
    const val = process.env[name];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return undefined;
};

export const getSupabaseUrl = (): string => {
  const runtimeUrl = getRuntimePublicConfig()?.supabaseUrl;
  if (typeof runtimeUrl === 'string' && runtimeUrl.trim().length > 0) {
    return runtimeUrl.trim();
  }
  return getEnvVar('VITE_SUPABASE_URL') || getEnvVar('SUPABASE_URL') || '';
};

export const getSupabaseAnonKey = (): string => {
  const runtimeKey = getRuntimePublicConfig()?.supabaseAnonKey;
  if (typeof runtimeKey === 'string' && runtimeKey.trim().length > 0) {
    return runtimeKey.trim();
  }
  return getEnvVar('VITE_SUPABASE_ANON_KEY') || getEnvVar('SUPABASE_ANON_KEY') || '';
};

export let SUPABASE_URL = getSupabaseUrl();
export let SUPABASE_ANON_KEY = getSupabaseAnonKey();

export const isSupabaseConfigured = (): boolean => {
  const url = getSupabaseUrl();
  const key = getSupabaseAnonKey();
  return Boolean(
    url &&
    key &&
    !url.includes('placeholder') &&
    !key.includes('placeholder')
  );
};

let clientInstance: SupabaseClient<Database> | null = null;
let clientConfigSignature = '';
let hydratePromise: Promise<void> | null = null;

export const getSupabaseClient = (): SupabaseClient<Database> | null => {
  if (!isSupabaseConfigured()) {
    return null;
  }

  const url = getSupabaseUrl();
  const key = getSupabaseAnonKey();
  const sig = `${url}|${key}`;

  if (clientInstance && clientConfigSignature === sig) {
    return clientInstance;
  }

  try {
    clientInstance = createClient<Database>(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
    clientConfigSignature = sig;
    SUPABASE_URL = url;
    SUPABASE_ANON_KEY = key;
    return clientInstance;
  } catch (err) {
    console.warn('[Supabase Client] Failed to initialize Supabase client:', err);
    return null;
  }
};

/**
 * Fetches /api/config/public once on boot when runtime or build-time config is incomplete,
 * ensuring Docker/Cloud Run runtime env vars work without requiring Vite rebuild args.
 */
export const hydrateRuntimeSupabaseConfig = async (): Promise<void> => {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;

  if (isSupabaseConfigured() && getRuntimePublicConfig()?.supabaseUrl) {
    return;
  }

  if (hydratePromise) {
    return hydratePromise;
  }

  hydratePromise = (async () => {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000);
      const res = await fetch('/api/config/public', {
        credentials: 'same-origin',
        cache: 'no-store',
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as ChambersPublicConfig | null;
      if (data && typeof data === 'object') {
        const existing = getRuntimePublicConfig() || {};
        const merged: ChambersPublicConfig = {
          supabaseUrl: (data.supabaseUrl || existing.supabaseUrl || '').trim(),
          supabaseAnonKey: (data.supabaseAnonKey || existing.supabaseAnonKey || '').trim(),
        };
        (window as any).__CHAMBERS_PUBLIC_CONFIG__ = merged;
        SUPABASE_URL = getSupabaseUrl();
        SUPABASE_ANON_KEY = getSupabaseAnonKey();
        const nextSig = `${merged.supabaseUrl}|${merged.supabaseAnonKey}`;
        if (merged.supabaseUrl && merged.supabaseAnonKey && nextSig !== clientConfigSignature) {
          clientInstance = null;
          clientConfigSignature = '';
        }
      }
    } catch {
      // Non-fatal: continue with build-time env vars or server fallback endpoints
    }
  })();

  return hydratePromise;
};

export const supabase: SupabaseClient<Database> | null = getSupabaseClient();
export default getSupabaseClient;
