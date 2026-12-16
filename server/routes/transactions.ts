import { Router, type Response } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';

export const transactionsRouter = Router();

interface TransactionBody {
  type?: unknown;
  amount?: unknown;
  description?: unknown;
  language?: unknown;
  paymentMethod?: unknown;
}

const ALLOWED_TYPES = new Set(['sale', 'purchase', 'expense']);
const ALLOWED_LANGUAGES = new Set(['en', 'hi', 'mr']);
const ALLOWED_METHODS = new Set(['cash', 'upi', 'card', 'bank_transfer', 'credit']);

/**
 * Protected transaction endpoint: verifies the caller's Supabase Bearer token
 * and inserts directly into `public.transactions` under the user's RLS policy.
 */
transactionsRouter.post(
  '/transactions/preview',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    const body = (req.body ?? {}) as TransactionBody;

    const type =
      typeof body.type === 'string' && ALLOWED_TYPES.has(body.type)
        ? (body.type as 'sale' | 'purchase' | 'expense')
        : 'sale';

    const rawAmount = typeof body.amount === 'number' ? body.amount : Number(body.amount);

    if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 10_000_000) {
      res.status(400).json({
        error: 'Please enter a valid rupee amount between ₹1 and ₹1,00,00,000.',
      });
      return;
    }

    const description =
      typeof body.description === 'string' ? body.description.trim().slice(0, 140) : '';

    if (!description) {
      res.status(400).json({
        error: 'Please include a short note for this entry.',
      });
      return;
    }

    const language =
      typeof body.language === 'string' && ALLOWED_LANGUAGES.has(body.language)
        ? (body.language as 'en' | 'hi' | 'mr')
        : 'en';

    const paymentMethod =
      typeof body.paymentMethod === 'string' && ALLOWED_METHODS.has(body.paymentMethod)
        ? body.paymentMethod
        : 'cash';

    const roundedAmount = Math.round(rawAmount * 100) / 100;

    try {
      const { data: shop, error: shopError } = await auth.supabase
        .from('shops')
        .select('id')
        .eq('owner_id', auth.user.id)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (shopError || !shop) {
        res.status(400).json({
          error: 'Please finish setting up your shop before recording entries.',
        });
        return;
      }

      const direction = type === 'sale' ? 'in' : 'out';

      const { data: inserted, error: insertError } = await auth.supabase
        .from('transactions')
        .insert({
          shop_id: shop.id,
          type,
          direction,
          amount: roundedAmount,
          payment_method: paymentMethod,
          description,
          language,
        })
        .select('id, type, amount, description, language, occurred_at')
        .single();

      if (insertError || !inserted) {
        res.status(500).json({
          error: 'Could not save this entry to your shop ledger. Please try again.',
        });
        return;
      }

      res.status(201).json({
        id: inserted.id,
        type: inserted.type,
        amount: Number(inserted.amount),
        description: inserted.description,
        language: inserted.language,
        savedAt: inserted.occurred_at,
        persisted: true,
        message: 'Saved safely to your shop ledger.',
      });
    } catch {
      res.status(500).json({
        error: 'Something went wrong while saving this entry. Please try again.',
      });
    }
  }
);
