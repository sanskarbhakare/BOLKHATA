import { Router, type Response } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { AppError } from '../services/shopHelper.ts';
import { getShopFinancialSummary } from '../services/financeService.ts';
import type { ProfileRecord, ShopRecord } from './auth.ts';

export const shopRouter = Router();

const ALLOWED_LANGUAGES = new Set(['en', 'hi', 'mr']);
const ALLOWED_CURRENCIES = new Set(['INR', 'USD', 'AED', 'GBP']);

shopRouter.post(
  '/shop/onboarding',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    const body = (req.body ?? {}) as Record<string, unknown>;

    const shopName = typeof body.shopName === 'string' ? body.shopName.trim().slice(0, 80) : '';
    const ownerName = typeof body.ownerName === 'string' ? body.ownerName.trim().slice(0, 80) : '';
    const businessCategory =
      typeof body.businessCategory === 'string'
        ? body.businessCategory.trim().slice(0, 60)
        : '';
    const preferredLanguage =
      typeof body.preferredLanguage === 'string' && ALLOWED_LANGUAGES.has(body.preferredLanguage)
        ? (body.preferredLanguage as 'en' | 'hi' | 'mr')
        : 'en';
    const currency =
      typeof body.currency === 'string' && ALLOWED_CURRENCIES.has(body.currency)
        ? (body.currency as 'INR' | 'USD' | 'AED' | 'GBP')
        : 'INR';

    if (shopName.length < 2) {
      res.status(400).json({ error: 'Please enter your shop name (at least 2 characters).' });
      return;
    }

    if (ownerName.length < 2) {
      res.status(400).json({ error: 'Please enter the owner name (at least 2 characters).' });
      return;
    }

    if (businessCategory.length < 2) {
      res.status(400).json({ error: 'Please choose your business category.' });
      return;
    }

    try {
      const { data: profileData, error: profileError } = await auth.supabase
        .from('profiles')
        .upsert(
          {
            id: auth.user.id,
            email: auth.user.email ?? null,
            full_name: ownerName,
            preferred_language: preferredLanguage,
            onboarding_completed: true,
          },
          { onConflict: 'id' }
        )
        .select('id, email, full_name, phone, preferred_language, onboarding_completed')
        .single();

      if (profileError) {
        if (profileError.code === '42P01') {
          res.status(503).json({
            error:
              'Database tables are not created yet. Please run supabase/schema.sql in your Supabase SQL Editor first.',
          });
          return;
        }
        res.status(400).json({ error: 'Could not save your profile. Please try again.' });
        return;
      }

      const { data: existingShop } = await auth.supabase
        .from('shops')
        .select('id')
        .eq('owner_id', auth.user.id)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

      let shopResult: { data: unknown; error: { code?: string; message?: string } | null };

      if (existingShop?.id) {
        shopResult = await auth.supabase
          .from('shops')
          .update({
            name: shopName,
            owner_name: ownerName,
            business_category: businessCategory,
            preferred_language: preferredLanguage,
            currency,
          })
          .eq('id', existingShop.id)
          .select('id, owner_id, name, owner_name, business_category, preferred_language, currency')
          .single();
      } else {
        shopResult = await auth.supabase
          .from('shops')
          .insert({
            owner_id: auth.user.id,
            name: shopName,
            owner_name: ownerName,
            business_category: businessCategory,
            preferred_language: preferredLanguage,
            currency,
          })
          .select('id, owner_id, name, owner_name, business_category, preferred_language, currency')
          .single();
      }

      if (shopResult.error || !shopResult.data) {
        res.status(400).json({ error: 'Could not save your shop details. Please try again.' });
        return;
      }

      res.json({
        profile: profileData as ProfileRecord,
        shop: shopResult.data as ShopRecord,
        message: `Welcome to Dukaan AI, ${ownerName}! ${shopName} is ready.`,
      });
    } catch {
      res.status(500).json({
        error: 'Something went wrong while setting up your shop. Please try again.',
      });
    }
  }
);

