import type { SupabaseClient } from '@supabase/supabase-js';
import type { ShopRecord } from '../routes/auth.ts';
import { AppError, roundMoney, roundStock } from './shopHelper.ts';

export interface LowStockProductSummary {
  id: string;
  name: string;
  category: string;
  available_stock: number;
  low_stock_threshold: number;
  unit: string;
  purchase_price: number;
  selling_price: number;
}

export interface DailySalesPoint {
  date: string; // YYYY-MM-DD (local server day key)
  label: string; // e.g., "15 Dec"
  shortDay: string; // e.g., "Tue"
  isToday: boolean;
  sales: number;
  purchases: number;
  expenses: number;
  grossProfit: number;
  salesCount: number;
}

export interface RecentTransactionItem {
  id: string;
  type: 'sale' | 'purchase' | 'expense' | 'credit_payment' | 'adjustment';
  direction: 'in' | 'out';
  amount: number;
  payment_method: string;
  description: string;
  reference_id: string | null;
  occurred_at: string;
}

export interface BusinessActivitySummary {
  headline: string;
  highlights: string[];
  todayEntriesCount: number;
  weekSalesTotal: number;
  previousWeekSalesTotal: number;
  weekSalesDeltaPercent: number | null;
  topPaymentMethod: string | null;
  netCashFlowToday: number;
  hasAnyActivity: boolean;
}

export interface VoiceSpeedStats {
  averageMs: number | null;
  averageSeconds: number | null;
  lastSeconds: number | null;
  sampleCount: number;
}

export interface ShopFinancialSummary {
  shop: ShopRecord;
  todaySalesTotal: number;
  todayCashReceived: number;
  todayCreditSalesTotal: number;
  todaySalesCount: number;
  todayPurchasesTotal: number;
  todayPurchasesCount: number;
  todayExpensesTotal: number;
  todayExpensesCount: number;
  totalExpenses14d: number;
  todayCogs: number;
  estimatedGrossProfit: number;
  totalInventoryValue: number;
  totalUdhaarToCollect: number;
  totalProductsCount: number;
  lowStockCount: number;
  lowStockProducts: LowStockProductSummary[];
  salesPerformance: DailySalesPoint[];
  weeklyRevenue: DailySalesPoint[];
  recentTransactions: RecentTransactionItem[];
  activitySummary: BusinessActivitySummary;
  voiceSpeedStats: VoiceSpeedStats;
}

function toLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatShortDateLabel(date: Date): string {
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function formatShortWeekday(date: Date): string {
  return date.toLocaleDateString('en-IN', { weekday: 'short' });
}

function computeSaleItemsCogs(
  items: unknown,
  purchasePriceByProductId: Map<string, number>
): number {
  if (!Array.isArray(items)) return 0;
  let cogs = 0;
  for (const rawItem of items) {
    const item = (rawItem ?? {}) as Record<string, unknown>;
    const qty = Number(item.quantity ?? 0);
    const storedCost =
      item.unit_cost !== undefined && item.unit_cost !== null
        ? Number(item.unit_cost)
        : item.product_id
          ? (purchasePriceByProductId.get(String(item.product_id)) ?? 0)
          : 0;

    if (Number.isFinite(qty) && qty > 0 && Number.isFinite(storedCost) && storedCost >= 0) {
      cogs = roundMoney(cogs + qty * storedCost);
    }
  }
  return cogs;
}

function formatPaymentLabel(method: string): string {
  switch (method) {
    case 'upi':
      return 'UPI';
    case 'cash':
      return 'Cash';
    case 'card':
      return 'Card';
    case 'credit':
      return 'Udhaar / Credit';
    case 'bank_transfer':
      return 'Bank Transfer';
    default:
      return method;
  }
}

/**
 * Computes all shop financial KPIs, 14-day sales performance, 7-day weekly revenue,
 * recent transactions, Khata receivable total, and cash vs credit totals strictly on the backend.
 */
export async function getShopFinancialSummary(
  supabase: SupabaseClient,
  shop: ShopRecord
): Promise<ShopFinancialSummary> {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const todayKey = toLocalDateKey(startOfToday);

  const startOf14Days = new Date(startOfToday);
  startOf14Days.setDate(startOf14Days.getDate() - 13);
  const fourteenDaysIso = startOf14Days.toISOString();

  const [
    salesRes,
    purchasesRes,
    expensesRes,
    standaloneTxnsRes,
    recentTxnsRes,
    productsRes,
    customersRes,
    voiceSpeedRes,
  ] = await Promise.all([
    supabase
      .from('sales')
      .select('total_amount, items, payment_method, sale_date')
      .eq('shop_id', shop.id)
      .gte('sale_date', fourteenDaysIso)
      .order('sale_date', { ascending: false })
      .limit(1000),
    supabase
      .from('purchases')
      .select('total_amount, purchase_date')
      .eq('shop_id', shop.id)
      .gte('purchase_date', fourteenDaysIso)
      .order('purchase_date', { ascending: false })
      .limit(1000),
    supabase
      .from('expenses')
      .select('amount, expense_date')
      .eq('shop_id', shop.id)
      .gte('expense_date', fourteenDaysIso)
      .order('expense_date', { ascending: false })
      .limit(1000),
    supabase
      .from('transactions')
      .select('type, amount, payment_method, occurred_at')
      .eq('shop_id', shop.id)
      .is('reference_id', null)
      .gte('occurred_at', fourteenDaysIso)
      .limit(500),
    supabase
      .from('transactions')
      .select('id, type, direction, amount, payment_method, description, reference_id, occurred_at')
      .eq('shop_id', shop.id)
      .order('occurred_at', { ascending: false })
      .limit(10),
    supabase
      .from('products')
      .select(
        'id, name, category, available_stock, low_stock_threshold, unit, purchase_price, selling_price'
      )
      .eq('shop_id', shop.id)
      .eq('is_active', true)
      .order('name', { ascending: true }),
    supabase
      .from('customers')
      .select('credit_balance')
      .eq('shop_id', shop.id)
      .gt('credit_balance', 0)
      .limit(500),
    supabase
      .from('transactions')
      .select('voice_duration_ms, voice_started_at, created_at')
      .eq('shop_id', shop.id)
      .eq('source', 'voice')
      .not('voice_duration_ms', 'is', null)
      .order('occurred_at', { ascending: false })
      .limit(200),
  ]);

  if (
    salesRes.error?.code === '42P01' ||
    purchasesRes.error?.code === '42P01' ||
    expensesRes.error?.code === '42P01' ||
    productsRes.error?.code === '42P01'
  ) {
    throw new AppError(
      503,
      'Database tables are not created yet. Please run supabase/schema.sql in Supabase SQL Editor.'
    );
  }

  let totalUdhaarToCollect = 0;
  for (const row of customersRes.data ?? []) {
    const bal = roundMoney(Number(row.credit_balance ?? 0));
    if (bal > 0) {
      totalUdhaarToCollect = roundMoney(totalUdhaarToCollect + bal);
    }
  }

  // 1. Product purchase price lookup + inventory valuation + low-stock list
  const purchasePriceByProductId = new Map<string, number>();
  const lowStockProducts: LowStockProductSummary[] = [];
  let totalInventoryValue = 0;
  const products = productsRes.data ?? [];

  for (const row of products) {
    const id = String(row.id);
    const stock = roundStock(Number(row.available_stock ?? 0));
    const threshold = roundStock(Number(row.low_stock_threshold ?? 0));
    const purchasePrice = roundMoney(Number(row.purchase_price ?? 0));
    const sellingPrice = roundMoney(Number(row.selling_price ?? 0));

    purchasePriceByProductId.set(id, purchasePrice);
    totalInventoryValue = roundMoney(totalInventoryValue + stock * purchasePrice);

    if (stock <= threshold) {
      lowStockProducts.push({
        id,
        name: String(row.name ?? ''),
        category: String(row.category ?? 'General'),
        available_stock: stock,
        low_stock_threshold: threshold,
        unit: String(row.unit ?? 'pcs'),
        purchase_price: purchasePrice,
        selling_price: sellingPrice,
      });
    }
  }

  lowStockProducts.sort((a, b) => a.available_stock - b.available_stock);

  // 2. Initialize 14 daily buckets
  const bucketMap = new Map<string, DailySalesPoint & { cogs: number }>();
  const orderedKeys: string[] = [];

  for (let offset = 13; offset >= 0; offset -= 1) {
    const d = new Date(startOfToday);
    d.setDate(d.getDate() - offset);
    const key = toLocalDateKey(d);
    orderedKeys.push(key);
    bucketMap.set(key, {
      date: key,
      label: formatShortDateLabel(d),
      shortDay: formatShortWeekday(d),
      isToday: key === todayKey,
      sales: 0,
      purchases: 0,
      expenses: 0,
      grossProfit: 0,
      salesCount: 0,
      cogs: 0,
    });
  }

  let todaySalesTotal = 0;
  let todayCashReceived = 0;
  let todayCreditSalesTotal = 0;
  let todaySalesCount = 0;
  let todayCogs = 0;
  let todayPurchasesTotal = 0;
  let todayPurchasesCount = 0;
  let todayExpensesTotal = 0;
  let todayExpensesCount = 0;
  let totalExpenses14d = 0;

  const paymentMethodCounts = new Map<string, number>();

  // 3. Aggregate Sales across 14 days
  // Credit sales count toward total sales & gross profit, but NOT toward cash received!
  for (const sale of salesRes.data ?? []) {
    const amt = roundMoney(Number(sale.total_amount ?? 0));
    if (!Number.isFinite(amt) || amt <= 0) continue;

    const saleDate = new Date(String(sale.sale_date ?? ''));
    const key = Number.isNaN(saleDate.getTime()) ? todayKey : toLocalDateKey(saleDate);
    const itemCogs = computeSaleItemsCogs(sale.items, purchasePriceByProductId);
    const pm = typeof sale.payment_method === 'string' ? sale.payment_method : 'cash';

    const bucket = bucketMap.get(key);
    if (bucket) {
      bucket.sales = roundMoney(bucket.sales + amt);
      bucket.cogs = roundMoney(bucket.cogs + itemCogs);
      bucket.salesCount += 1;
    }

    if (key === todayKey) {
      todaySalesTotal = roundMoney(todaySalesTotal + amt);
      todaySalesCount += 1;
      todayCogs = roundMoney(todayCogs + itemCogs);
      if (pm === 'credit') {
        todayCreditSalesTotal = roundMoney(todayCreditSalesTotal + amt);
      } else {
        todayCashReceived = roundMoney(todayCashReceived + amt);
      }
    }

    paymentMethodCounts.set(pm, (paymentMethodCounts.get(pm) ?? 0) + 1);
  }

  // 4. Aggregate Purchases across 14 days
  for (const purchase of purchasesRes.data ?? []) {
    const amt = roundMoney(Number(purchase.total_amount ?? 0));
    if (!Number.isFinite(amt) || amt <= 0) continue;

    const pDate = new Date(String(purchase.purchase_date ?? ''));
    const key = Number.isNaN(pDate.getTime()) ? todayKey : toLocalDateKey(pDate);

    const bucket = bucketMap.get(key);
    if (bucket) {
      bucket.purchases = roundMoney(bucket.purchases + amt);
    }

    if (key === todayKey) {
      todayPurchasesTotal = roundMoney(todayPurchasesTotal + amt);
      todayPurchasesCount += 1;
    }
  }

  // 5. Aggregate Expenses across 14 days
  for (const expense of expensesRes.data ?? []) {
    const amt = roundMoney(Number(expense.amount ?? 0));
    if (!Number.isFinite(amt) || amt <= 0) continue;

    const eDate = new Date(String(expense.expense_date ?? ''));
    const key = Number.isNaN(eDate.getTime()) ? todayKey : toLocalDateKey(eDate);
    totalExpenses14d = roundMoney(totalExpenses14d + amt);

    const bucket = bucketMap.get(key);
    if (bucket) {
      bucket.expenses = roundMoney(bucket.expenses + amt);
    }

    if (key === todayKey) {
      todayExpensesTotal = roundMoney(todayExpensesTotal + amt);
      todayExpensesCount += 1;
    }
  }

  // 6. Include standalone transactions (including credit_payment inflows!)
  for (const txn of standaloneTxnsRes.data ?? []) {
    const amt = roundMoney(Number(txn.amount ?? 0));
    if (!Number.isFinite(amt) || amt <= 0) continue;

    const tDate = new Date(String(txn.occurred_at ?? ''));
    const key = Number.isNaN(tDate.getTime()) ? todayKey : toLocalDateKey(tDate);
    const bucket = bucketMap.get(key);
    const pm = typeof txn.payment_method === 'string' ? txn.payment_method : 'cash';

    if (txn.type === 'sale') {
      if (bucket) {
        bucket.sales = roundMoney(bucket.sales + amt);
        bucket.salesCount += 1;
      }
      if (key === todayKey) {
        todaySalesTotal = roundMoney(todaySalesTotal + amt);
        todaySalesCount += 1;
        if (pm === 'credit') {
          todayCreditSalesTotal = roundMoney(todayCreditSalesTotal + amt);
        } else {
          todayCashReceived = roundMoney(todayCashReceived + amt);
        }
      }
      paymentMethodCounts.set(pm, (paymentMethodCounts.get(pm) ?? 0) + 1);
    } else if (txn.type === 'credit_payment') {
      // Udhaar payments received count as real cash/UPI received!
      if (key === todayKey) {
        todayCashReceived = roundMoney(todayCashReceived + amt);
      }
    } else if (txn.type === 'purchase') {
      if (bucket) {
        bucket.purchases = roundMoney(bucket.purchases + amt);
      }
      if (key === todayKey) {
        todayPurchasesTotal = roundMoney(todayPurchasesTotal + amt);
        todayPurchasesCount += 1;
      }
    } else if (txn.type === 'expense') {
      totalExpenses14d = roundMoney(totalExpenses14d + amt);
      if (bucket) {
        bucket.expenses = roundMoney(bucket.expenses + amt);
      }
      if (key === todayKey) {
        todayExpensesTotal = roundMoney(todayExpensesTotal + amt);
        todayExpensesCount += 1;
      }
    }
  }

  const salesPerformance: DailySalesPoint[] = orderedKeys.map((key) => {
    const b = bucketMap.get(key)!;
    return {
      date: b.date,
      label: b.label,
      shortDay: b.shortDay,
      isToday: b.isToday,
      sales: b.sales,
      purchases: b.purchases,
      expenses: b.expenses,
      grossProfit: roundMoney(b.sales - b.cogs),
      salesCount: b.salesCount,
    };
  });

  const weeklyRevenue = salesPerformance.slice(-7);
  const previousWeekPoints = salesPerformance.slice(0, 7);

  const weekSalesTotal = roundMoney(
    weeklyRevenue.reduce((sum, day) => sum + day.sales, 0)
  );
  const previousWeekSalesTotal = roundMoney(
    previousWeekPoints.reduce((sum, day) => sum + day.sales, 0)
  );

  let weekSalesDeltaPercent: number | null = null;
  if (previousWeekSalesTotal > 0) {
    weekSalesDeltaPercent = Math.round(
      ((weekSalesTotal - previousWeekSalesTotal) / previousWeekSalesTotal) * 100
    );
  }

  const recentTransactions: RecentTransactionItem[] = (recentTxnsRes.data ?? []).map((row) => ({
    id: String(row.id),
    type:
      row.type === 'sale' ||
      row.type === 'purchase' ||
      row.type === 'expense' ||
      row.type === 'credit_payment'
        ? row.type
        : 'adjustment',
    direction: row.direction === 'in' ? 'in' : 'out',
    amount: roundMoney(Number(row.amount ?? 0)),
    payment_method: String(row.payment_method ?? 'cash'),
    description: String(row.description ?? '').trim() || 'Shop transaction',
    reference_id: row.reference_id ? String(row.reference_id) : null,
    occurred_at: String(row.occurred_at ?? ''),
  }));

  let topPaymentMethod: string | null = null;
  let maxPmCount = 0;
  for (const [pm, count] of paymentMethodCounts.entries()) {
    if (count > maxPmCount) {
      maxPmCount = count;
      topPaymentMethod = pm;
    }
  }

  const estimatedGrossProfit = roundMoney(todaySalesTotal - todayCogs);
  const todayEntriesCount = todaySalesCount + todayPurchasesCount + todayExpensesCount;
  // Net cash flow excludes credit sales and includes udhaar payments received
  const netCashFlowToday = roundMoney(
    todayCashReceived - todayPurchasesTotal - todayExpensesTotal
  );
  const hasAnyActivity =
    recentTransactions.length > 0 ||
    todayEntriesCount > 0 ||
    weekSalesTotal > 0 ||
    previousWeekSalesTotal > 0;

  const highlights: string[] = [];
  let headline = '';

  if (!hasAnyActivity) {
    headline = 'Your shop ledger is fresh and ready for its first entry.';
    highlights.push('Tap the mic to record a sale in Marathi, Hindi, or English.');
    if (products.length === 0) {
      highlights.push('Add your regular kirana products in Inventory for automatic stock tracking.');
    } else {
      highlights.push(
        `${products.length} ${products.length === 1 ? 'product is' : 'products are'} loaded in inventory and ready to sell.`
      );
    }
  } else {
    if (todayEntriesCount > 0) {
      headline = `${todayEntriesCount} ${todayEntriesCount === 1 ? 'entry' : 'entries'} logged today with ${todaySalesCount} ${todaySalesCount === 1 ? 'sale' : 'sales'}.`;
    } else {
      headline = 'No entries recorded today yet — your 7-day history is up to date.';
    }

    if (todayCreditSalesTotal > 0) {
      highlights.push(
        `₹${todayCreditSalesTotal.toLocaleString('en-IN')} of today's sales are on Udhaar (not counted as cash received).`
      );
    } else if (topPaymentMethod) {
      highlights.push(
        `Most customers paid via ${formatPaymentLabel(topPaymentMethod)} over the last 14 days.`
      );
    }

    if (totalUdhaarToCollect > 0) {
      highlights.push(
        `₹${totalUdhaarToCollect.toLocaleString('en-IN')} pending to collect across your Khata ledger.`
      );
    } else if (weekSalesDeltaPercent !== null) {
      if (weekSalesDeltaPercent > 0) {
        highlights.push(`7-day sales are up ${weekSalesDeltaPercent}% compared to the prior week.`);
      } else if (weekSalesDeltaPercent < 0) {
        highlights.push(
          `7-day sales are ${Math.abs(weekSalesDeltaPercent)}% lower than the prior week.`
        );
      } else {
        highlights.push('7-day sales are tracking steady with the prior week.');
      }
    }

    if (lowStockProducts.length > 0) {
      const firstFew = lowStockProducts
        .slice(0, 2)
        .map((p) => p.name)
        .join(', ');
      highlights.push(
        `${lowStockProducts.length} ${lowStockProducts.length === 1 ? 'item needs' : 'items need'} restocking (${firstFew}${lowStockProducts.length > 2 ? ' and more' : ''}).`
      );
    } else if (products.length > 0) {
      highlights.push('All inventory items are currently above their low-stock thresholds.');
    }
  }

  // Compute real voice speed stats (mic press -> saved) strictly from stored database rows
  const validDurationsMs: number[] = [];
  if (!voiceSpeedRes.error && Array.isArray(voiceSpeedRes.data)) {
    for (const row of voiceSpeedRes.data) {
      const rec = row as Record<string, unknown>;
      let durationMs = Number(rec.voice_duration_ms);
      if (!Number.isFinite(durationMs) || durationMs <= 0) {
        const started =
          typeof rec.voice_started_at === 'string' ? Date.parse(rec.voice_started_at) : NaN;
        const saved =
          typeof rec.created_at === 'string' ? Date.parse(rec.created_at) : NaN;
        if (Number.isFinite(started) && Number.isFinite(saved)) {
          durationMs = saved - started;
        }
      }
      if (Number.isFinite(durationMs) && durationMs >= 100 && durationMs <= 900_000) {
        validDurationsMs.push(durationMs);
      }
    }
  }

  const speedSampleCount = validDurationsMs.length;
  const averageVoiceMs =
    speedSampleCount > 0
      ? Math.round(
          validDurationsMs.reduce((sum, ms) => sum + ms, 0) / speedSampleCount
        )
      : null;
  const voiceSpeedStats: VoiceSpeedStats = {
    averageMs: averageVoiceMs,
    averageSeconds:
      averageVoiceMs !== null ? Math.round((averageVoiceMs / 1000) * 10) / 10 : null,
    lastSeconds:
      speedSampleCount > 0
        ? Math.round((validDurationsMs[0] / 1000) * 10) / 10
        : null,
    sampleCount: speedSampleCount,
  };

  return {
    shop,
    todaySalesTotal,
    todayCashReceived,
    todayCreditSalesTotal,
    todaySalesCount,
    todayPurchasesTotal,
    todayPurchasesCount,
    todayExpensesTotal,
    todayExpensesCount,
    totalExpenses14d,
    todayCogs,
    estimatedGrossProfit,
    totalInventoryValue,
    totalUdhaarToCollect,
    totalProductsCount: products.length,
    lowStockCount: lowStockProducts.length,
    lowStockProducts,
    salesPerformance,
    weeklyRevenue,
    recentTransactions,
    activitySummary: {
      headline,
      highlights: highlights.slice(0, 3),
      todayEntriesCount,
      weekSalesTotal,
      previousWeekSalesTotal,
      weekSalesDeltaPercent,
      topPaymentMethod,
      netCashFlowToday,
      hasAnyActivity,
    },
    voiceSpeedStats,
  };
}
