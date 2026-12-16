import { Router, type Request, type Response } from 'express';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { createSupabaseUserClient, getSupabaseClient } from '../../config/supabase.ts';
import {
  requireAuth,
  verifyCsrfRequest,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';

export const authRouter = Router();

const REFRESH_COOKIE_NAME = 'dukaan_refresh_token';
const REFRESH_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function setRefreshCookie(res: Response, refreshToken: string): void {
  const encoded = encodeURIComponent(refreshToken);
  res.setHeader(
    'Set-Cookie',
    `${REFRESH_COOKIE_NAME}=${encoded}; Path=/api/auth; Max-Age=${REFRESH_MAX_AGE_SECONDS}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function clearRefreshCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${REFRESH_COOKIE_NAME}=; Path=/api/auth; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export interface ProfileRecord {
  id: string;
  email: string | null;
  full_name: string;
  phone: string | null;
  preferred_language: 'en' | 'hi' | 'mr';
  onboarding_completed: boolean;
}

export interface ShopRecord {
  id: string;
  owner_id: string;
  name: string;
  owner_name: string;
  business_category: string;
  preferred_language: 'en' | 'hi' | 'mr';
  currency: 'INR' | 'USD' | 'AED' | 'GBP';
  address?: string | null;
  gstin?: string | null;
}

export async function loadUserAccount(
  userSupabase: SupabaseClient,
  user: User
): Promise<{
  profile: ProfileRecord | null;
  shop: ShopRecord | null;
  schemaMissing: boolean;
}> {
  const { data: profileData, error: profileError } = await userSupabase
    .from('profiles')
    .select('id, email, full_name, phone, preferred_language, onboarding_completed')
    .eq('id', user.id)
    .maybeSingle();

  if (profileError && profileError.code === '42P01') {
    return { profile: null, shop: null, schemaMissing: true };
  }

  let profile = (profileData as ProfileRecord | null) ?? null;

  // Ensure a profile row exists if user signed up before trigger ran
  if (!profile && !profileError) {
    const defaultName =
      typeof user.user_metadata?.full_name === 'string'
        ? user.user_metadata.full_name.trim()
        : '';

    const { data: inserted } = await userSupabase
      .from('profiles')
      .upsert(
        {
          id: user.id,
          email: user.email ?? null,
          full_name: defaultName,
          preferred_language: 'en',
          onboarding_completed: false,
        },
        { onConflict: 'id' }
      )
      .select('id, email, full_name, phone, preferred_language, onboarding_completed')
      .maybeSingle();

    profile = (inserted as ProfileRecord | null) ?? null;
  }

  const { data: shopData, error: shopError } = await userSupabase
    .from('shops')
    .select(
      'id, owner_id, name, owner_name, business_category, preferred_language, currency, address, gstin'
    )
    .eq('owner_id', user.id)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (shopError && shopError.code === '42P01') {
    return { profile, shop: null, schemaMissing: true };
  }

  return {
    profile,
    shop: (shopData as ShopRecord | null) ?? null,
    schemaMissing: false,
  };
}

function mapSupabaseAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Incorrect email or password. Please try again.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Please confirm your email address first—check your inbox for the verification link.';
  }
  if (lower.includes('already registered') || lower.includes('already exists')) {
    return 'An account with this email already exists. Try logging in instead.';
  }
  if (lower.includes('password') && lower.includes('least')) {
    return 'Please choose a password with at least 8 characters.';
  }
  if (lower.includes('rate limit')) {
    return 'Too many attempts right now. Please wait a minute and try again.';
  }
  return 'Could not complete your request right now. Please check your details and try again.';
}

function sanitizeUser(user: User) {
  return {
    id: user.id,
    email: user.email ?? '',
    fullName:
      typeof user.user_metadata?.full_name === 'string' ? user.user_metadata.full_name : '',
  };
}

authRouter.post('/auth/signup', async (req: Request, res: Response) => {
  const supabase = getSupabaseClient();
  if (!supabase) {
    res.status(503).json({
      error:
        'Supabase keys are not configured yet. Add SUPABASE_URL and SUPABASE_ANON_KEY on the server to enable sign up.',
    });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const fullName = typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 80) : '';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }

  if (password.length < 8) {
    res.status(400).json({ error: 'Please use a password with at least 8 characters.' });
    return;
  }

  try {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
        },
      },
    });

    if (error) {
      res.status(400).json({ error: mapSupabaseAuthError(error.message) });
      return;
    }

    if (!data.user) {
      res.status(400).json({ error: 'Could not create your account. Please try again.' });
      return;
    }

    // Supabase may require email confirmation before issuing a session
    if (!data.session) {
      res.status(201).json({
        requiresEmailConfirmation: true,
        message:
          'Account created! Please open the verification link sent to your email, then come back and log in.',
        user: sanitizeUser(data.user),
      });
      return;
    }

    const userSupabase = createSupabaseUserClient(data.session.access_token);
    const account = userSupabase
      ? await loadUserAccount(userSupabase, data.user)
      : { profile: null, shop: null, schemaMissing: false };

    if (data.session.refresh_token) {
      setRefreshCookie(res, data.session.refresh_token);
    }

    res.status(201).json({
      requiresEmailConfirmation: false,
      accessToken: data.session.access_token,
      user: sanitizeUser(data.user),
      profile: account.profile,
      shop: account.shop,
      schemaMissing: account.schemaMissing,
    });
  } catch {
    res.status(500).json({
      error: 'Something went wrong while creating your account. Please try again.',
    });
  }
});

authRouter.post('/auth/login', async (req: Request, res: Response) => {
  const supabase = getSupabaseClient();
  if (!supabase) {
    res.status(503).json({
      error:
        'Supabase keys are not configured yet. Add SUPABASE_URL and SUPABASE_ANON_KEY on the server to log in.',
    });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!email || !password) {
    res.status(400).json({ error: 'Please enter both your email and password.' });
    return;
  }

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error || !data.session || !data.user) {
      res.status(401).json({
        error: error
          ? mapSupabaseAuthError(error.message)
          : 'Incorrect email or password. Please try again.',
      });
      return;
    }

    const userSupabase = createSupabaseUserClient(data.session.access_token);
    const account = userSupabase
      ? await loadUserAccount(userSupabase, data.user)
      : { profile: null, shop: null, schemaMissing: false };

    if (data.session.refresh_token) {
      setRefreshCookie(res, data.session.refresh_token);
    }

    res.json({
      accessToken: data.session.access_token,
      user: sanitizeUser(data.user),
      profile: account.profile,
      shop: account.shop,
      schemaMissing: account.schemaMissing,
    });
  } catch {
    res.status(500).json({
      error: 'Could not reach authentication service. Please try again.',
    });
  }
});

authRouter.post('/auth/refresh', verifyCsrfRequest, async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const supabase = getSupabaseClient();
  if (!supabase) {
    res.json({ authenticated: false, supabaseConfigured: false });
    return;
  }

  const cookies = parseCookies(req.headers.cookie);
  const refreshToken = cookies[REFRESH_COOKIE_NAME];

  if (!refreshToken) {
    res.json({ authenticated: false, supabaseConfigured: true });
    return;
  }

  try {
    const { data, error } = await supabase.auth.refreshSession({
      refresh_token: refreshToken,
    });

    if (error || !data.session || !data.user) {
      clearRefreshCookie(res);
      res.json({ authenticated: false, supabaseConfigured: true });
      return;
    }

    if (data.session.refresh_token) {
      setRefreshCookie(res, data.session.refresh_token);
    }

    const userSupabase = createSupabaseUserClient(data.session.access_token);
    const account = userSupabase
      ? await loadUserAccount(userSupabase, data.user)
      : { profile: null, shop: null, schemaMissing: false };

    res.json({
      authenticated: true,
      accessToken: data.session.access_token,
      user: sanitizeUser(data.user),
      profile: account.profile,
      shop: account.shop,
      schemaMissing: account.schemaMissing,
    });
  } catch {
    clearRefreshCookie(res);
    res.json({ authenticated: false, supabaseConfigured: true });
  }
});

authRouter.post('/auth/logout', verifyCsrfRequest, async (_req: Request, res: Response) => {
  clearRefreshCookie(res);
  res.json({ ok: true, message: 'You have been logged out safely.' });
});

authRouter.get('/auth/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const auth = req.auth!;
  try {
    const account = await loadUserAccount(auth.supabase, auth.user);
    res.json({
      user: sanitizeUser(auth.user),
      profile: account.profile,
      shop: account.shop,
      schemaMissing: account.schemaMissing,
    });
  } catch {
    res.status(500).json({ error: 'Could not load your account details.' });
  }
});
