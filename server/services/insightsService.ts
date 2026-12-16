import type { SupabaseClient } from '@supabase/supabase-js';
import { getPublicConfigStatus, getServerConfig } from '../../config/env.ts';
import type { ShopRecord } from '../routes/auth.ts';
import { AppError, roundMoney, roundStock } from './shopHelper.ts';
import {
  synthesizeSpeechWithBulbul,
  type SupportedShopLanguage,
} from './sarvamService.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const SARVAM_CHAT_ENDPOINT = 'https://api.sarvam.ai/v1/chat/completions';

export interface ProductStockRunwayItem {
  id: string;
  name: string;
  unit: string;
  availableStock: number;
  lowStockThreshold: number;
  soldLast14d: number;
  dailySalesRate: number | null;
  estimatedDaysLeft: number | null;
  needsRestockNow: boolean;
  restockReason: 'out_of_stock' | 'below_threshold' | 'running_low_soon' | null;
}

export interface WeekdaySalesComparison {
  todayDate: string;
  todayWeekdayIndex: number; // 0 = Sun .. 6 = Sat
  lastWeekSameDayDate: string;
  todaySales: number;
  todaySalesCount: number;
  lastWeekSameDaySales: number;
  lastWeekSameDayCount: number;
  deltaAmount: number;
  percentChange: number | null;
  hasEnoughData: boolean;
}

export interface WeeklyBestSellerItem {
  productId: string | null;
  name: string;
  unit: string;
  quantitySold: number;
  revenue: number;
  estimatedProfit: number;
}

export interface OldestDueCustomerItem {
  id: string;
  name: string;
  phone: string | null;
  balance: number;
  oldestDueDate: string;
  daysPending: number;
}

export interface KhataInsightsSummary {
  totalToCollect: number;
  customersWithDueCount: number;
  oldestDues: OldestDueCustomerItem[];
}

export interface PlainInsightLine {
  id: 'weekday_sales' | 'restock' | 'stock_runway' | 'best_sellers' | 'khata';
  tone: 'positive' | 'warning' | 'neutral';
  text: string;
  hasData: boolean;
}

export interface ShopProactiveInsights {
  generatedAt: string;
  currency: string;
  language: SupportedShopLanguage;
  rateWindowDays: number;
  stockRunway: ProductStockRunwayItem[];
  restockNow: ProductStockRunwayItem[];
  weekdayComparison: WeekdaySalesComparison;
  bestSellersWeek: WeeklyBestSellerItem[];
  khata: KhataInsightsSummary;
  insights: PlainInsightLine[];
  aiRephrased: boolean;
}

export interface EndOfDaySummaryResponse {
  generatedAt: string;
  language: SupportedShopLanguage;
  currency: string;
  text: string;
  metrics: {
    todaySales: number;
    todaySalesCount: number;
    estimatedGrossProfit: number;
    todayPurchases: number;
    todayExpenses: number;
    pendingKhataTotal: number;
    customersWithDueCount: number;
    restockNowCount: number;
    restockItemNames: string[];
    weekdayPercentChange: number | null;
  };
  audioBase64: string | null;
  audioMimeType: string | null;
  audioError: string | null;
}

interface RawProductRow {
  id: string;
  name: string;
  unit: string;
  purchase_price: number;
  selling_price: number;
  available_stock: number;
  low_stock_threshold: number;
  is_active?: boolean;
}

interface RawSaleRow {
  id?: string;
  customer_id?: string | null;
  customer_name?: string | null;
  total_amount: number;
  payment_method: string;
  items: unknown;
  sale_date: string;
}

interface RawCustomerRow {
  id: string;
  name: string;
  phone: string | null;
  credit_balance: number;
  created_at: string;
}

function toLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatIndianNumber(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const hasDecimals = Math.round(Math.abs(safe) * 100) % 100 !== 0;
  return safe.toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? 1 : 0,
    maximumFractionDigits: 1,
  });
}

