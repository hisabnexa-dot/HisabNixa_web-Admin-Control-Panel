import type { SupabaseCredentials } from '../types/admin';
import { validatePublishableKey, validateSupabaseUrl } from './supabaseService';

/**
 * Reads Supabase configuration automatically from environment variables:
 *   - VITE_SUPABASE_URL
 *   - VITE_SUPABASE_PUBLISHABLE_KEY (falls back to VITE_SUPABASE_ANON_KEY if set)
 *
 * Set these two values in Settings -> Secrets or in your local `.env` file.
 * Never place a service_role or secret key here.
 */
export const SUPABASE_ENV_VARS = {
  url: (import.meta.env.VITE_SUPABASE_URL || '').trim(),
  publishableKey: (
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim(),
};

export function getEnvSupabaseCredentials(): {
  credentials: SupabaseCredentials | null;
  error: string | null;
  isConfigured: boolean;
} {
  const { url, publishableKey } = SUPABASE_ENV_VARS;
  if (!url && !publishableKey) {
    return { credentials: null, error: null, isConfigured: false };
  }

  const urlCheck = validateSupabaseUrl(url);
  if (!urlCheck.ok || !urlCheck.normalized) {
    return {
      credentials: null,
      error: urlCheck.error || 'VITE_SUPABASE_URL is invalid.',
      isConfigured: true,
    };
  }

  const keyCheck = validatePublishableKey(publishableKey);
  if (!keyCheck.ok || !keyCheck.cleaned) {
    return {
      credentials: null,
      error: keyCheck.error || 'VITE_SUPABASE_PUBLISHABLE_KEY is invalid.',
      isConfigured: true,
    };
  }

  return {
    credentials: {
      url: urlCheck.normalized,
      publishableKey: keyCheck.cleaned,
    },
    error: null,
    isConfigured: true,
  };
}
