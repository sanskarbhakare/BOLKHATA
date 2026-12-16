import type { SupabaseClient } from '@supabase/supabase-js';
import type { ShopRecord } from '../routes/auth.ts';
import { getShopFinancialSummary } from './financeService.ts';
import { formatIndianCurrencyServer } from './indianUnits.ts';
import {
  assertSarvamConfigured,
  translateTextWithSarvam,
  type SupportedShopLanguage,
} from './sarvamService.ts';
import { AppError, roundMoney, roundStock } from './shopHelper.ts';

const SARVAM_CHAT_ENDPOINT = 'https://api.sarvam.ai/v2/chat/completions';

export interface AdvisorHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AdvisorTopProduct {
  name: string;
  unitsSold: number;
  unit: string;
  revenue: number;
}

export interface AdvisorExpenseCategory {
  category: string;
  totalAmount: number;
  count: number;
}

export interface AdvisorMarginProduct {
  name: string;
  purchasePrice: number;
  sellingPrice: number;
  marginPercent: number;
  availableStock: number;
  unit: string;
}

export interface ShopAdvisorSnapshot {
  shopName: string;
  ownerName: string;
  currency: string;
  today: {
    salesTotal: number;
    salesCount: number;
    purchasesTotal: number;
    purchasesCount: number;
    expensesTotal: number;
    expensesCount: number;
    cogs: number;
    estimatedGrossProfit: number;
    netCashFlow: number;
  };
  last7Days: {
    salesTotal: number;
    previousWeekSalesTotal: number;
    salesDeltaPercent: number | null;
  };
  last30Days: {
    salesTotal: number;
    salesCount: number;
    purchasesTotal: number;
    expensesTotal: number;
    expensesCount: number;
    topSellingProducts: AdvisorTopProduct[];
    expensesByCategory: AdvisorExpenseCategory[];
  };
  inventory: {
    totalProductsCount: number;
    totalInventoryValue: number;
    lowStockCount: number;
    lowStockProducts: Array<{
      name: string;
      availableStock: number;
      lowStockThreshold: number;
      unit: string;
    }>;
    highestMarginProducts: AdvisorMarginProduct[];
    lowestMarginProducts: AdvisorMarginProduct[];
  };
  dataAvailability: {
    hasTodaySales: boolean;
    hasSales30d: boolean;
    hasExpenses30d: boolean;
    hasInventory: boolean;
    hasPurchaseCosts: boolean;
  };
}

export interface AdvisorChatResponse {
  reply: string;
  language: SupportedShopLanguage;
  translated: boolean;
  fallbackUsed: boolean;
  apiError?: string;
}

function formatMoneySimple(amount: number, currency: string): string {
  return formatIndianCurrencyServer(amount, currency);
}

