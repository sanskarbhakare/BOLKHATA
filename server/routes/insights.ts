import { Router, type Response } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { AppError, requireOwnedShop } from '../services/shopHelper.ts';
import {
  generateEndOfDaySummary,
  getShopProactiveInsights,
} from '../services/insightsService.ts';
import type { SupportedShopLanguage } from '../services/sarvamService.ts';

export const insightsRouter = Router();

function parseLanguage(value: unknown, fallback: SupportedShopLanguage): SupportedShopLanguage {
  if (value === 'mr' || value === 'hi' || value === 'en') {
    return value;
  }
  return fallback;
}

insightsRouter.get(
  '/insights',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = req.auth!;

    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const defaultLang: SupportedShopLanguage =
        shop.preferred_language === 'mr' || shop.preferred_language === 'hi'
          ? shop.preferred_language
          : 'en';
      const language = parseLanguage(req.query.lang, defaultLang);
      const aiRephrase = req.query.aiRephrase === 'true';

      const data = await getShopProactiveInsights(auth.supabase, shop, {
        language,
        aiRephrase,
      });
      res.json(data);
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: 'Could not load shop insights right now.' });
    }
  }
);

insightsRouter.post(
  '/insights/eod-summary',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = req.auth!;
    const body = (req.body ?? {}) as Record<string, unknown>;

    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const defaultLang: SupportedShopLanguage =
        shop.preferred_language === 'mr' || shop.preferred_language === 'hi'
          ? shop.preferred_language
          : 'en';
      const language = parseLanguage(body.language, defaultLang);
      const includeAudio = body.includeAudio !== false;

      const summary = await generateEndOfDaySummary(auth.supabase, shop, {
        language,
        includeAudio,
      });
      res.json(summary);
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: 'Could not generate your end-of-day summary right now.' });
    }
  }
);