function formatCurrencyText(amount: number, currency: string): string {
  const symbol =
    currency === 'USD' ? '$' : currency === 'GBP' ? '£' : currency === 'AED' ? 'AED ' : '₹';
  const safe = Number.isFinite(amount) ? amount : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const hasDecimals = Math.round(abs * 100) % 100 !== 0;
  return `${sign}${symbol}${abs.toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

function formatSpokenAmount(amount: number, currency: string, language: SupportedShopLanguage): string {
  const safe = Math.round((Number.isFinite(amount) ? amount : 0) * 100) / 100;
  const absFormatted = Math.abs(safe).toLocaleString('en-IN', {
    minimumFractionDigits: Math.round(Math.abs(safe) * 100) % 100 !== 0 ? 2 : 0,
    maximumFractionDigits: 2,
  });
  const prefix = safe < 0 ? (language === 'mr' ? 'उणे ' : language === 'hi' ? 'माइनस ' : 'minus ') : '';
  const unit =
    currency === 'INR'
      ? language === 'mr'
        ? 'रुपये'
        : language === 'hi'
          ? 'रुपये'
          : 'rupees'
      : currency;
  return `${prefix}${absFormatted} ${unit}`;
}

const WEEKDAY_NAMES: Record<SupportedShopLanguage, string[]> = {
  mr: ['रविवार', 'सोमवार', 'मंगळवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'],
  hi: ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
};

/**
 * Pure, deterministic backend calculation engine for proactive insights.
 * Every number is derived strictly from stored database rows.
 */
export function computeProactiveInsightsFromRecords(params: {
  now?: Date;
  currency: string;
  language: SupportedShopLanguage;
  products: RawProductRow[];
  sales14d: RawSaleRow[];
  customers: RawCustomerRow[];
  creditSalesForDues: Array<{
    customer_id: string | null;
    customer_name: string | null;
    sale_date: string;
  }>;
}): ShopProactiveInsights {
  const now = params.now ?? new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const todayKey = toLocalDateKey(startOfToday);

  const lastWeekSameDay = new Date(startOfToday);
  lastWeekSameDay.setDate(lastWeekSameDay.getDate() - 7);
  const lastWeekSameDayKey = toLocalDateKey(lastWeekSameDay);

  const startOf7Days = new Date(startOfToday);
  startOf7Days.setDate(startOf7Days.getDate() - 6);

  const productById = new Map<string, RawProductRow>();
  const productByLowerName = new Map<string, RawProductRow>();
  for (const prod of params.products) {
    productById.set(prod.id, prod);
    productByLowerName.set(prod.name.trim().toLowerCase(), prod);
  }

  // Track sales velocity (14d), best sellers (7d), today vs same weekday last week
  const soldQty14dByProductId = new Map<string, number>();
  const weekProductAgg = new Map<
    string,
    {
      productId: string | null;
      name: string;
      unit: string;
      quantitySold: number;
      revenue: number;
      cost: number;
    }
  >();

  let todaySales = 0;
  let todaySalesCount = 0;
  let lastWeekSameDaySales = 0;
  let lastWeekSameDayCount = 0;
  let earliestSaleMs: number | null = null;

  for (const sale of params.sales14d) {
    const saleDate = new Date(sale.sale_date);
    if (Number.isNaN(saleDate.getTime())) continue;
    const saleKey = toLocalDateKey(saleDate);
    const saleTotal = Number(sale.total_amount ?? 0);

    const saleDayStart = new Date(
      saleDate.getFullYear(),
      saleDate.getMonth(),
      saleDate.getDate(),
      0,
      0,
      0,
      0
    ).getTime();
    if (earliestSaleMs === null || saleDayStart < earliestSaleMs) {
      earliestSaleMs = saleDayStart;
    }

    if (saleKey === todayKey) {
      todaySales = roundMoney(todaySales + saleTotal);
      todaySalesCount += 1;
    } else if (saleKey === lastWeekSameDayKey) {
      lastWeekSameDaySales = roundMoney(lastWeekSameDaySales + saleTotal);
      lastWeekSameDayCount += 1;
    }

    const isInLast7Days = saleDate.getTime() >= startOf7Days.getTime();
    const items = Array.isArray(sale.items) ? sale.items : [];

    for (const rawItem of items) {
      const item = (rawItem ?? {}) as Record<string, unknown>;
      const qty = Number(item.quantity ?? 0);
      if (!Number.isFinite(qty) || qty <= 0) continue;

      const rawProdId =
        typeof item.product_id === 'string' && item.product_id.trim()
          ? item.product_id.trim()
          : null;
      const itemName = typeof item.name === 'string' ? item.name.trim() : '';
      const matchedProduct =
        (rawProdId ? productById.get(rawProdId) : undefined) ??
        (itemName ? productByLowerName.get(itemName.toLowerCase()) : undefined);

      if (matchedProduct) {
        soldQty14dByProductId.set(
          matchedProduct.id,
          roundStock((soldQty14dByProductId.get(matchedProduct.id) ?? 0) + qty)
        );
      }

      if (isInLast7Days) {
        const key = matchedProduct?.id ?? `custom:${(itemName || 'Item').toLowerCase()}`;
        const existing = weekProductAgg.get(key) ?? {
          productId: matchedProduct?.id ?? null,
          name: matchedProduct?.name ?? (itemName || 'General Sale'),
          unit: matchedProduct?.unit ?? (typeof item.unit === 'string' && item.unit ? item.unit : 'pcs'),
          quantitySold: 0,
          revenue: 0,
          cost: 0,
        };

        const lineTotal =
          item.line_total !== undefined && item.line_total !== null
            ? Number(item.line_total)
            : qty * Number(item.unit_price ?? 0);
        const unitCost =
          item.unit_cost !== undefined && item.unit_cost !== null
            ? Number(item.unit_cost)
            : matchedProduct
              ? Number(matchedProduct.purchase_price ?? 0)
              : 0;

        existing.quantitySold = roundStock(existing.quantitySold + qty);
        existing.revenue = roundMoney(existing.revenue + (Number.isFinite(lineTotal) ? lineTotal : 0));
        existing.cost = roundMoney(existing.cost + qty * (Number.isFinite(unitCost) ? unitCost : 0));
        weekProductAgg.set(key, existing);
      }
    }
  }

  // Observation window for daily sales rate: between 1 and 14 days based on actual recorded sales span
  const rateWindowDays =
    earliestSaleMs === null
      ? 0
      : Math.max(1, Math.min(14, Math.floor((startOfToday.getTime() - earliestSaleMs) / DAY_MS) + 1));

  // 1 & 2. Stock runway per product + items to restock now
  const stockRunway: ProductStockRunwayItem[] = params.products.map((prod) => {
    const availableStock = roundStock(Number(prod.available_stock ?? 0));
    const lowStockThreshold = roundStock(Number(prod.low_stock_threshold ?? 0));
    const soldLast14d = roundStock(soldQty14dByProductId.get(prod.id) ?? 0);
    const dailySalesRate =
      rateWindowDays > 0 && soldLast14d > 0
        ? Math.round((soldLast14d / rateWindowDays) * 100) / 100
        : null;

    let estimatedDaysLeft: number | null = null;
    if (availableStock <= 0) {
      estimatedDaysLeft = 0;
    } else if (dailySalesRate !== null && dailySalesRate > 0) {
      estimatedDaysLeft = Math.round((availableStock / dailySalesRate) * 10) / 10;
    }

    let restockReason: ProductStockRunwayItem['restockReason'] = null;
    if (availableStock <= 0) {
      restockReason = 'out_of_stock';
    } else if (availableStock <= lowStockThreshold) {
      restockReason = 'below_threshold';
    } else if (estimatedDaysLeft !== null && estimatedDaysLeft <= 5) {
      restockReason = 'running_low_soon';
    }

    return {
      id: prod.id,
      name: prod.name,
      unit: prod.unit,
      availableStock,
      lowStockThreshold,
      soldLast14d,
      dailySalesRate,
      estimatedDaysLeft,
      needsRestockNow: restockReason !== null,
      restockReason,
    };
  });

  // Sort runway: lowest estimatedDaysLeft first, then items without rate by stock level
  stockRunway.sort((a, b) => {
    if (a.estimatedDaysLeft !== null && b.estimatedDaysLeft !== null) {
      return a.estimatedDaysLeft - b.estimatedDaysLeft;
    }
    if (a.estimatedDaysLeft !== null) return -1;
    if (b.estimatedDaysLeft !== null) return 1;
    return a.availableStock - b.availableStock;
  });

  const restockNow = stockRunway.filter((item) => item.needsRestockNow);

  // 3. Today vs same weekday last week
  const deltaAmount = roundMoney(todaySales - lastWeekSameDaySales);
  const hasWeekdayBaseline = lastWeekSameDaySales > 0;
  const percentChange = hasWeekdayBaseline
    ? Math.round(((todaySales - lastWeekSameDaySales) / lastWeekSameDaySales) * 1000) / 10
    : null;

  const weekdayComparison: WeekdaySalesComparison = {
    todayDate: todayKey,
    todayWeekdayIndex: startOfToday.getDay(),
    lastWeekSameDayDate: lastWeekSameDayKey,
    todaySales,
    todaySalesCount,
    lastWeekSameDaySales,
    lastWeekSameDayCount,
    deltaAmount,
    percentChange,
    hasEnoughData: hasWeekdayBaseline,
  };

  // 4. Best-selling products this week
  const bestSellersWeek: WeeklyBestSellerItem[] = Array.from(weekProductAgg.values())
    .sort((a, b) => b.revenue - a.revenue || b.quantitySold - a.quantitySold)
    .slice(0, 5)
    .map((entry) => ({
      productId: entry.productId,
      name: entry.name,
      unit: entry.unit,
      quantitySold: entry.quantitySold,
      revenue: entry.revenue,
      estimatedProfit: roundMoney(entry.revenue - entry.cost),
    }));

  // 5. Total Khata to collect + customers with oldest dues
  const oldestCreditDateByCustomerId = new Map<string, Date>();
  const oldestCreditDateByLowerName = new Map<string, Date>();

  for (const cs of params.creditSalesForDues) {
    const dt = new Date(cs.sale_date);
    if (Number.isNaN(dt.getTime())) continue;
    if (cs.customer_id) {
      const prev = oldestCreditDateByCustomerId.get(cs.customer_id);
      if (!prev || dt.getTime() < prev.getTime()) {
        oldestCreditDateByCustomerId.set(cs.customer_id, dt);
      }
    }
    if (cs.customer_name) {
      const key = cs.customer_name.trim().toLowerCase();
      const prev = oldestCreditDateByLowerName.get(key);
      if (!prev || dt.getTime() < prev.getTime()) {
        oldestCreditDateByLowerName.set(key, dt);
      }
    }
  }

  const dueCustomers = params.customers.filter((c) => Number(c.credit_balance ?? 0) > 0);
  const totalToCollect = roundMoney(
    dueCustomers.reduce((sum, c) => sum + Number(c.credit_balance ?? 0), 0)
  );

  const oldestDues: OldestDueCustomerItem[] = dueCustomers
    .map((c) => {
      const fallbackDate = new Date(c.created_at);
      const oldestDate =
        oldestCreditDateByCustomerId.get(c.id) ??
        oldestCreditDateByLowerName.get(c.name.trim().toLowerCase()) ??
        (Number.isNaN(fallbackDate.getTime()) ? startOfToday : fallbackDate);
      const daysPending = Math.max(0, Math.floor((now.getTime() - oldestDate.getTime()) / DAY_MS));
      return {
        id: c.id,
        name: c.name,
        phone: c.phone,
        balance: roundMoney(Number(c.credit_balance ?? 0)),
        oldestDueDate: oldestDate.toISOString(),
        daysPending,
      };
    })
    .sort((a, b) => b.daysPending - a.daysPending || b.balance - a.balance)
    .slice(0, 5);

  const khata: KhataInsightsSummary = {
    totalToCollect,
    customersWithDueCount: dueCustomers.length,
    oldestDues,
  };

  const insights = buildDeterministicInsightLines({
    language: params.language,
    currency: params.currency,
    weekdayComparison,
    restockNow,
    stockRunway,
    bestSellersWeek,
    khata,
    totalProductsCount: params.products.length,
  });

  return {
    generatedAt: now.toISOString(),
    currency: params.currency,
    language: params.language,
    rateWindowDays,
    stockRunway: stockRunway.slice(0, 8),
    restockNow: restockNow.slice(0, 8),
    weekdayComparison,
    bestSellersWeek,
    khata,
    insights,
    aiRephrased: false,
  };
}

function buildDeterministicInsightLines(params: {
  language: SupportedShopLanguage;
  currency: string;
  weekdayComparison: WeekdaySalesComparison;
  restockNow: ProductStockRunwayItem[];
  stockRunway: ProductStockRunwayItem[];
  bestSellersWeek: WeeklyBestSellerItem[];
  khata: KhataInsightsSummary;
  totalProductsCount: number;
}): PlainInsightLine[] {
  const { language, currency, weekdayComparison, restockNow, stockRunway, bestSellersWeek, khata } =
    params;
  const weekdayName = WEEKDAY_NAMES[language][weekdayComparison.todayWeekdayIndex];
  const lines: PlainInsightLine[] = [];

  // 1. Weekday comparison
  if (weekdayComparison.hasEnoughData && weekdayComparison.percentChange !== null) {
    const pctAbs = Math.abs(weekdayComparison.percentChange);
    const todayFmt = formatCurrencyText(weekdayComparison.todaySales, currency);
    const lastFmt = formatCurrencyText(weekdayComparison.lastWeekSameDaySales, currency);
    if (weekdayComparison.percentChange > 0) {
      lines.push({
        id: 'weekday_sales',
        tone: 'positive',
        hasData: true,
        text:
          language === 'mr'
            ? `आजची विक्री ${todayFmt} आहे — मागील ${weekdayName}पेक्षा (${lastFmt}) ${pctAbs}% जास्त.`
            : language === 'hi'
              ? `आज की बिक्री ${todayFmt} है — पिछले ${weekdayName} (${lastFmt}) से ${pctAbs}% ज़्यादा।`
              : `Today's sales are ${todayFmt} — up ${pctAbs}% compared to last ${weekdayName} (${lastFmt}).`,
      });
    } else if (weekdayComparison.percentChange < 0) {
      lines.push({
        id: 'weekday_sales',
        tone: 'warning',
        hasData: true,
        text:
          language === 'mr'
            ? `आजची विक्री ${todayFmt} आहे — मागील ${weekdayName}पेक्षा (${lastFmt}) ${pctAbs}% कमी.`
            : language === 'hi'
              ? `आज की बिक्री ${todayFmt} है — पिछले ${weekdayName} (${lastFmt}) से ${pctAbs}% कम।`
              : `Today's sales are ${todayFmt} — down ${pctAbs}% compared to last ${weekdayName} (${lastFmt}).`,
      });
    } else {
      lines.push({
        id: 'weekday_sales',
        tone: 'neutral',
        hasData: true,
        text:
          language === 'mr'
            ? `आजची विक्री ${todayFmt} आहे — मागील ${weekdayName}इतकीच (0% बदल).`
            : language === 'hi'
              ? `आज की बिक्री ${todayFmt} है — पिछले ${weekdayName} के बराबर (0% बदलाव)।`
              : `Today's sales are ${todayFmt} — matching last ${weekdayName} (0% change).`,
      });
    }
  } else {
    const todayFmt = formatCurrencyText(weekdayComparison.todaySales, currency);
    lines.push({
      id: 'weekday_sales',
      tone: 'neutral',
      hasData: false,
      text:
        language === 'mr'
          ? `मागील ${weekdayName}ची विक्री नोंद नसल्याने तुलना करता येत नाही. आजची विक्री: ${todayFmt}.`
          : language === 'hi'
            ? `पिछले ${weekdayName} की बिक्री का डेटा नहीं है, इसलिए तुलना अभी उपलब्ध नहीं है। आज की बिक्री: ${todayFmt}।`
            : `Not enough data from last ${weekdayName} to compare yet. Today's sales so far: ${todayFmt}.`,
    });
  }

  // 2. Restock now
  if (params.totalProductsCount === 0) {
    lines.push({
      id: 'restock',
      tone: 'neutral',
      hasData: false,
      text:
        language === 'mr'
          ? 'स्टॉक अंदाज देण्यासाठी पुरेसा डेटा नाही. आधी इन्व्हेंटरीमध्ये माल जोडा.'
          : language === 'hi'
            ? 'स्टॉक का अनुमान लगाने के लिए पर्याप्त डेटा नहीं है। पहले इन्वेंटरी में सामान जोड़ें।'
            : 'Not enough inventory data yet. Add products to see restock alerts and stock runway.',
    });
  } else if (restockNow.length > 0) {
    const topNames = restockNow
      .slice(0, 3)
      .map((p) =>
        p.estimatedDaysLeft !== null
          ? `${p.name} (${p.estimatedDaysLeft <= 0 ? '0' : formatIndianNumber(p.estimatedDaysLeft)}d)`
          : `${p.name} (${p.availableStock} ${p.unit})`
      )
      .join(', ');
    lines.push({
      id: 'restock',
      tone: 'warning',
      hasData: true,
      text:
        language === 'mr'
          ? `${restockNow.length} वस्तू लगेच भरून ठेवण्याची गरज आहे: ${topNames}.`
          : language === 'hi'
            ? `${restockNow.length} सामान तुरंत मंगाने की ज़रूरत है: ${topNames}।`
            : `${restockNow.length} item${restockNow.length === 1 ? '' : 's'} need restocking now: ${topNames}.`,
    });
  } else {
    const withRunway = stockRunway.filter((p) => p.estimatedDaysLeft !== null);
    lines.push({
      id: 'restock',
      tone: 'positive',
      hasData: withRunway.length > 0,
      text:
        withRunway.length > 0
          ? language === 'mr'
            ? `सध्या सर्व वस्तूंचा स्टॉक सुरक्षित आहे. सर्वात कमी दिवसांचा स्टॉक: ${withRunway[0].name} (अंदाजे ${formatIndianNumber(withRunway[0].estimatedDaysLeft!)} दिवस).`
            : language === 'hi'
              ? `अभी सभी सामान का स्टॉक सुरक्षित है। सबसे कम दिनों का स्टॉक: ${withRunway[0].name} (लगभग ${formatIndianNumber(withRunway[0].estimatedDaysLeft!)} दिन)।`
              : `All tracked stock looks healthy. Shortest runway: ${withRunway[0].name} (~${formatIndianNumber(withRunway[0].estimatedDaysLeft!)} days left).`
          : language === 'mr'
            ? 'सध्या कोणतीही वस्तू कमी स्टॉकमध्ये नाही. दिवसांचा अंदाज देण्यासाठी आणखी विक्री नोंदी लागतील.'
            : language === 'hi'
              ? 'अभी कोई सामान कम स्टॉक में नहीं है। दिनों का अनुमान लगाने के लिए और बिक्री डेटा चाहिए।'
              : 'No items are below threshold right now. Record more product sales to estimate days of stock left.',
    });
  }

  // 3. Best-selling products this week
  if (bestSellersWeek.length > 0) {
    const leader = bestSellersWeek[0];
    const revFmt = formatCurrencyText(leader.revenue, currency);
    lines.push({
      id: 'best_sellers',
      tone: 'positive',
      hasData: true,
      text:
        language === 'mr'
          ? `या आठवड्यात सर्वाधिक विक्री: ${leader.name} (${leader.quantitySold} ${leader.unit}, ${revFmt}).`
          : language === 'hi'
            ? `इस हफ्ते सबसे ज़्यादा बिकने वाला सामान: ${leader.name} (${leader.quantitySold} ${leader.unit}, ${revFmt})।`
            : `Best seller this week: ${leader.name} (${leader.quantitySold} ${leader.unit}, ${revFmt}).`,
    });
  } else {
    lines.push({
      id: 'best_sellers',
      tone: 'neutral',
      hasData: false,
      text:
        language === 'mr'
          ? 'या आठवड्यात अद्याप विक्री नोंद नाही — पहिली विक्री नोंदवल्यावर सर्वाधिक विकल्या जाणाऱ्या वस्तू दिसतील.'
          : language === 'hi'
            ? 'इस हफ्ते अभी तक कोई बिक्री दर्ज नहीं है — बिक्री जोड़ने पर सबसे ज़्यादा बिकने वाले सामान दिखेंगे।'
            : 'Not enough sales this week yet to rank your best-selling products.',
    });
  }

  // 4. Khata to collect & oldest dues
  if (khata.totalToCollect > 0) {
    const totalFmt = formatCurrencyText(khata.totalToCollect, currency);
    const oldest = khata.oldestDues[0];
    const oldestAmt = oldest ? formatCurrencyText(oldest.balance, currency) : '';
    lines.push({
      id: 'khata',
      tone: 'warning',
      hasData: true,
      text:
        oldest
          ? language === 'mr'
            ? `एकूण उधारी ${totalFmt} येणे बाकी आहे (${khata.customersWithDueCount} ग्राहक). सर्वात जुनी बाकी: ${oldest.name} (${oldestAmt}, ${oldest.daysPending} दिवस).`
            : language === 'hi'
              ? `कुल उधार ${totalFmt} वसूलना बाकी है (${khata.customersWithDueCount} ग्राहक)। सबसे पुराना बाकी: ${oldest.name} (${oldestAmt}, ${oldest.daysPending} दिन)।`
              : `Total khata to collect: ${totalFmt} across ${khata.customersWithDueCount} customer${khata.customersWithDueCount === 1 ? '' : 's'}. Oldest due: ${oldest.name} (${oldestAmt}, ${oldest.daysPending} days).`
          : language === 'mr'
            ? `एकूण उधारी ${totalFmt} येणे बाकी आहे.`
            : language === 'hi'
              ? `कुल उधार ${totalFmt} वसूलना बाकी है।`
              : `Total khata to collect: ${totalFmt}.`,
    });
  } else {
    lines.push({
      id: 'khata',
      tone: 'positive',
      hasData: false,
      text:
        language === 'mr'
          ? 'सध्या कोणाचीही उधारी बाकी नाही.'
          : language === 'hi'
            ? 'अभी किसी ग्राहक का उधार बाकी नहीं है।'
            : 'No pending khata dues to collect right now.',
    });
  }

  return lines;
}

