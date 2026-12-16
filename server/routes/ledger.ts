import { Router, type Response } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { AppError, requireOwnedShop } from '../services/shopHelper.ts';
import {
  createExpense,
  createPurchase,
  createSale,
  deleteExpense,
  deletePurchase,
  deleteSale,
  listExpenses,
  listPurchases,
  listSales,
  listTransactionHistory,
  undoLastTransaction,
  undoTransactionById,
  updateExpense,
  updatePurchase,
  updateSale,
} from '../services/transactionService.ts';
import { getShopFinancialSummary } from '../services/financeService.ts';

export const ledgerRouter = Router();

function handleError(res: Response, err: unknown, fallback: string) {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
  }
  res.status(500).json({ error: fallback });
}

ledgerRouter.get(
  '/sales',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = req.auth!;
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const [sales, summary] = await Promise.all([
        listSales(auth.supabase, shop.id),
        getShopFinancialSummary(auth.supabase, shop),
      ]);
      res.json({
        sales,
        todaySalesTotal: summary.todaySalesTotal,
        todayCashReceived: summary.todayCashReceived,
        todayCreditSalesTotal: summary.todayCreditSalesTotal,
        todaySalesCount: summary.todaySalesCount,
        todayCogs: summary.todayCogs,
        estimatedGrossProfit: summary.estimatedGrossProfit,
      });
    } catch (err) {
      handleError(res, err, 'Could not load sales records right now.');
    }
  }
);

ledgerRouter.post(
  '/sales',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const sale = await createSale(
        auth.supabase,
        shop.id,
        (req.body ?? {}) as Record<string, unknown>,
        shop.preferred_language
      );
      res.status(201).json({
        sale,
        message:
          sale.payment_method === 'credit'
            ? `Udhaar sale recorded for ${sale.customer_name || 'customer'} and stock updated.`
            : 'Sale recorded and inventory stock updated.',
      });
    } catch (err) {
      handleError(res, err, 'Could not record this sale right now.');
    }
  }
);

ledgerRouter.patch(
  '/sales/:id',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const sale = await updateSale(
        auth.supabase,
        shop.id,
        String(req.params.id ?? ''),
        (req.body ?? {}) as Record<string, unknown>,
        shop.preferred_language
      );
      res.json({
        sale,
        message: 'Sale updated and stock & balances recalculated.',
      });
    } catch (err) {
      handleError(res, err, 'Could not update this sale right now.');
    }
  }
);

ledgerRouter.delete(
  '/sales/:id',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const removed = await deleteSale(auth.supabase, shop.id, String(req.params.id ?? ''));
      res.json({
        ...removed,
        message: 'Sale deleted and stock & Khata balances restored.',
      });
    } catch (err) {
      handleError(res, err, 'Could not delete this sale right now.');
    }
  }
);

ledgerRouter.get(
  '/purchases',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = req.auth!;
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const [purchases, summary] = await Promise.all([
        listPurchases(auth.supabase, shop.id),
        getShopFinancialSummary(auth.supabase, shop),
      ]);
      res.json({
        purchases,
        todayPurchasesTotal: summary.todayPurchasesTotal,
        todayPurchasesCount: summary.todayPurchasesCount,
        totalInventoryValue: summary.totalInventoryValue,
      });
    } catch (err) {
      handleError(res, err, 'Could not load purchase records right now.');
    }
  }
);

ledgerRouter.post(
  '/purchases',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const purchase = await createPurchase(
        auth.supabase,
        shop.id,
        (req.body ?? {}) as Record<string, unknown>,
        shop.preferred_language
      );
      res.status(201).json({
        purchase,
        message: 'Purchase logged and inventory stock increased.',
      });
    } catch (err) {
      handleError(res, err, 'Could not record this purchase right now.');
    }
  }
);

ledgerRouter.patch(
  '/purchases/:id',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const purchase = await updatePurchase(
        auth.supabase,
        shop.id,
        String(req.params.id ?? ''),
        (req.body ?? {}) as Record<string, unknown>,
        shop.preferred_language
      );
      res.json({
        purchase,
        message: 'Purchase updated and stock recalculated.',
      });
    } catch (err) {
      handleError(res, err, 'Could not update this purchase right now.');
    }
  }
);

ledgerRouter.delete(
  '/purchases/:id',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const removed = await deletePurchase(auth.supabase, shop.id, String(req.params.id ?? ''));
      res.json({
        ...removed,
        message: 'Purchase deleted and stock reversed.',
      });
    } catch (err) {
      handleError(res, err, 'Could not delete this purchase right now.');
    }
  }
);

ledgerRouter.get(
  '/expenses',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = req.auth!;
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const [expenses, summary] = await Promise.all([
        listExpenses(auth.supabase, shop.id),
        getShopFinancialSummary(auth.supabase, shop),
      ]);
      res.json({
        expenses,
        todayExpensesTotal: summary.todayExpensesTotal,
        todayExpensesCount: summary.todayExpensesCount,
      });
    } catch (err) {
      handleError(res, err, 'Could not load expenses right now.');
    }
  }
);

ledgerRouter.post(
  '/expenses',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const expense = await createExpense(
        auth.supabase,
        shop.id,
        (req.body ?? {}) as Record<string, unknown>,
        shop.preferred_language
      );
      res.status(201).json({
        expense,
        message: 'Expense recorded cleanly.',
      });
    } catch (err) {
      handleError(res, err, 'Could not save this expense right now.');
    }
  }
);

ledgerRouter.patch(
  '/expenses/:id',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const expense = await updateExpense(
        auth.supabase,
        shop.id,
        String(req.params.id ?? ''),
        (req.body ?? {}) as Record<string, unknown>,
        shop.preferred_language
      );
      res.json({
        expense,
        message: 'Expense updated cleanly.',
      });
    } catch (err) {
      handleError(res, err, 'Could not update this expense right now.');
    }
  }
);

ledgerRouter.delete(
  '/expenses/:id',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const removed = await deleteExpense(auth.supabase, shop.id, String(req.params.id ?? ''));
      res.json({
        ...removed,
        message: 'Expense deleted cleanly.',
      });
    } catch (err) {
      handleError(res, err, 'Could not delete this expense right now.');
    }
  }
);

ledgerRouter.get(
  '/transactions/history',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = req.auth!;
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const source = typeof req.query.source === 'string' ? req.query.source : 'all';
      const type = typeof req.query.type === 'string' ? req.query.type : 'all';
      const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 120;
      const history = await listTransactionHistory(auth.supabase, shop.id, {
        source,
        type,
        limit: Number.isFinite(limit) ? limit : 120,
      });
      res.json(history);
    } catch (err) {
      handleError(res, err, 'Could not load transaction history right now.');
    }
  }
);

ledgerRouter.post(
  '/transactions/undo-last',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const result = await undoLastTransaction(auth.supabase, shop.id);
      res.json(result);
    } catch (err) {
      handleError(res, err, 'Could not undo your last entry right now.');
    }
  }
);

ledgerRouter.delete(
  '/transactions/:id',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const result = await undoTransactionById(
        auth.supabase,
        shop.id,
        String(req.params.id ?? '')
      );
      res.json(result);
    } catch (err) {
      handleError(res, err, 'Could not undo this transaction right now.');
    }
  }
);