shopRouter.patch(
  '/shop',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    const body = (req.body ?? {}) as Record<string, unknown>;

    const shopName = typeof body.shopName === 'string' ? body.shopName.trim().slice(0, 80) : '';
    const ownerName = typeof body.ownerName === 'string' ? body.ownerName.trim().slice(0, 80) : '';
    const businessCategory =
      typeof body.businessCategory === 'string'
        ? body.businessCategory.trim().slice(0, 60)
        : '';
    const preferredLanguage =
      typeof body.preferredLanguage === 'string' && ALLOWED_LANGUAGES.has(body.preferredLanguage)
        ? (body.preferredLanguage as 'en' | 'hi' | 'mr')
        : 'en';
    const currency =
      typeof body.currency === 'string' && ALLOWED_CURRENCIES.has(body.currency)
        ? (body.currency as 'INR' | 'USD' | 'AED' | 'GBP')
        : 'INR';
    const address =
      typeof body.address === 'string' ? body.address.trim().slice(0, 200) : '';
    const gstin =
      typeof body.gstin === 'string' ? body.gstin.trim().toUpperCase().slice(0, 20) : '';

    if (shopName.length < 2) {
      res.status(400).json({ error: 'Shop name must be at least 2 characters.' });
      return;
    }
    if (ownerName.length < 2) {
      res.status(400).json({ error: 'Owner name must be at least 2 characters.' });
      return;
    }
    if (businessCategory.length < 2) {
      res.status(400).json({ error: 'Please choose or enter your business category.' });
      return;
    }

    try {
      const { data: existingShop, error: findError } = await auth.supabase
        .from('shops')
        .select('id')
        .eq('owner_id', auth.user.id)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (findError || !existingShop?.id) {
        res.status(404).json({ error: 'Shop record not found. Please complete onboarding first.' });
        return;
      }

      const [shopUpdate, profileUpdate] = await Promise.all([
        auth.supabase
          .from('shops')
          .update({
            name: shopName,
            owner_name: ownerName,
            business_category: businessCategory,
            preferred_language: preferredLanguage,
            currency,
            address: address || null,
            gstin: gstin || null,
          })
          .eq('id', existingShop.id)
          .eq('owner_id', auth.user.id)
          .select(
            'id, owner_id, name, owner_name, business_category, preferred_language, currency, address, gstin'
          )
          .single(),
        auth.supabase
          .from('profiles')
          .update({
            full_name: ownerName,
            preferred_language: preferredLanguage,
          })
          .eq('id', auth.user.id)
          .select('id, email, full_name, phone, preferred_language, onboarding_completed')
          .single(),
      ]);

      if (shopUpdate.error || !shopUpdate.data) {
        res.status(400).json({ error: 'Could not update your shop settings right now.' });
        return;
      }

      res.json({
        shop: shopUpdate.data as ShopRecord,
        profile: (profileUpdate.data as ProfileRecord | null) ?? null,
        message: 'Shop details updated cleanly.',
      });
    } catch {
      res.status(500).json({ error: 'Something went wrong while updating shop settings.' });
    }
  }
);

shopRouter.get(
  '/shop/summary',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = req.auth!;

    try {
      const { data: shop, error: shopError } = await auth.supabase
        .from('shops')
        .select(
          'id, owner_id, name, owner_name, business_category, preferred_language, currency, address, gstin'
        )
        .eq('owner_id', auth.user.id)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (shopError) {
        if (shopError.code === '42P01') {
          res.status(503).json({
            error: 'Run supabase/schema.sql in Supabase SQL Editor to activate shop tables.',
          });
          return;
        }
        res.status(500).json({ error: 'Could not load shop summary.' });
        return;
      }

      if (!shop) {
        res.json({
          shop: null,
          todaySalesTotal: 0,
          todayCashReceived: 0,
          todayCreditSalesTotal: 0,
          todaySalesCount: 0,
          todayPurchasesTotal: 0,
          todayPurchasesCount: 0,
          todayExpensesTotal: 0,
          todayExpensesCount: 0,
          totalExpenses14d: 0,
          todayCogs: 0,
          estimatedGrossProfit: 0,
          totalInventoryValue: 0,
          totalUdhaarToCollect: 0,
          totalProductsCount: 0,
          lowStockCount: 0,
          lowStockProducts: [],
          salesPerformance: [],
          weeklyRevenue: [],
          recentTransactions: [],
          activitySummary: {
            headline: 'Your shop ledger is fresh and ready for its first entry.',
            highlights: ['Tap the mic to record a sale in Marathi, Hindi, or English.'],
            todayEntriesCount: 0,
            weekSalesTotal: 0,
            previousWeekSalesTotal: 0,
            weekSalesDeltaPercent: null,
            topPaymentMethod: null,
            netCashFlowToday: 0,
            hasAnyActivity: false,
          },
        });
        return;
      }

      const summary = await getShopFinancialSummary(auth.supabase, shop as ShopRecord);
      res.json(summary);
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Could not load shop summary right now.' });
    }
  }
);
