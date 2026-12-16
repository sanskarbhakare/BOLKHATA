import type { NextFunction, Request, Response } from 'express';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { createSupabaseUserClient, getSupabaseClient } from '../../config/supabase.ts';

export interface AuthenticatedContext {
  user: User;
  accessToken: string;
  supabase: SupabaseClient;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthenticatedContext;
}

/**
 * Extracts and verifies the Supabase JWT from Authorization: Bearer <token>
 * on every protected API call, then attaches an RLS-enforced Supabase client.
 */
export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Please log in to continue.',
      code: 'MISSING_TOKEN',
    });
    return;
  }

  const accessToken = header.slice('Bearer '.length).trim();
  if (!accessToken || accessToken.length < 20) {
    res.status(401).json({
      error: 'Your session is invalid. Please log in again.',
      code: 'INVALID_TOKEN',
    });
    return;
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    res.status(503).json({
      error:
        'Supabase is not configured on the server yet. Add SUPABASE_URL and SUPABASE_ANON_KEY to your backend environment.',
      code: 'SUPABASE_NOT_CONFIGURED',
    });
    return;
  }

  try {
    const { data, error } = await supabase.auth.getUser(accessToken);
    if (error || !data.user) {
      res.status(401).json({
        error: 'Your session expired. Please log in again.',
        code: 'TOKEN_EXPIRED',
      });
      return;
    }

    const userSupabase = createSupabaseUserClient(accessToken);
    if (!userSupabase) {
      res.status(503).json({
        error: 'Supabase is not configured on the server yet.',
        code: 'SUPABASE_NOT_CONFIGURED',
      });
      return;
    }

    req.auth = {
      user: data.user,
      accessToken,
      supabase: userSupabase,
    };
    next();
  } catch {
    res.status(401).json({
      error: 'Could not verify your session. Please log in again.',
      code: 'TOKEN_VERIFY_FAILED',
    });
  }
}

/**
 * Protects cookie-assisted POST endpoints (refresh/logout) against CSRF.
 */
export function verifyCsrfRequest(req: Request, res: Response, next: NextFunction): void {
  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith === 'DukaanAI') {
    next();
    return;
  }

  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] ?? req.headers.host) as string | undefined;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        next();
        return;
      }
    } catch {
      // fall through to 403
    }
  }

  res.status(403).json({ error: 'Invalid request origin.' });
}
