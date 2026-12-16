import { Router, type Response } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { AppError, requireOwnedShop } from '../services/shopHelper.ts';
import {
  adjustProductStock,
  createProduct,
  deleteProduct,
  listProducts,
  updateProduct,
} from '../services/inventoryService.ts';

export const inventoryRouter = Router();

function handleError(res: Response, err: unknown, fallback: string) {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
  }
  res.status(500).json({ error: fallback });
}

inventoryRouter.get(
  '/products',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = req.auth!;
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const category = typeof req.query.category === 'string' ? req.query.category : undefined;
      const lowStockOnly = req.query.lowStockOnly === 'true';

      const result = await listProducts(auth.supabase, shop.id, {
        search,
        category,
        lowStockOnly,
      });
      res.json(result);
    } catch (err) {
      handleError(res, err, 'Could not load your products right now.');
    }
  }
);

inventoryRouter.post(
  '/products',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const product = await createProduct(
        auth.supabase,
        shop.id,
        (req.body ?? {}) as Record<string, unknown>
      );
      res.status(201).json({
        product,
        message: `${product.name} added to your inventory.`,
      });
    } catch (err) {
      handleError(res, err, 'Could not add this product right now.');
    }
  }
);

inventoryRouter.patch(
  '/products/:id',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const product = await updateProduct(
        auth.supabase,
        shop.id,
        String(req.params.id ?? ''),
        (req.body ?? {}) as Record<string, unknown>
      );
      res.json({
        product,
        message: `${product.name} updated.`,
      });
    } catch (err) {
      handleError(res, err, 'Could not update this product right now.');
    }
  }
);

inventoryRouter.post(
  '/products/:id/stock',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      const product = await adjustProductStock(
        auth.supabase,
        shop.id,
        String(req.params.id ?? ''),
        (req.body ?? {}) as Record<string, unknown>
      );
      res.json({
        product,
        message: `Stock for ${product.name} is now ${product.available_stock} ${product.unit}.`,
      });
    } catch (err) {
      handleError(res, err, 'Could not update stock right now.');
    }
  }
);

inventoryRouter.delete(
  '/products/:id',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    try {
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);
      await deleteProduct(auth.supabase, shop.id, String(req.params.id ?? ''));
      res.json({ ok: true, message: 'Product removed from your inventory.' });
    } catch (err) {
      handleError(res, err, 'Could not delete this product right now.');
    }
  }
);
