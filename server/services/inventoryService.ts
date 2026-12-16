import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, roundMoney, roundStock } from './shopHelper.ts';

export interface ProductRow {
  id: string;
  shop_id: string;
  name: string;
  category: string;
  aliases: string[];
  purchase_price: number;
  selling_price: number;
  available_stock: number;
  unit: string;
  low_stock_threshold: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProductDTO extends ProductRow {
  is_low_stock: boolean;
  stock_value: number;
}

export interface ProductListResponse {
  products: ProductDTO[];
  categories: string[];
  totalCount: number;
  lowStockCount: number;
  totalInventoryValue: number;
}

const PRODUCT_SELECT =
  'id, shop_id, name, category, aliases, purchase_price, selling_price, available_stock, unit, low_stock_threshold, is_active, created_at, updated_at';

function normalizeProduct(row: Record<string, unknown>): ProductDTO {
  const purchasePrice = roundMoney(Number(row.purchase_price ?? 0));
  const sellingPrice = roundMoney(Number(row.selling_price ?? 0));
  const availableStock = roundStock(Number(row.available_stock ?? 0));
  const lowStockThreshold = roundStock(Number(row.low_stock_threshold ?? 0));
  const aliases = Array.isArray(row.aliases)
    ? row.aliases.filter((a): a is string => typeof a === 'string')
    : [];

  return {
    id: String(row.id),
    shop_id: String(row.shop_id),
    name: String(row.name ?? ''),
    category: String(row.category ?? 'General'),
    aliases,
    purchase_price: purchasePrice,
    selling_price: sellingPrice,
    available_stock: availableStock,
    unit: String(row.unit ?? 'pcs'),
    low_stock_threshold: lowStockThreshold,
    is_active: Boolean(row.is_active ?? true),
    created_at: String(row.created_at ?? ''),
    updated_at: String(row.updated_at ?? ''),
    is_low_stock: availableStock <= lowStockThreshold,
    stock_value: roundMoney(availableStock * purchasePrice),
  };
}

function parseAliases(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return Array.from(
      new Set(
        raw
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim().slice(0, 60))
          .filter(Boolean)
      )
    ).slice(0, 15);
  }
  if (typeof raw === 'string') {
    return Array.from(
      new Set(
        raw
          .split(',')
          .map((item) => item.trim().slice(0, 60))
          .filter(Boolean)
      )
    ).slice(0, 15);
  }
  return [];
}

function parseNonNegativeNumber(raw: unknown, fieldLabel: string): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num < 0) {
    throw new AppError(400, `${fieldLabel} must be 0 or greater.`);
  }
  if (num > 10_000_000) {
    throw new AppError(400, `${fieldLabel} is too large.`);
  }
  return num;
}