/**
 * Extracts all numeric tokens from text so we can verify an optional AI rephrase
 * never altered or invented a single number.
 */
function extractNumericTokens(text: string): string[] {
  const matches = text.match(/\d[\d,]*(?:\.\d+)?/g) ?? [];
  return matches.map((m) => m.replace(/,/g, '')).sort();
}

async function tryRephraseInsightsWithSarvam(
  lines: PlainInsightLine[],
  language: SupportedShopLanguage
): Promise<{ lines: PlainInsightLine[]; rephrased: boolean }> {
  const status = getPublicConfigStatus();
  const cfg = getServerConfig();
  if (!status.sarvamConfigured || !cfg.sarvamApiKey) {
    return { lines, rephrased: false };
  }

  const targetLangName =
    language === 'mr' ? 'Marathi (Devanagari)' : language === 'hi' ? 'Hindi (Devanagari)' : 'English';

  const systemPrompt = [
    `You rewrite short kirana shop insights into warm, clear, natural ${targetLangName}.`,
    'STRICT RULES:',
    '1. Keep EVERY number, rupee amount, percentage, quantity, and day count 100% IDENTICAL to the input.',
    '2. Do NOT calculate, round, add, or invent any new figures.',
    '3. Keep each statement to 1 short friendly sentence.',
    '4. Return ONLY valid JSON: { "items": [{ "id": "...", "text": "..." }] }',
  ].join('\n');

  try {
    const response = await fetch(SARVAM_CHAT_ENDPOINT, {
      method: 'POST',
      headers: {
        'api-subscription-key': cfg.sarvamApiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: cfg.sarvamLlmModel,
        temperature: 0.2,
        max_tokens: 450,
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: JSON.stringify({
              items: lines.map((l) => ({ id: l.id, text: l.text })),
            }),
          },
        ],
      }),
      signal: AbortSignal.timeout(12_000),
    });

    if (!response.ok) return { lines, rephrased: false };
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content?.trim() ?? '';
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return { lines, rephrased: false };

    const parsed = JSON.parse(jsonMatch[0]) as {
      items?: Array<{ id?: string; text?: string }>;
    };
    if (!Array.isArray(parsed.items)) return { lines, rephrased: false };

    const byId = new Map<string, string>();
    for (const item of parsed.items) {
      if (typeof item.id === 'string' && typeof item.text === 'string' && item.text.trim()) {
        byId.set(item.id, item.text.trim());
      }
    }

    let anyUpdated = false;
    const verifiedLines = lines.map((line) => {
      const candidate = byId.get(line.id);
      if (!candidate) return line;
      // Strict numeric integrity check: reject if AI changed or invented any number
      const origNums = extractNumericTokens(line.text);
      const newNums = extractNumericTokens(candidate);
      if (
        origNums.length !== newNums.length ||
        origNums.some((val, idx) => val !== newNums[idx])
      ) {
        return line;
      }
      anyUpdated = true;
      return { ...line, text: candidate };
    });

    return { lines: verifiedLines, rephrased: anyUpdated };
  } catch {
    return { lines, rephrased: false };
  }
}