function hasDevanagariScript(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

function normalizeLanguageCode(raw: unknown): SupportedShopLanguage | null {
  if (typeof raw !== 'string') return null;
  const lower = raw.trim().toLowerCase();
  if (lower === 'mr' || lower === 'mr-in' || lower === 'marathi') return 'mr';
  if (lower === 'hi' || lower === 'hi-in' || lower === 'hindi') return 'hi';
  if (lower === 'en' || lower === 'en-in' || lower === 'english') return 'en';
  return null;
}

function stripFences(text: string): string {
  const trimmed = text.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match && match[1] ? match[1].trim() : trimmed;
}

/**
 * Step 1: Queries ONLY real Supabase rows belonging to the signed-in user's shop
 * before sending any context to Sarvam-105B.
 */
export async function gatherShopBusinessContext(
  supabase: SupabaseClient,
  shop: ShopRecord
): Promise<ShopAdvisorSnapshot> {
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29, 0, 0, 0, 0);
  const thirtyDaysIso = thirtyDaysAgo.toISOString();

  const [summary, sales30Res, purchases30Res, expenses30Res, productsRes] = await Promise.all([
    getShopFinancialSummary(supabase, shop),
    supabase
      .from('sales')
      .select('total_amount, items, sale_date')
      .eq('shop_id', shop.id)
      .gte('sale_date', thirtyDaysIso)
      .limit(1500),
    supabase
      .from('purchases')
      .select('total_amount')
      .eq('shop_id', shop.id)
      .gte('purchase_date', thirtyDaysIso)
      .limit(1000),
    supabase
      .from('expenses')
      .select('category, amount')
      .eq('shop_id', shop.id)
      .gte('expense_date', thirtyDaysIso)
      .limit(1000),
    supabase
      .from('products')
      .select('id, name, purchase_price, selling_price, available_stock, unit')
      .eq('shop_id', shop.id)
      .eq('is_active', true)
      .limit(300),
  ]);

  // Top-selling products over last 30 days
  const productSalesMap = new Map<
    string,
    { name: string; unitsSold: number; unit: string; revenue: number }
  >();
  let sales30Total = 0;
  let sales30Count = 0;

  for (const sale of sales30Res.data ?? []) {
    const amt = roundMoney(Number(sale.total_amount ?? 0));
    if (!Number.isFinite(amt) || amt <= 0) continue;
    sales30Total = roundMoney(sales30Total + amt);
    sales30Count += 1;

    if (Array.isArray(sale.items)) {
      for (const rawItem of sale.items) {
        const item = (rawItem ?? {}) as Record<string, unknown>;
        const name = typeof item.name === 'string' ? item.name.trim() : '';
        if (!name) continue;
        const qty = roundStock(Number(item.quantity ?? 0));
        const lineTotal = roundMoney(Number(item.line_total ?? 0));
        const unit = typeof item.unit === 'string' && item.unit.trim() ? item.unit.trim() : 'pcs';
        const key = name.toLowerCase();

        const prev = productSalesMap.get(key);
        productSalesMap.set(key, {
          name: prev?.name ?? name,
          unitsSold: roundStock((prev?.unitsSold ?? 0) + (Number.isFinite(qty) ? qty : 0)),
          unit: prev?.unit ?? unit,
          revenue: roundMoney((prev?.revenue ?? 0) + (Number.isFinite(lineTotal) ? lineTotal : 0)),
        });
      }
    }
  }

  const topSellingProducts = Array.from(productSalesMap.values())
    .sort((a, b) => b.revenue - a.revenue || b.unitsSold - a.unitsSold)
    .slice(0, 6);

  // Purchases over last 30 days
  let purchases30Total = 0;
  for (const p of purchases30Res.data ?? []) {
    const amt = roundMoney(Number(p.total_amount ?? 0));
    if (Number.isFinite(amt) && amt > 0) {
      purchases30Total = roundMoney(purchases30Total + amt);
    }
  }

  // Expenses by category over last 30 days
  const expenseCatMap = new Map<string, { category: string; totalAmount: number; count: number }>();
  let expenses30Total = 0;
  let expenses30Count = 0;

  for (const e of expenses30Res.data ?? []) {
    const amt = roundMoney(Number(e.amount ?? 0));
    if (!Number.isFinite(amt) || amt <= 0) continue;
    expenses30Total = roundMoney(expenses30Total + amt);
    expenses30Count += 1;
    const cat = typeof e.category === 'string' && e.category.trim() ? e.category.trim() : 'Miscellaneous';
    const key = cat.toLowerCase();
    const prev = expenseCatMap.get(key);
    expenseCatMap.set(key, {
      category: prev?.category ?? cat,
      totalAmount: roundMoney((prev?.totalAmount ?? 0) + amt),
      count: (prev?.count ?? 0) + 1,
    });
  }

  const expensesByCategory = Array.from(expenseCatMap.values())
    .sort((a, b) => b.totalAmount - a.totalAmount)
    .slice(0, 6);

  // Product margin analysis (strictly for products where purchase_price > 0 and selling_price > 0)
  const pricedProducts: AdvisorMarginProduct[] = [];
  for (const prod of productsRes.data ?? []) {
    const purchasePrice = roundMoney(Number(prod.purchase_price ?? 0));
    const sellingPrice = roundMoney(Number(prod.selling_price ?? 0));
    if (purchasePrice > 0 && sellingPrice > 0) {
      const marginPercent = Math.round(((sellingPrice - purchasePrice) / sellingPrice) * 100);
      pricedProducts.push({
        name: String(prod.name ?? ''),
        purchasePrice,
        sellingPrice,
        marginPercent,
        availableStock: roundStock(Number(prod.available_stock ?? 0)),
        unit: String(prod.unit ?? 'pcs'),
      });
    }
  }

  const highestMarginProducts = [...pricedProducts]
    .sort((a, b) => b.marginPercent - a.marginPercent)
    .slice(0, 4);
  const lowestMarginProducts = [...pricedProducts]
    .sort((a, b) => a.marginPercent - b.marginPercent)
    .slice(0, 4);

  return {
    shopName: shop.name,
    ownerName: shop.owner_name,
    currency: shop.currency,
    today: {
      salesTotal: summary.todaySalesTotal,
      salesCount: summary.todaySalesCount,
      purchasesTotal: summary.todayPurchasesTotal,
      purchasesCount: summary.todayPurchasesCount,
      expensesTotal: summary.todayExpensesTotal,
      expensesCount: summary.todayExpensesCount,
      cogs: summary.todayCogs,
      estimatedGrossProfit: summary.estimatedGrossProfit,
      netCashFlow: summary.activitySummary.netCashFlowToday,
    },
    last7Days: {
      salesTotal: summary.activitySummary.weekSalesTotal,
      previousWeekSalesTotal: summary.activitySummary.previousWeekSalesTotal,
      salesDeltaPercent: summary.activitySummary.weekSalesDeltaPercent,
    },
    last30Days: {
      salesTotal: sales30Total,
      salesCount: sales30Count,
      purchasesTotal: purchases30Total,
      expensesTotal: expenses30Total,
      expensesCount: expenses30Count,
      topSellingProducts,
      expensesByCategory,
    },
    inventory: {
      totalProductsCount: summary.totalProductsCount,
      totalInventoryValue: summary.totalInventoryValue,
      lowStockCount: summary.lowStockCount,
      lowStockProducts: summary.lowStockProducts.slice(0, 8).map((p) => ({
        name: p.name,
        availableStock: p.available_stock,
        lowStockThreshold: p.low_stock_threshold,
        unit: p.unit,
      })),
      highestMarginProducts,
      lowestMarginProducts,
    },
    dataAvailability: {
      hasTodaySales: summary.todaySalesCount > 0,
      hasSales30d: sales30Count > 0,
      hasExpenses30d: expenses30Count > 0,
      hasInventory: summary.totalProductsCount > 0,
      hasPurchaseCosts: pricedProducts.length > 0,
    },
  };
}

