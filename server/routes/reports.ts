import { Router, type Response } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { AppError, requireOwnedShop } from '../services/shopHelper.ts';
import { getShopReport, type ReportPeriod } from '../services/reportService.ts';

export const reportsRouter = Router();

reportsRouter.get(
  '/reports',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = req.auth!;
    const rawPeriod = typeof req.query.period === 'string' ? req.query.period.toLowerCase() : 'weekly';
    const period: ReportPeriod =
      rawPeriod === 'daily' || rawPeriod === 'weekly' || rawPeriod === 'monthly'
        ? rawPeriod
        : 'weekly';

    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const report = await getShopReport(auth.supabase, shop, period);
      res.json(report);
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Could not generate your shop report right now.' });
    }
  }
);