export async function getShopProactiveInsights(
  supabase: SupabaseClient,
  shop: ShopRecord,
  options?: { language?: SupportedShopLanguage; aiRephrase?: boolean }
): Promise<ShopProactiveInsights> {
  const language: SupportedShopLanguage =
    options?.language ??
    (shop.preferred_language === 'mr' || shop.preferred_language === 'hi'
      ? shop.preferred_language
      : 'en');

  const now = new Date();
  const startOf14Days = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 13, 0, 0, 0, 0);

  const [productsRes, sales14dRes, customersRes, creditSalesRes] = await Promise.all([
    supabase
      .from('products')
      .select('id, name, unit, purchase_price, selling_price, available_stock, low_stock_threshold')
      .eq('shop_id', shop.id)
      .eq('is_active', true)
      .limit(500),
    supabase
      .from('sales')
      .select('id, customer_id, customer_name, total_amount, payment_method, items, sale_date')
      .eq('shop_id', shop.id)
      .gte('sale_date', startOf14Days.toISOString())
      .order('sale_date', { ascending: false })
      .limit(1000),
    supabase
      .from('customers')
      .select('id, name, phone, credit_balance, created_at')
      .eq('shop_id', shop.id)
      .gt('credit_balance', 0)
      .limit(200),
    supabase
      .from('sales')
      .select('customer_id, customer_name, sale_date')
      .eq('shop_id', shop.id)
      .eq('payment_method', 'credit')
      .order('sale_date', { ascending: true })
      .limit(1000),
  ]);

  if (productsRes.error || sales14dRes.error) {
    throw new AppError(500, 'Could not compute shop insights right now.', 'INSIGHTS_QUERY_ERROR');
  }

  const computed = computeProactiveInsightsFromRecords({
    now,
    currency: shop.currency || 'INR',
    language,
    products: (productsRes.data ?? []) as RawProductRow[],
    sales14d: (sales14dRes.data ?? []) as RawSaleRow[],
    customers: (customersRes.data ?? []) as RawCustomerRow[],
    creditSalesForDues: (creditSalesRes.data ?? []) as Array<{
      customer_id: string | null;
      customer_name: string | null;
      sale_date: string;
    }>,
  });

  if (options?.aiRephrase) {
    const rephrased = await tryRephraseInsightsWithSarvam(computed.insights, language);
    computed.insights = rephrased.lines;
    computed.aiRephrased = rephrased.rephrased;
  }

  return computed;
}

