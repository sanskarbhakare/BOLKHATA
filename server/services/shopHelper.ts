import type { SupabaseClient } from '@supabase/supabase-js';
import type { ShopRecord } from '../routes/auth.ts';

export class AppError extends Error {
  statusCode: number;
  code?: string;

  constructor(statusCode: number, message: string, code?: string) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function roundStock(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

export async function requireOwnedShop(
  supabase: SupabaseClient,
  userId: string
): Promise<ShopRecord> {
  const { data: shop, error } = await supabase
    .from('shops')
    .select('id, owner_id, name, owner_name, business_category, preferred_language, currency')
    .eq('owner_id', userId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) {
    if (error.code === '42P01') {
      throw new AppError(
        503,
        'Database tables are not set up yet. Please run supabase/schema.sql in Supabase SQL Editor.',
        'SCHEMA_MISSING'
      );
    }
    throw new AppError(500, 'Could not load your shop details right now.');
  }

  if (!shop) {
    throw new AppError(
      400,
      'Please finish setting up your shop before managing inventory or transactions.',
      'SHOP_NOT_FOUND'
    );
  }

  return shop as ShopRecord;
}