/**
 * Deterministic text-only fallback generated purely from real database figures
 * when Sarvam-105B is unavailable or unconfigured. Never invents any numbers.
 */
function buildGroundedFallbackReply(
  question: string,
  snapshot: ShopAdvisorSnapshot,
  language: SupportedShopLanguage
): string {
  const q = question.toLowerCase();
  const c = snapshot.currency;
  const f = (n: number) => formatMoneySimple(n, c);

  // Earnings / Today's sales & profit
  if (q.includes('earn') || q.includes('today') || q.includes('आज') || q.includes('कमा') || q.includes('विक्री')) {
    if (!snapshot.dataAvailability.hasTodaySales) {
      if (language === 'mr') {
        return `आज अद्याप कोणतीही विक्री नोंदवलेली नाही (${f(0)}). पहिली विक्री नोंदवल्यावर आजची कमाई आणि अंदाजित नफा येथे दिसेल.`;
      }
      if (language === 'hi') {
        return `आज अभी तक कोई बिक्री दर्ज नहीं हुई है (${f(0)})। पहली बिक्री दर्ज करने के बाद आज की कमाई और अनुमानित मुनाफा यहाँ दिखेगा।`;
      }
      return `No sales have been recorded today yet (${f(0)}). Record your first sale by voice or in Sales to track today's earnings and gross profit.`;
    }

    if (language === 'mr') {
      return `आजची एकूण विक्री ${f(snapshot.today.salesTotal)} (${snapshot.today.salesCount} विक्री) आहे. मालाची किंमत ${f(snapshot.today.cogs)} वजा केल्यावर अंदाजित ढोबळ नफा ${f(snapshot.today.estimatedGrossProfit)} आहे. आजचा खर्च ${f(snapshot.today.expensesTotal)} आहे.`;
    }
    if (language === 'hi') {
      return `आज की कुल बिक्री ${f(snapshot.today.salesTotal)} (${snapshot.today.salesCount} बिक्री) है। लागत ${f(snapshot.today.cogs)} घटाने के बाद अनुमानित सकल मुनाफा ${f(snapshot.today.estimatedGrossProfit)} है। आज का खर्च ${f(snapshot.today.expensesTotal)} है।`;
    }
    return `Today's sales total ${f(snapshot.today.salesTotal)} across ${snapshot.today.salesCount} ${snapshot.today.salesCount === 1 ? 'sale' : 'sales'}. After cost of goods (${f(snapshot.today.cogs)}), your estimated gross profit is ${f(snapshot.today.estimatedGrossProfit)}, with ${f(snapshot.today.expensesTotal)} in expenses today.`;
  }

  // Top-selling product
  if (q.includes('most') || q.includes('top') || q.includes('best') || q.includes('सगळ्यात') || q.includes('ज्यादा')) {
    const top = snapshot.last30Days.topSellingProducts;
    if (top.length === 0) {
      if (language === 'mr') {
        return 'गेल्या ३० दिवसांत उत्पादनानुसार विक्रीची नोंद उपलब्ध नाही. आयटमसह विक्री नोंदवा म्हणजे सर्वाधिक विकले जाणारे उत्पादन दिसेल.';
      }
      if (language === 'hi') {
        return 'पिछले 30 दिनों में उत्पाद के अनुसार बिक्री का डेटा उपलब्ध नहीं है। आइटम के साथ बिक्री दर्ज करें ताकि सबसे ज्यादा बिकने वाला उत्पाद दिख सके।';
      }
      return 'There is not enough item-level sales data from the last 30 days yet. Record sales linked to your inventory items to see your top sellers.';
    }
    const list = top
      .slice(0, 3)
      .map((p, idx) => `${idx + 1}. ${p.name} — ${p.unitsSold} ${p.unit} (${f(p.revenue)})`)
      .join('\n');
    if (language === 'mr') {
      return `गेल्या ३० दिवसांत सर्वाधिक विकली गेलेली उत्पादने:\n${list}`;
    }
    if (language === 'hi') {
      return `पिछले 30 दिनों में सबसे ज्यादा बिकने वाले उत्पाद:\n${list}`;
    }
    return `Top-selling products over the last 30 days:\n${list}`;
  }

  // Expenses
  if (q.includes('expense') || q.includes('खर्च') || q.includes('spend')) {
    if (!snapshot.dataAvailability.hasExpenses30d) {
      if (language === 'mr') {
        return `गेल्या ३० दिवसांत कोणताही खर्च नोंदवलेला नाही (${f(0)}). तुमचे वीज बिल, भाडे किंवा इतर खर्च Expenses मध्ये नोंदवा.`;
      }
      if (language === 'hi') {
        return `पिछले 30 दिनों में कोई खर्च दर्ज नहीं हुआ है (${f(0)})। बिजली बिल, किराया या अन्य खर्च Expenses में जोड़ें।`;
      }
      return `No expenses have been recorded in the last 30 days (${f(0)}). Log shop bills like electricity, rent, or transport in Expenses to track spending.`;
    }
    const topCat = snapshot.last30Days.expensesByCategory[0];
    if (language === 'mr') {
      return `आजचा खर्च ${f(snapshot.today.expensesTotal)} आणि गेल्या ३० दिवसांचा एकूण खर्च ${f(snapshot.last30Days.expensesTotal)} (${snapshot.last30Days.expensesCount} नोंदी) आहे.${topCat ? ` सर्वाधिक खर्च "${topCat.category}" वर (${f(topCat.totalAmount)}) झाला आहे.` : ''}`;
    }
    if (language === 'hi') {
      return `आज का खर्च ${f(snapshot.today.expensesTotal)} और पिछले 30 दिनों का कुल खर्च ${f(snapshot.last30Days.expensesTotal)} (${snapshot.last30Days.expensesCount} एंट्री) है।${topCat ? ` सबसे ज्यादा खर्च "${topCat.category}" पर (${f(topCat.totalAmount)}) हुआ है।` : ''}`;
    }
    return `Today's expenses are ${f(snapshot.today.expensesTotal)}, and your 30-day total is ${f(snapshot.last30Days.expensesTotal)} across ${snapshot.last30Days.expensesCount} entries.${topCat ? ` Your largest category is ${topCat.category} at ${f(topCat.totalAmount)}.` : ''}`;
  }

  // Restock / low stock
  if (q.includes('restock') || q.includes('stock') || q.includes('स्टॉक') || q.includes('माल')) {
    if (!snapshot.dataAvailability.hasInventory) {
      if (language === 'mr') {
        return 'तुमच्या इन्व्हेंटरीमध्ये अद्याप उत्पादने जोडलेली नाहीत. स्टॉक ट्रॅक करण्यासाठी Inventory मध्ये उत्पादने जोडा.';
      }
      if (language === 'hi') {
        return 'आपकी इन्वेंटरी में अभी कोई उत्पाद नहीं जोड़ा गया है। स्टॉक ट्रैक करने के लिए Inventory में उत्पाद जोड़ें।';
      }
      return 'Your inventory is empty right now. Add products in Inventory with low-stock thresholds so I can flag items to restock.';
    }
    if (snapshot.inventory.lowStockProducts.length === 0) {
      if (language === 'mr') {
        return `सध्या सर्व ${snapshot.inventory.totalProductsCount} उत्पादनांचा स्टॉक सुरक्षित पातळीवर आहे. कोणतेही उत्पादन कमी स्टॉकमध्ये नाही.`;
      }
      if (language === 'hi') {
        return `अभी आपके सभी ${snapshot.inventory.totalProductsCount} उत्पादों का स्टॉक सुरक्षित स्तर पर है। कोई भी आइटम लो-स्टॉक में नहीं है।`;
      }
      return `All ${snapshot.inventory.totalProductsCount} active products are currently above their low-stock thresholds. Nothing urgently needs restocking.`;
    }
    const items = snapshot.inventory.lowStockProducts
      .slice(0, 5)
      .map((p) => `• ${p.name}: ${p.availableStock} ${p.unit} left (alert at ${p.lowStockThreshold} ${p.unit})`)
      .join('\n');
    if (language === 'mr') {
      return `${snapshot.inventory.lowStockCount} उत्पादने लवकर मागवण्याची गरज आहे:\n${items}`;
    }
    if (language === 'hi') {
      return `${snapshot.inventory.lowStockCount} उत्पाद जल्द रीस्टॉक करने की जरूरत है:\n${items}`;
    }
    return `${snapshot.inventory.lowStockCount} ${snapshot.inventory.lowStockCount === 1 ? 'product needs' : 'products need'} restocking:\n${items}`;
  }

  // Default / Performance / Profitability summary from real DB figures
  if (language === 'mr') {
    return `${snapshot.shopName} चा सद्य डेटा: आजची विक्री ${f(snapshot.today.salesTotal)}, अंदाजित ढोबळ नफा ${f(snapshot.today.estimatedGrossProfit)}, ७ दिवसांची विक्री ${f(snapshot.last7Days.salesTotal)}, ३० दिवसांचा खर्च ${f(snapshot.last30Days.expensesTotal)}, आणि इन्व्हेंटरी मूल्य ${f(snapshot.inventory.totalInventoryValue)} (${snapshot.inventory.lowStockCount} कमी स्टॉक).`;
  }
  if (language === 'hi') {
    return `${snapshot.shopName} का वास्तविक डेटा: आज की बिक्री ${f(snapshot.today.salesTotal)}, अनुमानित सकल मुनाफा ${f(snapshot.today.estimatedGrossProfit)}, 7 दिनों की बिक्री ${f(snapshot.last7Days.salesTotal)}, 30 दिनों का खर्च ${f(snapshot.last30Days.expensesTotal)}, और इन्वेंटरी वैल्यू ${f(snapshot.inventory.totalInventoryValue)} (${snapshot.inventory.lowStockCount} लो-स्टॉक)।`;
  }
  return `Here is the real snapshot for ${snapshot.shopName}: Today's sales are ${f(snapshot.today.salesTotal)} (est. gross profit ${f(snapshot.today.estimatedGrossProfit)}), 7-day sales are ${f(snapshot.last7Days.salesTotal)}, 30-day expenses are ${f(snapshot.last30Days.expensesTotal)}, and inventory value is ${f(snapshot.inventory.totalInventoryValue)} with ${snapshot.inventory.lowStockCount} low-stock ${snapshot.inventory.lowStockCount === 1 ? 'item' : 'items'}.`;
}