/**
 * Pure builder for the spoken End-of-Day summary script using strictly backend-computed figures.
 */
export function buildEndOfDaySummaryScript(params: {
  ownerName: string;
  shopName: string;
  currency: string;
  language: SupportedShopLanguage;
  todaySales: number;
  todaySalesCount: number;
  estimatedGrossProfit: number;
  todayPurchases: number;
  todayExpenses: number;
  pendingKhataTotal: number;
  customersWithDueCount: number;
  restockNowCount: number;
  restockItemNames: string[];
}): string {
  const { language, currency } = params;
  const firstName = params.ownerName.trim().split(/\s+/)[0] || params.shopName;
  const salesSpoken = formatSpokenAmount(params.todaySales, currency, language);
  const profitSpoken = formatSpokenAmount(params.estimatedGrossProfit, currency, language);
  const purchasesSpoken = formatSpokenAmount(params.todayPurchases, currency, language);
  const expensesSpoken = formatSpokenAmount(params.todayExpenses, currency, language);
  const khataSpoken = formatSpokenAmount(params.pendingKhataTotal, currency, language);
  const topRestock = params.restockItemNames.slice(0, 3).join(', ');

  if (language === 'mr') {
    const parts: string[] = [];
    parts.push(`नमस्कार ${firstName}, आजचा दिवसभराचा हिशोब तयार आहे.`);
    if (params.todaySalesCount > 0) {
      parts.push(
        `आज एकूण विक्री ${salesSpoken} झाली आणि अंदाजे नफा ${profitSpoken} आहे.`
      );
    } else {
      parts.push('आज अद्याप कोणतीही विक्री नोंदवली गेलेली नाही.');
    }
    parts.push(`आजची खरेदी ${purchasesSpoken} आणि खर्च ${expensesSpoken} आहे.`);
    if (params.pendingKhataTotal > 0) {
      parts.push(
        `एकूण उधारी ${khataSpoken} (${params.customersWithDueCount} ग्राहकांकडून) येणे बाकी आहे.`
      );
    } else {
      parts.push('सध्या कोणाचीही उधारी बाकी नाही.');
    }
    if (params.restockNowCount > 0) {
      parts.push(
        `${params.restockNowCount} वस्तू स्टॉकमध्ये भराव्या लागतील: ${topRestock}.`
      );
    } else {
      parts.push('सध्या सर्व वस्तूंचा स्टॉक व्यवस्थित आहे.');
    }
    return parts.join(' ');
  }

  if (language === 'hi') {
    const parts: string[] = [];
    parts.push(`नमस्ते ${firstName}, आज का दिनभर का हिसाब तैयार है।`);
    if (params.todaySalesCount > 0) {
      parts.push(
        `आज कुल बिक्री ${salesSpoken} रही और अनुमानित मुनाफा ${profitSpoken} है।`
      );
    } else {
      parts.push('आज अभी तक कोई बिक्री दर्ज नहीं हुई है।');
    }
    parts.push(`आज की खरीदारी ${purchasesSpoken} और खर्च ${expensesSpoken} रहा।`);
    if (params.pendingKhataTotal > 0) {
      parts.push(
        `कुल उधार ${khataSpoken} (${params.customersWithDueCount} ग्राहकों से) वसूलना बाकी है।`
      );
    } else {
      parts.push('अभी किसी ग्राहक का उधार बाकी नहीं है।');
    }
    if (params.restockNowCount > 0) {
      parts.push(
        `${params.restockNowCount} सामान फिर से मंगाने की ज़रूरत है: ${topRestock}।`
      );
    } else {
      parts.push('अभी सभी सामान का स्टॉक ठीक है।');
    }
    return parts.join(' ');
  }

  const parts: string[] = [];
  parts.push(`Namaste ${firstName}, here is your end-of-day summary for ${params.shopName}.`);
  if (params.todaySalesCount > 0) {
    parts.push(
      `Today's sales totaled ${salesSpoken} with an estimated gross profit of ${profitSpoken}.`
    );
  } else {
    parts.push('No sales were recorded today yet.');
  }
  parts.push(`Purchases were ${purchasesSpoken} and expenses were ${expensesSpoken}.`);
  if (params.pendingKhataTotal > 0) {
    parts.push(
      `Pending khata to collect is ${khataSpoken} across ${params.customersWithDueCount} customer${params.customersWithDueCount === 1 ? '' : 's'}.`
    );
  } else {
    parts.push('There is no pending khata balance to collect.');
  }
  if (params.restockNowCount > 0) {
    parts.push(
      `${params.restockNowCount} item${params.restockNowCount === 1 ? '' : 's'} need restocking: ${topRestock}.`
    );
  } else {
    parts.push('All inventory stock levels look healthy.');
  }
  return parts.join(' ');
}

