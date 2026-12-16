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

export interface EarlyRecoverySession {
  email: string;
  accessToken: string;
}

const RECOVERY_URL_KEYS = [
  'type',
  'code',
  'token_hash',
  'access_token',
  'refresh_token',
  'expires_in',
  'expires_at',
  'token_type',
  'error',
  'error_code',
  'error_description',
];

const parseHashParams = (rawHash: string): URLSearchParams => {
  const trimmed = rawHash.startsWith('#') ? rawHash.slice(1) : rawHash;
  const queryIdx = trimmed.indexOf('?');
  return new URLSearchParams(queryIdx >= 0 ? trimmed.slice(queryIdx + 1) : trimmed);
};

const readRecoveryUrlState = (): {
  isRecovery: boolean;
  errorMessage: string | null;
} => {
  if (typeof window === 'undefined') {
    return { isRecovery: false, errorMessage: null };
  }

  const hashParams = parseHashParams(window.location.hash || '');
  const searchParams = new URLSearchParams(window.location.search || '');

  const hashType = (hashParams.get('type') || '').trim().toLowerCase();
  const searchType = (searchParams.get('type') || '').trim().toLowerCase();
  const isRecovery = hashType === 'recovery' || searchType === 'recovery';

  const errorCode = (hashParams.get('error_code') || searchParams.get('error_code') || '')
    .trim()
    .toLowerCase();
  const errorKey = (hashParams.get('error') || searchParams.get('error') || '')
    .trim()
    .toLowerCase();

  let errorMessage: string | null = null;
  if (errorCode === 'otp_expired' || (isRecovery && errorCode === 'otp_disabled')) {
    errorMessage = 'Your password reset link is invalid or has expired. Please request a new reset email.';
  } else if (isRecovery && (errorCode || errorKey)) {
    errorMessage = 'Unable to verify your password reset link. Please request a new reset email.';
  }

  return { isRecovery, errorMessage };
};

// Capture recovery parameters synchronously BEFORE createClient() runs with detectSessionInUrl: true,
// because supabase-js can strip window.location.hash and emit PASSWORD_RECOVERY before React mounts.
const initialUrlRecovery = readRecoveryUrlState();
let initialRecoveryDetected = initialUrlRecovery.isRecovery;
let earlyPasswordRecoveryDetected = false;
let earlyRecoverySession: EarlyRecoverySession | null = null;
let initialRecoveryError: string | null = initialUrlRecovery.errorMessage;

export const hasRecoveryParamsInUrl = (): boolean => readRecoveryUrlState().isRecovery;

export const wasInitialPasswordRecoveryDetected = (): boolean =>
  initialRecoveryDetected || earlyPasswordRecoveryDetected;

export const getEarlyPasswordRecoverySession = (): EarlyRecoverySession | null =>
  earlyRecoverySession ? { ...earlyRecoverySession } : null;

export const getInitialPasswordRecoveryError = (): string | null => initialRecoveryError;

export const clearPasswordRecoveryUrlState = (): void => {
  const shouldCleanUrl =
    initialRecoveryDetected ||
    earlyPasswordRecoveryDetected ||
    Boolean(initialRecoveryError) ||
    hasRecoveryParamsInUrl();

  initialRecoveryDetected = false;
  earlyPasswordRecoveryDetected = false;
  earlyRecoverySession = null;
  initialRecoveryError = null;

  if (!shouldCleanUrl || typeof window === 'undefined') {
    return;
  }

  try {
    const hashParams = parseHashParams(window.location.hash || '');
    const hashHasRecoveryParam = RECOVERY_URL_KEYS.some((key) => hashParams.has(key));
    const nextHash = hashHasRecoveryParam ? '' : window.location.hash;

    const searchParams = new URLSearchParams(window.location.search || '');
    RECOVERY_URL_KEYS.forEach((key) => searchParams.delete(key));
    const searchStr = searchParams.toString();
    const nextSearch = searchStr ? `?${searchStr}` : '';

    const nextUrl = `${window.location.pathname}${nextSearch}${nextHash}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(null, document.title, nextUrl);
    }
  } catch {
    // Ignore history API restrictions
  }
};

let clientInstance: SupabaseClient<Database> | null = null;
let clientConfigSignature = '';
let earlyAuthSubscription: { unsubscribe: () => void } | null = null;
let hydratePromise: Promise<void> | null = null;

const attachEarlyRecoveryListener = (client: SupabaseClient<Database>): void => {
  if (earlyAuthSubscription) {
    try {
      earlyAuthSubscription.unsubscribe();
    } catch {
      // Ignore cleanup errors
    }
    earlyAuthSubscription = null;
  }

  const { data } = client.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') {
      earlyPasswordRecoveryDetected = true;
      earlyRecoverySession = {
        email: session?.user?.email || earlyRecoverySession?.email || '',
        accessToken: session?.access_token || earlyRecoverySession?.accessToken || '',
      };
      return;
    }

    if (
      (initialRecoveryDetected || earlyPasswordRecoveryDetected) &&
      (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') &&
      session
    ) {
      earlyRecoverySession = {
        email: session.user?.email || earlyRecoverySession?.email || '',
        accessToken: session.access_token || earlyRecoverySession?.accessToken || '',
      };
    }
  });

  earlyAuthSubscription = data.subscription;
};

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
    attachEarlyRecoveryListener(clientInstance);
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
          if (earlyAuthSubscription) {
            try {
              earlyAuthSubscription.unsubscribe();
            } catch {
              // Ignore cleanup errors
            }
            earlyAuthSubscription = null;
          }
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
