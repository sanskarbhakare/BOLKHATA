import { Router, type Response } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import {
  askBusinessAdvisor,
  type AdvisorHistoryTurn,
} from '../services/advisorService.ts';
import type { SupportedShopLanguage } from '../services/sarvamService.ts';
import { AppError, requireOwnedShop } from '../services/shopHelper.ts';

export const advisorRouter = Router();

const ALLOWED_LANGUAGES = new Set<SupportedShopLanguage>(['en', 'hi', 'mr']);

/**
 * POST /api/advisor/chat
 * Queries real Supabase shop metrics first, sends only real figures to Sarvam-105B,
 * translates via Sarvam Translation API if needed, and returns a text-only DB fallback
 * with a clear error message if Sarvam is unreachable.
 */
advisorRouter.post(
  '/advisor/chat',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const auth = req.auth!;
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const body = (req.body ?? {}) as Record<string, unknown>;

      const question = typeof body.question === 'string' ? body.question.trim() : '';
      if (question.length < 2) {
        throw new AppError(400, 'Please enter a question for your AI Business Advisor.');
      }

      const requestedLang =
        typeof body.preferredLanguage === 'string' &&
        ALLOWED_LANGUAGES.has(body.preferredLanguage as SupportedShopLanguage)
          ? (body.preferredLanguage as SupportedShopLanguage)
          : shop.preferred_language;

      const rawHistory = Array.isArray(body.history) ? body.history : [];
      const history: AdvisorHistoryTurn[] = rawHistory
        .slice(-6)
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item): AdvisorHistoryTurn => ({
          role: item.role === 'assistant' ? 'assistant' : 'user',
          content: typeof item.content === 'string' ? item.content.slice(0, 500) : '',
        }))
        .filter((item) => item.content.trim().length > 0);

      const result = await askBusinessAdvisor({
        supabase: auth.supabase,
        shop,
        question,
        preferredLanguage: requestedLang,
        history,
      });

      res.json(result);
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({
        error: 'Could not reach the AI Business Advisor right now. Please try again.',
      });
    }
  }
);