export async function listProducts(
  supabase: SupabaseClient,
  shopId: string,
  filters: { search?: string; category?: string; lowStockOnly?: boolean }
): Promise<ProductListResponse> {
  const { data, error } = await supabase
    .from('products')
    .select(PRODUCT_SELECT)
    .eq('shop_id', shopId)
    .eq('is_active', true)
    .order('name', { ascending: true });

  if (error) {
    if (error.code === '42P01') {
      throw new AppError(
        503,
        'Database tables are missing. Please run supabase/schema.sql in Supabase SQL Editor.'
      );
    }
    throw new AppError(500, 'Could not load your inventory right now.');
  }

  const allProducts = (data ?? []).map((row) =>
    normalizeProduct(row as Record<string, unknown>)
  );

  const categories = Array.from(
    new Set(allProducts.map((p) => p.category).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const lowStockCount = allProducts.filter((p) => p.is_low_stock).length;
  const totalInventoryValue = roundMoney(
    allProducts.reduce((sum, p) => sum + p.stock_value, 0)
  );

  const searchLower = (filters.search ?? '').trim().toLowerCase();
  const categoryFilter = (filters.category ?? '').trim();

  const filtered = allProducts.filter((product) => {
    if (categoryFilter && categoryFilter !== 'all' && product.category !== categoryFilter) {
      return false;
    }
    if (filters.lowStockOnly && !product.is_low_stock) {
      return false;
    }
    if (searchLower) {
      const inName = product.name.toLowerCase().includes(searchLower);
      const inCategory = product.category.toLowerCase().includes(searchLower);
      const inAlias = product.aliases.some((alias) =>
        alias.toLowerCase().includes(searchLower)
      );
      return inName || inCategory || inAlias;
    }
    return true;
  });

  return {
    products: filtered,
    categories,
    totalCount: allProducts.length,
    lowStockCount,
    totalInventoryValue,
  };
}

export async function createProduct(
  supabase: SupabaseClient,
  shopId: string,
  body: Record<string, unknown>
): Promise<ProductDTO> {
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
  if (name.length < 2) {
    throw new AppError(400, 'Please enter a product name (at least 2 characters).');
  }

  const category =
    typeof body.category === 'string' && body.category.trim()
      ? body.category.trim().slice(0, 50)
      : 'General';

  const unit =
    typeof body.unit === 'string' && body.unit.trim()
      ? body.unit.trim().slice(0, 20)
      : 'pcs';

  const aliases = parseAliases(body.aliases);
  const purchasePrice = roundMoney(
    parseNonNegativeNumber(body.purchasePrice ?? body.purchase_price ?? 0, 'Purchase price')
  );
  const sellingPrice = roundMoney(
    parseNonNegativeNumber(body.sellingPrice ?? body.selling_price ?? 0, 'Selling price')
  );
  const availableStock = roundStock(
    parseNonNegativeNumber(body.availableStock ?? body.available_stock ?? 0, 'Available stock')
  );
  const lowStockThreshold = roundStock(
    parseNonNegativeNumber(
      body.lowStockThreshold ?? body.low_stock_threshold ?? 5,
      'Low-stock threshold'
    )
  );

  const { data, error } = await supabase
    .from('products')
    .insert({
      shop_id: shopId,
      name,
      category,
      aliases,
      purchase_price: purchasePrice,
      selling_price: sellingPrice,
      available_stock: availableStock,
      unit,
      low_stock_threshold: lowStockThreshold,
      is_active: true,
    })
    .select(PRODUCT_SELECT)
    .single();

  if (error || !data) {
    throw new AppError(500, 'Could not add this product. Please try again.');
  }

  return normalizeProduct(data as Record<string, unknown>);
}

export async function updateProduct(
  supabase: SupabaseClient,
  shopId: string,
  productId: string,
  body: Record<string, unknown>
): Promise<ProductDTO> {
  if (!productId || productId.length < 8) {
    throw new AppError(400, 'Invalid product identifier.');
  }

  const updates: Record<string, unknown> = {};

  if (body.name !== undefined) {
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
    if (name.length < 2) {
      throw new AppError(400, 'Product name must be at least 2 characters.');
    }
    updates.name = name;
  }

  if (body.category !== undefined) {
    const category = typeof body.category === 'string' ? body.category.trim().slice(0, 50) : '';
    if (!category) {
      throw new AppError(400, 'Please enter a valid category.');
    }
    updates.category = category;
  }

  if (body.aliases !== undefined) {
    updates.aliases = parseAliases(body.aliases);
  }

  if (body.unit !== undefined) {
    const unit = typeof body.unit === 'string' ? body.unit.trim().slice(0, 20) : '';
    if (!unit) {
      throw new AppError(400, 'Please choose a unit (e.g. kg, pcs, packet).');
    }
    updates.unit = unit;
  }

  if (body.purchasePrice !== undefined || body.purchase_price !== undefined) {
    updates.purchase_price = roundMoney(
      parseNonNegativeNumber(body.purchasePrice ?? body.purchase_price, 'Purchase price')
    );
  }

  if (body.sellingPrice !== undefined || body.selling_price !== undefined) {
    updates.selling_price = roundMoney(
      parseNonNegativeNumber(body.sellingPrice ?? body.selling_price, 'Selling price')
    );
  }

  if (body.availableStock !== undefined || body.available_stock !== undefined) {
    updates.available_stock = roundStock(
      parseNonNegativeNumber(body.availableStock ?? body.available_stock, 'Available stock')
    );
  }

  if (body.lowStockThreshold !== undefined || body.low_stock_threshold !== undefined) {
    updates.low_stock_threshold = roundStock(
      parseNonNegativeNumber(
        body.lowStockThreshold ?? body.low_stock_threshold,
        'Low-stock threshold'
      )
    );
  }

  if (Object.keys(updates).length === 0) {
    throw new AppError(400, 'No product fields provided to update.');
  }

  const { data, error } = await supabase
    .from('products')
    .update(updates)
    .eq('id', productId)
    .eq('shop_id', shopId)
    .select(PRODUCT_SELECT)
    .maybeSingle();

  if (error) {
    throw new AppError(500, 'Could not update product details. Please try again.');
  }
  if (!data) {
    throw new AppError(404, 'Product not found in your shop.');
  }

  return normalizeProduct(data as Record<string, unknown>);
}

export async function adjustProductStock(
  supabase: SupabaseClient,
  shopId: string,
  productId: string,
  body: Record<string, unknown>
): Promise<ProductDTO> {
  if (!productId || productId.length < 8) {
    throw new AppError(400, 'Invalid product identifier.');
  }

  const mode = typeof body.mode === 'string' ? body.mode : 'set';
  if (!['set', 'add', 'subtract'].includes(mode)) {
    throw new AppError(400, 'Stock update mode must be set, add, or subtract.');
  }

  const rawQty = typeof body.quantity === 'number' ? body.quantity : Number(body.quantity);
  if (!Number.isFinite(rawQty)) {
    throw new AppError(400, 'Please enter a valid stock quantity.');
  }
  if (mode === 'set' && rawQty < 0) {
    throw new AppError(400, 'Stock cannot be negative.');
  }
  if ((mode === 'add' || mode === 'subtract') && rawQty <= 0) {
    throw new AppError(400, 'Please enter a quantity greater than 0.');
  }

  const { data: existing, error: fetchError } = await supabase
    .from('products')
    .select(PRODUCT_SELECT)
    .eq('id', productId)
    .eq('shop_id', shopId)
    .maybeSingle();

  if (fetchError) {
    throw new AppError(500, 'Could not load current stock for this product.');
  }
  if (!existing) {
    throw new AppError(404, 'Product not found in your shop.');
  }

  const current = normalizeProduct(existing as Record<string, unknown>);
  let nextStock = current.available_stock;

  if (mode === 'set') {
    nextStock = roundStock(rawQty);
  } else if (mode === 'add') {
    nextStock = roundStock(current.available_stock + rawQty);
  } else {
    nextStock = roundStock(current.available_stock - rawQty);
  }

  if (nextStock < 0) {
    throw new AppError(
      400,
      `Not enough stock for ${current.name}. Available: ${current.available_stock} ${current.unit}, requested reduction: ${rawQty} ${current.unit}.`
    );
  }

  const { data: updated, error: updateError } = await supabase
    .from('products')
    .update({ available_stock: nextStock })
    .eq('id', productId)
    .eq('shop_id', shopId)
    .select(PRODUCT_SELECT)
    .single();

  if (updateError || !updated) {
    throw new AppError(500, 'Could not update stock right now. Please try again.');
  }

  return normalizeProduct(updated as Record<string, unknown>);
}

export async function deleteProduct(
  supabase: SupabaseClient,
  shopId: string,
  productId: string
): Promise<void> {
  if (!productId || productId.length < 8) {
    throw new AppError(400, 'Invalid product identifier.');
  }

  const { data, error } = await supabase
    .from('products')
    .delete()
    .eq('id', productId)
    .eq('shop_id', shopId)
    .select('id')
    .maybeSingle();

  if (error) {
    throw new AppError(500, 'Could not delete this product right now.');
  }
  if (!data) {
    throw new AppError(404, 'Product not found in your shop.');
  }
}