/**
 * Step 2: Queries real DB metrics first, calls Sarvam-105B with ONLY real data,
 * translates with Sarvam Translation API if the reply language differs from preferredLanguage,
 * and falls back cleanly to a text-only real-database answer if Sarvam API fails.
 */
export async function askBusinessAdvisor(params: {
  supabase: SupabaseClient;
  shop: ShopRecord;
  question: string;
  preferredLanguage: SupportedShopLanguage;
  history?: AdvisorHistoryTurn[];
}): Promise<AdvisorChatResponse> {
  const cleanQuestion = params.question.trim().slice(0, 600);
  if (cleanQuestion.length < 2) {
    throw new AppError(400, 'Please type or pick a question for your AI Business Advisor.');
  }

  // Always query the real database FIRST before touching the AI model
  const snapshot = await gatherShopBusinessContext(params.supabase, params.shop);

  let sarvamCfg: ReturnType<typeof assertSarvamConfigured>;
  try {
    sarvamCfg = assertSarvamConfigured();
  } catch (err) {
    const apiError =
      err instanceof Error
        ? err.message
        : 'Sarvam API key is missing on the server.';
    return {
      reply: buildGroundedFallbackReply(cleanQuestion, snapshot, params.preferredLanguage),
      language: params.preferredLanguage,
      translated: false,
      fallbackUsed: true,
      apiError,
    };
  }

  const targetLanguageName =
    params.preferredLanguage === 'mr'
      ? 'Marathi (मराठी, Devanagari script)'
      : params.preferredLanguage === 'hi'
        ? 'Hindi (हिन्दी, Devanagari script)'
        : 'English';

  const systemPrompt = `You are Dukaan AI's Business Advisor for an Indian kirana / retail shopkeeper.
You MUST reply in ${targetLanguageName}.

STRICT FACTUALITY RULES:
1. Use ONLY the real numbers, products, and categories provided in "shop_data".
2. NEVER invent, guess, extrapolate, or hallucinate any rupee amount, percentage, product name, customer name, or count not explicitly in "shop_data".
3. If the data needed to answer is missing or zero (for example: no sales today, no 30-day sales, no expenses logged, no inventory products, or purchase prices not entered), state clearly that this data is missing and suggest the single next step the shopkeeper can take.
4. Keep your response friendly, practical, concise (3-6 sentences or short readable lines), warm, and easy to understand for a busy shopkeeper. Do not use markdown code blocks or raw JSON keys.
5. Format all money amounts in Indian style (e.g., ₹1,25,000, ₹500, 12%) using international digits. NEVER translate, round wildly, or modify any database number or amount from "shop_data".
6. Return STRICT JSON with this exact shape:
{
  "reply": "Your helpful advisor answer in ${targetLanguageName}",
  "reply_language": "mr" | "hi" | "en"
}`;

  const sanitizedHistory = (params.history ?? [])
    .slice(-6)
    .filter(
      (turn): turn is AdvisorHistoryTurn =>
        (turn.role === 'user' || turn.role === 'assistant') &&
        typeof turn.content === 'string' &&
        turn.content.trim().length > 0
    )
    .map((turn) => ({
      role: turn.role,
      content: turn.content.trim().slice(0, 500),
    }));

  const messages = [
    { role: 'system', content: systemPrompt },
    ...sanitizedHistory,
    {
      role: 'user',
      content: JSON.stringify({
        question: cleanQuestion,
        preferred_language: params.preferredLanguage,
        shop_data: snapshot,
      }),
    },
  ];

  let response: Response;
  try {
    response = await fetch(SARVAM_CHAT_ENDPOINT, {
      method: 'POST',
      headers: {
        'api-subscription-key': sarvamCfg.apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: sarvamCfg.llmModel,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages,
      }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'TimeoutError';
    return {
      reply: buildGroundedFallbackReply(cleanQuestion, snapshot, params.preferredLanguage),
      language: params.preferredLanguage,
      translated: false,
      fallbackUsed: true,
      apiError: isTimeout
        ? 'Sarvam-105B timed out. Showing a text-only summary directly from your shop database.'
        : 'Could not reach Sarvam-105B right now. Showing a text-only summary directly from your shop database.',
    };
  }

  const rawBody = await response.text();
  if (!response.ok) {
    return {
      reply: buildGroundedFallbackReply(cleanQuestion, snapshot, params.preferredLanguage),
      language: params.preferredLanguage,
      translated: false,
      fallbackUsed: true,
      apiError:
        response.status === 401 || response.status === 403
          ? 'Sarvam API key was rejected (check SARVAM_API_KEY). Showing a text-only summary from your shop database.'
          : `Sarvam-105B returned HTTP ${response.status}. Showing a text-only summary directly from your shop database.`,
    };
  }

  let rawContent = '';
  try {
    const completion = JSON.parse(rawBody) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const content = completion.choices?.[0]?.message?.content;
    rawContent = typeof content === 'string' ? content.trim() : '';
  } catch {
    rawContent = '';
  }

  if (!rawContent) {
    return {
      reply: buildGroundedFallbackReply(cleanQuestion, snapshot, params.preferredLanguage),
      language: params.preferredLanguage,
      translated: false,
      fallbackUsed: true,
      apiError: 'Sarvam-105B returned an empty reply. Showing a text-only summary from your shop database.',
    };
  }

  // Parse structured JSON reply (gracefully tolerate plain text if model didn't wrap JSON)
  let replyText = rawContent;
  let detectedReplyLang: SupportedShopLanguage | null = null;

  try {
    const parsed = JSON.parse(stripFences(rawContent)) as {
      reply?: unknown;
      reply_language?: unknown;
    };
    if (typeof parsed.reply === 'string' && parsed.reply.trim()) {
      replyText = parsed.reply.trim();
    }
    detectedReplyLang = normalizeLanguageCode(parsed.reply_language);
  } catch {
    replyText = rawContent;
  }

  // Detect script mismatch as well (e.g., user wants Marathi/Hindi but reply came back purely Latin English)
  if (!detectedReplyLang) {
    detectedReplyLang = hasDevanagariScript(replyText)
      ? params.preferredLanguage === 'mr'
        ? 'mr'
        : 'hi'
      : 'en';
  } else if (
    (params.preferredLanguage === 'mr' || params.preferredLanguage === 'hi') &&
    !hasDevanagariScript(replyText)
  ) {
    detectedReplyLang = 'en';
  }

  // Step 3: Automatically use Sarvam Translation API if preferredLanguage differs from reply language
  let translated = false;
  let finalLanguage: SupportedShopLanguage = detectedReplyLang;

  if (detectedReplyLang !== params.preferredLanguage) {
    try {
      const translation = await translateTextWithSarvam({
        text: replyText,
        sourceLanguage: detectedReplyLang,
        targetLanguage: params.preferredLanguage,
      });
      replyText = translation.translatedText;
      finalLanguage = params.preferredLanguage;
      translated = true;
    } catch {
      // Text-only fallback: keep original grounded reply cleanly if translation fails
      finalLanguage = detectedReplyLang;
      translated = false;
    }
  }

  return {
    reply: replyText,
    language: finalLanguage,
    translated,
    fallbackUsed: false,
  };
}
