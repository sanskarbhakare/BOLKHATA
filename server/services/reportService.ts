import type { SupabaseClient } from '@supabase/supabase-js';
import type { ShopRecord } from '../routes/auth.ts';
import { AppError, roundMoney, roundStock } from './shopHelper.ts';

export type ReportPeriod = 'daily' | 'weekly' | 'monthly';

export interface ReportTrendPoint {
  date: string;
  label: string;
  sales: number;
  cashReceived: number;
  creditSales: number;
  expenses: number;
  grossProfit: number;
}

export interface ExpenseCategoryBreakdown {
  category: string;
  amount: number;
  count: number;
  percentage: number;
}

export interface ProductPerformanceRow {
  name: string;
  unit: string;
  quantitySold: number;
  revenue: number;
  cost: number;
  estimatedProfit: number;
  marginPercent: number;
}

export interface ShopReportResponse {
  period: ReportPeriod;
  periodLabel: string;
  startDate: string;
  endDate: string;
  shopName: string;
  currency: string;
  totals: {
    salesTotal: number;
    cashReceived: number;
    creditSalesTotal: number;
    creditPaymentsReceived: number;
    purchasesTotal: number;
    expensesTotal: number;
    cogs: number;
    estimatedGrossProfit: number;
    estimatedNetProfit: number;
    salesCount: number;
    averageBillValue: number;
    totalUdhaarToCollect: number;
  };
  trend: ReportTrendPoint[];
  expenseBreakdown: ExpenseCategoryBreakdown[];
  productPerformance: ProductPerformanceRow[];
}

function toLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDateLabel(date: Date): string {
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/**
 * Generates daily, weekly, or monthly shop financial reports strictly from Supabase rows
 * with all totals, margins, expense breakdowns, and product performance computed on the backend.
 */
export async function getShopReport(
  supabase: SupabaseClient,
  shop: ShopRecord,
  period: ReportPeriod
): Promise<ShopReportResponse> {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

  const periodDays = period === 'daily' ? 1 : period === 'weekly' ? 7 : 30;
  const chartDays = period === 'monthly' ? 30 : 7;

  const periodStart = new Date(startOfToday);
  periodStart.setDate(periodStart.getDate() - (periodDays - 1));
  const chartStart = new Date(startOfToday);
  chartStart.setDate(chartStart.getDate() - (chartDays - 1));

  const queryStart = chartStart < periodStart ? chartStart : periodStart;
  const queryStartIso = queryStart.toISOString();
  const periodStartKey = toLocalDateKey(periodStart);

  const [salesRes, purchasesRes, expensesRes, creditPaymentsRes, productsRes, customersRes] =
    await Promise.all([
      supabase
        .from('sales')
        .select('total_amount, items, payment_method, sale_date')
        .eq('shop_id', shop.id)
        .gte('sale_date', queryStartIso)
        .order('sale_date', { ascending: false })
        .limit(2000),
      supabase
        .from('purchases')
        .select('total_amount, purchase_date')
        .eq('shop_id', shop.id)
        .gte('purchase_date', queryStartIso)
        .limit(2000),
      supabase
        .from('expenses')
        .select('category, amount, expense_date')
        .eq('shop_id', shop.id)
        .gte('expense_date', queryStartIso)
        .limit(2000),
      supabase
        .from('transactions')
        .select('amount, occurred_at')
        .eq('shop_id', shop.id)
        .eq('type', 'credit_payment')
        .gte('occurred_at', queryStartIso)
        .limit(1000),
      supabase
        .from('products')
        .select('id, purchase_price')
        .eq('shop_id', shop.id)
        .limit(1000),
      supabase
        .from('customers')
        .select('credit_balance')
        .eq('shop_id', shop.id)
        .gt('credit_balance', 0)
        .limit(500),
    ]);

  if (salesRes.error?.code === '42P01') {
    throw new AppError(
      503,
      'Database tables are missing. Please run supabase/schema.sql in Supabase SQL Editor.'
    );
  }

  const purchasePriceByProduct = new Map<string, number>();
  for (const p of productsRes.data ?? []) {
    purchasePriceByProduct.set(String(p.id), roundMoney(Number(p.purchase_price ?? 0)));
  }

  let totalUdhaarToCollect = 0;
  for (const c of customersRes.data ?? []) {
    const bal = roundMoney(Number(c.credit_balance ?? 0));
    if (bal > 0) {
      totalUdhaarToCollect = roundMoney(totalUdhaarToCollect + bal);
    }
  }

  // Initialize daily trend buckets
  const bucketMap = new Map<string, ReportTrendPoint & { cogs: number }>();
  const orderedKeys: string[] = [];

  for (let offset = chartDays - 1; offset >= 0; offset -= 1) {
    const d = new Date(startOfToday);
    d.setDate(d.getDate() - offset);
    const key = toLocalDateKey(d);
    orderedKeys.push(key);
    bucketMap.set(key, {
      date: key,
      label: formatDateLabel(d),
      sales: 0,
      cashReceived: 0,
      creditSales: 0,
      expenses: 0,
      grossProfit: 0,
      cogs: 0,
    });
  }

  let salesTotal = 0;
  let cashReceived = 0;
  let creditSalesTotal = 0;
  let creditPaymentsReceived = 0;
  let purchasesTotal = 0;
  let expensesTotal = 0;
  let cogs = 0;
  let salesCount = 0;

  const productAgg = new Map<
    string,
    { name: string; unit: string; quantitySold: number; revenue: number; cost: number }
  >();

  for (const sale of salesRes.data ?? []) {
    const amt = roundMoney(Number(sale.total_amount ?? 0));
    if (!Number.isFinite(amt) || amt <= 0) continue;

    const saleDate = new Date(String(sale.sale_date ?? ''));
    const key = Number.isNaN(saleDate.getTime()) ? toLocalDateKey(startOfToday) : toLocalDateKey(saleDate);
    const pm = typeof sale.payment_method === 'string' ? sale.payment_method : 'cash';
    const items = Array.isArray(sale.items) ? sale.items : [];

    let saleCogs = 0;
    for (const rawItem of items) {
      const item = (rawItem ?? {}) as Record<string, unknown>;
      const qty = Number(item.quantity ?? 0);
      const unitCost =
        item.unit_cost !== undefined && item.unit_cost !== null
          ? Number(item.unit_cost)
          : item.product_id
            ? (purchasePriceByProduct.get(String(item.product_id)) ?? 0)
            : 0;
      if (Number.isFinite(qty) && qty > 0 && Number.isFinite(unitCost) && unitCost >= 0) {
        saleCogs = roundMoney(saleCogs + qty * unitCost);
      }
    }

    const bucket = bucketMap.get(key);
    if (bucket) {
      bucket.sales = roundMoney(bucket.sales + amt);
      bucket.cogs = roundMoney(bucket.cogs + saleCogs);
      if (pm === 'credit') {
        bucket.creditSales = roundMoney(bucket.creditSales + amt);
      } else {
        bucket.cashReceived = roundMoney(bucket.cashReceived + amt);
      }
    }

    if (key >= periodStartKey) {
      salesTotal = roundMoney(salesTotal + amt);
      salesCount += 1;
      cogs = roundMoney(cogs + saleCogs);
      if (pm === 'credit') {
        creditSalesTotal = roundMoney(creditSalesTotal + amt);
      } else {
        cashReceived = roundMoney(cashReceived + amt);
      }

      for (const rawItem of items) {
        const item = (rawItem ?? {}) as Record<string, unknown>;
        const name = String(item.name ?? '').trim();
        if (!name) continue;
        const unit = String(item.unit ?? 'pcs').trim() || 'pcs';
        const qty = roundStock(Number(item.quantity ?? 0));
        const rev = roundMoney(Number(item.line_total ?? 0));
        const unitCost =
          item.unit_cost !== undefined && item.unit_cost !== null
            ? Number(item.unit_cost)
            : item.product_id
              ? (purchasePriceByProduct.get(String(item.product_id)) ?? 0)
              : 0;
        const lineCost = roundMoney(Math.max(0, qty * unitCost));

        const aggKey = `${name.toLowerCase()}::${unit.toLowerCase()}`;
        const existing = productAgg.get(aggKey);
        if (existing) {
          existing.quantitySold = roundStock(existing.quantitySold + qty);
          existing.revenue = roundMoney(existing.revenue + rev);
          existing.cost = roundMoney(existing.cost + lineCost);
        } else {
          productAgg.set(aggKey, {
            name,
            unit,
            quantitySold: qty,
            revenue: rev,
            cost: lineCost,
          });
        }
      }
    }
  }

  // Udhaar payments received count toward cash received
  for (const pay of creditPaymentsRes.data ?? []) {
    const amt = roundMoney(Number(pay.amount ?? 0));
    if (!Number.isFinite(amt) || amt <= 0) continue;
    const pDate = new Date(String(pay.occurred_at ?? ''));
    const key = Number.isNaN(pDate.getTime()) ? toLocalDateKey(startOfToday) : toLocalDateKey(pDate);

    const bucket = bucketMap.get(key);
    if (bucket) {
      bucket.cashReceived = roundMoney(bucket.cashReceived + amt);
    }

    if (key >= periodStartKey) {
      creditPaymentsReceived = roundMoney(creditPaymentsReceived + amt);
      cashReceived = roundMoney(cashReceived + amt);
    }
  }

  for (const purchase of purchasesRes.data ?? []) {
    const amt = roundMoney(Number(purchase.total_amount ?? 0));
    if (!Number.isFinite(amt) || amt <= 0) continue;
    const pDate = new Date(String(purchase.purchase_date ?? ''));
    const key = Number.isNaN(pDate.getTime()) ? toLocalDateKey(startOfToday) : toLocalDateKey(pDate);
    if (key >= periodStartKey) {
      purchasesTotal = roundMoney(purchasesTotal + amt);
    }
  }

  const expenseCatMap = new Map<string, { amount: number; count: number }>();

  for (const exp of expensesRes.data ?? []) {
    const amt = roundMoney(Number(exp.amount ?? 0));
    if (!Number.isFinite(amt) || amt <= 0) continue;
    const eDate = new Date(String(exp.expense_date ?? ''));
    const key = Number.isNaN(eDate.getTime()) ? toLocalDateKey(startOfToday) : toLocalDateKey(eDate);

    const bucket = bucketMap.get(key);
    if (bucket) {
      bucket.expenses = roundMoney(bucket.expenses + amt);
    }

    if (key >= periodStartKey) {
      expensesTotal = roundMoney(expensesTotal + amt);
      const cat = String(exp.category ?? 'General').trim() || 'General';
      const prev = expenseCatMap.get(cat);
      if (prev) {
        prev.amount = roundMoney(prev.amount + amt);
        prev.count += 1;
      } else {
        expenseCatMap.set(cat, { amount: amt, count: 1 });
      }
    }
  }

  const expenseBreakdown: ExpenseCategoryBreakdown[] = Array.from(expenseCatMap.entries())
    .map(([category, info]) => ({
      category,
      amount: info.amount,
      count: info.count,
      percentage: expensesTotal > 0 ? Math.round((info.amount / expensesTotal) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const productPerformance: ProductPerformanceRow[] = Array.from(productAgg.values())
    .map((p) => {
      const estimatedProfit = roundMoney(p.revenue - p.cost);
      const marginPercent = p.revenue > 0 ? Math.round((estimatedProfit / p.revenue) * 100) : 0;
      return {
        ...p,
        estimatedProfit,
        marginPercent,
      };
    })
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 30);

  const trend: ReportTrendPoint[] = orderedKeys.map((key) => {
    const b = bucketMap.get(key)!;
    return {
      date: b.date,
      label: b.label,
      sales: b.sales,
      cashReceived: b.cashReceived,
      creditSales: b.creditSales,
      expenses: b.expenses,
      grossProfit: roundMoney(b.sales - b.cogs),
    };
  });

  const estimatedGrossProfit = roundMoney(salesTotal - cogs);
  const estimatedNetProfit = roundMoney(estimatedGrossProfit - expensesTotal);
  const averageBillValue = salesCount > 0 ? roundMoney(salesTotal / salesCount) : 0;

  const periodLabel =
    period === 'daily'
      ? `Today (${formatDateLabel(startOfToday)})`
      : period === 'weekly'
        ? 'Last 7 Days'
        : 'Last 30 Days';

  return {
    period,
    periodLabel,
    startDate: periodStartKey,
    endDate: toLocalDateKey(startOfToday),
    shopName: shop.name,
    currency: shop.currency || 'INR',
    totals: {
      salesTotal,
      cashReceived,
      creditSalesTotal,
      creditPaymentsReceived,
      purchasesTotal,
      expensesTotal,
      cogs,
      estimatedGrossProfit,
      estimatedNetProfit,
      salesCount,
      averageBillValue,
      totalUdhaarToCollect,
    },
    trend,
    expenseBreakdown,
    productPerformance,
  };
}