export async function generateEndOfDaySummary(
  supabase: SupabaseClient,
  shop: ShopRecord,
  options?: { language?: SupportedShopLanguage; includeAudio?: boolean }
): Promise<EndOfDaySummaryResponse> {
  const language: SupportedShopLanguage =
    options?.language ??
    (shop.preferred_language === 'mr' || shop.preferred_language === 'hi'
      ? shop.preferred_language
      : 'en');

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const startOfTodayIso = startOfToday.toISOString();

  const [insights, todaySalesRes, todayPurchasesRes, todayExpensesRes, productsRes] =
    await Promise.all([
      getShopProactiveInsights(supabase, shop, { language, aiRephrase: false }),
      supabase
        .from('sales')
        .select('total_amount, items')
        .eq('shop_id', shop.id)
        .gte('sale_date', startOfTodayIso),
      supabase
        .from('purchases')
        .select('total_amount')
        .eq('shop_id', shop.id)
        .gte('purchase_date', startOfTodayIso),
      supabase
        .from('expenses')
        .select('amount')
        .eq('shop_id', shop.id)
        .gte('expense_date', startOfTodayIso),
      supabase
        .from('products')
        .select('id, purchase_price')
        .eq('shop_id', shop.id),
    ]);

  const costByProductId = new Map<string, number>();
  for (const p of (productsRes.data ?? []) as Array<{ id: string; purchase_price: number }>) {
    costByProductId.set(p.id, Number(p.purchase_price ?? 0));
  }

  let todaySales = 0;
  let todayCogs = 0;
  const salesRows = (todaySalesRes.data ?? []) as Array<{ total_amount: number; items: unknown }>;
  for (const s of salesRows) {
    todaySales = roundMoney(todaySales + Number(s.total_amount ?? 0));
    if (Array.isArray(s.items)) {
      for (const rawItem of s.items) {
        const item = (rawItem ?? {}) as Record<string, unknown>;
        const qty = Number(item.quantity ?? 0);
        const unitCost =
          item.unit_cost !== undefined && item.unit_cost !== null
            ? Number(item.unit_cost)
            : item.product_id
              ? (costByProductId.get(String(item.product_id)) ?? 0)
              : 0;
        if (Number.isFinite(qty) && qty > 0 && Number.isFinite(unitCost) && unitCost >= 0) {
          todayCogs = roundMoney(todayCogs + qty * unitCost);
        }
      }
    }
  }

  const estimatedGrossProfit = roundMoney(todaySales - todayCogs);
  const todayPurchases = roundMoney(
    ((todayPurchasesRes.data ?? []) as Array<{ total_amount: number }>).reduce(
      (sum, row) => sum + Number(row.total_amount ?? 0),
      0
    )
  );
  const todayExpenses = roundMoney(
    ((todayExpensesRes.data ?? []) as Array<{ amount: number }>).reduce(
      (sum, row) => sum + Number(row.amount ?? 0),
      0
    )
  );

  const restockItemNames = insights.restockNow.map((item) => item.name);

  const text = buildEndOfDaySummaryScript({
    ownerName: shop.owner_name || 'Owner',
    shopName: shop.name || 'Dukaan AI',
    currency: shop.currency || 'INR',
    language,
    todaySales,
    todaySalesCount: salesRows.length,
    estimatedGrossProfit,
    todayPurchases,
    todayExpenses,
    pendingKhataTotal: insights.khata.totalToCollect,
    customersWithDueCount: insights.khata.customersWithDueCount,
    restockNowCount: insights.restockNow.length,
    restockItemNames,
  });

  let audioBase64: string | null = null;
  let audioMimeType: string | null = null;
  let audioError: string | null = null;

  if (options?.includeAudio !== false) {
    const status = getPublicConfigStatus();
    if (!status.sarvamConfigured) {
      audioError =
        language === 'mr'
          ? 'आवाज ऐकण्यासाठी Sarvam API की सेट नाही — खालील मजकूर वाचा.'
          : language === 'hi'
            ? 'आवाज़ सुनने के लिए Sarvam API कुंजी सेट नहीं है — नीचे पूरा सारांश पढ़ें।'
            : 'Sarvam API key is not configured for voice playback — showing text summary below.';
    } else {
      try {
        const tts = await synthesizeSpeechWithBulbul({ text, language });
        audioBase64 = tts.audioBase64;
        audioMimeType = tts.mimeType;
      } catch (err) {
        audioError =
          err instanceof Error
            ? err.message
            : 'Could not generate voice audio right now — showing text summary below.';
      }
    }
  }

  return {
    generatedAt: now.toISOString(),
    language,
    currency: shop.currency || 'INR',
    text,
    metrics: {
      todaySales,
      todaySalesCount: salesRows.length,
      estimatedGrossProfit,
      todayPurchases,
      todayExpenses,
      pendingKhataTotal: insights.khata.totalToCollect,
      customersWithDueCount: insights.khata.customersWithDueCount,
      restockNowCount: insights.restockNow.length,
      restockItemNames,
      weekdayPercentChange: insights.weekdayComparison.percentChange,
    },
    audioBase64,
    audioMimeType,
    audioError,
  };
}
