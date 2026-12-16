import { Router, type Response } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { AppError, requireOwnedShop } from '../services/shopHelper.ts';
import {
  createKhataCustomer,
  deleteCreditPayment,
  getCustomerHistory,
  listKhataCustomers,
  recordCreditPayment,
} from '../services/khataService.ts';

export const khataRouter = Router();

function handleError(res: Response, err: unknown, fallback: string) {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
  }
  res.status(500).json({ error: fallback });
}

khataRouter.get(
  '/khata',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = req.auth!;
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const data = await listKhataCustomers(auth.supabase, shop.id);
      res.json(data);
    } catch (err) {
      handleError(res, err, 'Could not load your Khata ledger right now.');
    }
  }
);

khataRouter.post(
  '/khata/customers',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const customer = await createKhataCustomer(
        auth.supabase,
        shop.id,
        (req.body ?? {}) as Record<string, unknown>
      );
      res.status(201).json({
        customer,
        message: `${customer.name} added to your Khata.`,
      });
    } catch (err) {
      handleError(res, err, 'Could not add this customer right now.');
    }
  }
);

khataRouter.get(
  '/khata/customers/:id/history',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = req.auth!;
    const customerId = String(req.params.id ?? '');
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const history = await getCustomerHistory(auth.supabase, shop.id, customerId);
      res.json(history);
    } catch (err) {
      handleError(res, err, 'Could not load customer history right now.');
    }
  }
);

khataRouter.post(
  '/khata/payments',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const result = await recordCreditPayment(
        auth.supabase,
        shop.id,
        (req.body ?? {}) as Record<string, unknown>,
        shop.preferred_language
      );
      res.status(201).json({
        ...result,
        message: `₹${result.amount} received from ${result.customer.name}. Remaining balance: ₹${result.customer.credit_balance}.`,
      });
    } catch (err) {
      handleError(res, err, 'Could not record this udhaar payment right now.');
    }
  }
);

khataRouter.delete(
  '/khata/payments/:id',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    const paymentId = String(req.params.id ?? '');
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const result = await deleteCreditPayment(auth.supabase, shop.id, paymentId);
      res.json({
        ...result,
        message: `Reversed ₹${result.amount} payment from ${result.customerName} and restored their Khata balance.`,
      });
    } catch (err) {
      handleError(res, err, 'Could not delete this payment entry right now.');
    }
  }
);
