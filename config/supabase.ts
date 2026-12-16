import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getPublicConfigStatus, getServerConfig } from './env.ts';

let publicClient: SupabaseClient | null = null;
let adminClient: SupabaseClient | null = null;

/**
 * Returns a server-side Supabase client initialized with SUPABASE_ANON_KEY,
 * or null if credentials are still placeholders.
 */
export function getSupabaseClient(): SupabaseClient | null {
  const status = getPublicConfigStatus();
  if (!status.supabaseUrlConfigured || !status.supabaseAnonKeyConfigured) {
    return null;
  }

  if (!publicClient) {
    const cfg = getServerConfig();
    publicClient = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }

  return publicClient;
}

/**
 * Creates a per-request Supabase client carrying the authenticated user's JWT.
 * All queries run through this client strictly enforce PostgreSQL RLS policies.
 */
export function createSupabaseUserClient(accessToken: string): SupabaseClient | null {
  const status = getPublicConfigStatus();
  if (!status.supabaseUrlConfigured || !status.supabaseAnonKeyConfigured) {
    return null;
  }

  const cfg = getServerConfig();
  return createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

/**
 * Returns a privileged server-side Supabase admin client using SUPABASE_SERVICE_ROLE_KEY.
 * Strictly backend-only; never expose this key or bypass RLS for normal user queries.
 */
export function getSupabaseAdminClient(): SupabaseClient | null {
  const status = getPublicConfigStatus();
  if (!status.supabaseUrlConfigured || !status.supabaseServiceRoleConfigured) {
    return null;
  }

  if (!adminClient) {
    const cfg = getServerConfig();
    adminClient = createClient(cfg.supabaseUrl, cfg.supabaseServiceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }

  return adminClient;
}
