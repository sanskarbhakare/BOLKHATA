import type { ShopLanguage } from '../design-system';

export interface ConfigStatusResponse {
  sarvamConfigured: boolean;
  supabaseUrlConfigured: boolean;
  supabaseAnonKeyConfigured: boolean;
  supabaseServiceRoleConfigured: boolean;
  supabaseReady: boolean;
  environment: string;
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
}

export interface UserProfile {
  id: string;
  email: string | null;
  full_name: string;
  phone: string | null;
  preferred_language: ShopLanguage;
  onboarding_completed: boolean;
}

export interface ShopProfile {
  id: string;
  owner_id: string;
  name: string;
  owner_name: string;
  business_category: string;
  preferred_language: ShopLanguage;
  currency: 'INR' | 'USD' | 'AED' | 'GBP';
  address?: string | null;
  gstin?: string | null;
}

export interface UpdateShopPayload {
  shopName: string;
  ownerName: string;
  businessCategory: string;
  preferredLanguage: ShopLanguage;
  currency: 'INR' | 'USD' | 'AED' | 'GBP';
  address?: string;
  gstin?: string;
}

export interface AuthSessionResponse {
  requiresEmailConfirmation?: boolean;
  message?: string;
  accessToken?: string;
  user?: AuthUser;
  profile?: UserProfile | null;
  shop?: ShopProfile | null;
  schemaMissing?: boolean;
}

export interface RefreshResponse {
  authenticated: boolean;
  supabaseConfigured?: boolean;
  accessToken?: string;
  user?: AuthUser;
  profile?: UserProfile | null;
  shop?: ShopProfile | null;
  schemaMissing?: boolean;
}

export interface OnboardingPayload {
  shopName: string;
  ownerName: string;
  businessCategory: string;
  preferredLanguage: ShopLanguage;
  currency: 'INR' | 'USD' | 'AED' | 'GBP';
}

export interface OnboardingResponse {
  profile: UserProfile;
  shop: ShopProfile;
  message: string;
}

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
  date: string;
  label: string;
  shortDay: string;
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
  reference_id?: string | null;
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

export interface ShopSummaryResponse {
  shop: ShopProfile | null;
  todaySalesTotal: number;
  todayCashReceived?: number;
  todayCreditSalesTotal?: number;
  todaySalesCount: number;
  todayPurchasesTotal: number;
  todayPurchasesCount: number;
  todayExpensesTotal: number;
  todayExpensesCount: number;
  totalExpenses14d: number;
  todayCogs: number;
  estimatedGrossProfit: number;
  totalInventoryValue: number;
  totalUdhaarToCollect?: number;
  totalProductsCount: number;
  lowStockCount: number;
  lowStockProducts: LowStockProductSummary[];
  salesPerformance: DailySalesPoint[];
  weeklyRevenue: DailySalesPoint[];
  recentTransactions: RecentTransactionItem[];
  activitySummary: BusinessActivitySummary;
  voiceSpeedStats?: VoiceSpeedStats;
}

export interface ProductItem {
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
  is_low_stock: boolean;
  stock_value: number;
  created_at: string;
  updated_at: string;
}

export interface ProductListResponse {
  products: ProductItem[];
  categories: string[];
  totalCount: number;
  lowStockCount: number;
  totalInventoryValue: number;
}

export interface ProductPayload {
  name: string;
  category: string;
  aliases: string[];
  purchasePrice: number;
  sellingPrice: number;
  availableStock: number;
  unit: string;
  lowStockThreshold: number;
}

export interface SaleLineItem {
  product_id: string | null;
  name: string;
  quantity: number;
  unit: string;
  unit_price: number;
  unit_cost: number;
  line_total: number;
}

export interface SaleRecord {
  id: string;
  shop_id: string;
  customer_id?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  invoice_number?: string | null;
  items: SaleLineItem[];
  subtotal: number;
  discount: number;
  tax_amount: number;
  total_amount: number;
  payment_method: string;
  payment_status: string;
  notes: string | null;
  source: string;
  sale_date: string;
}

export interface SalesListResponse {
  sales: SaleRecord[];
  todaySalesTotal: number;
  todayCashReceived?: number;
  todayCreditSalesTotal?: number;
  todaySalesCount: number;
  todayCogs: number;
  estimatedGrossProfit: number;
}

export interface CreateSalePayload {
  items: {
    productId?: string;
    name?: string;
    unit?: string;
    quantity: number;
    unitPrice?: number;
  }[];
  discount?: number;
  discountType?: 'amount' | 'percent';
  discountValue?: number;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  paymentMethod: 'cash' | 'upi' | 'card' | 'credit' | 'mixed';
  paymentStatus?: 'paid' | 'partial' | 'unpaid';
  notes?: string;
  source?: 'manual' | 'voice' | 'billing';
}

export interface PurchaseLineItem {
  product_id: string | null;
  name: string;
  quantity: number;
  unit: string;
  unit_cost: number;
  line_total: number;
}

export interface PurchaseRecord {
  id: string;
  shop_id: string;
  supplier_name: string;
  supplier_phone: string | null;
  invoice_number: string | null;
  items: PurchaseLineItem[];
  total_amount: number;
  payment_method: string;
  payment_status: string;
  notes: string | null;
  purchase_date: string;
}

export interface PurchasesListResponse {
  purchases: PurchaseRecord[];
  todayPurchasesTotal: number;
  todayPurchasesCount: number;
  totalInventoryValue: number;
}

export interface CreatePurchasePayload {
  supplierName: string;
  supplierPhone?: string;
  invoiceNumber?: string;
  items: {
    productId?: string;
    name?: string;
    unit?: string;
    quantity: number;
    unitCost: number;
  }[];
  paymentMethod: 'cash' | 'upi' | 'bank_transfer' | 'credit';
  paymentStatus?: 'paid' | 'partial' | 'unpaid';
  notes?: string;
}

export interface ExpenseRecord {
  id: string;
  shop_id: string;
  category: string;
  description: string;
  amount: number;
  payment_method: string;
  expense_date: string;
}

export interface ExpensesListResponse {
  expenses: ExpenseRecord[];
  todayExpensesTotal: number;
  todayExpensesCount: number;
}

export interface CreateExpensePayload {
  category: string;
  description: string;
  amount: number;
  paymentMethod: 'cash' | 'upi' | 'card' | 'bank_transfer';
}

export interface PreviewTransactionPayload {
  type: 'sale' | 'purchase' | 'expense';
  amount: number;
  description: string;
  language: ShopLanguage;
  paymentMethod?: 'cash' | 'upi' | 'card' | 'bank_transfer' | 'credit';
}

export interface PreviewTransactionResponse {
  id: string;
  type: 'sale' | 'purchase' | 'expense';
  amount: number;
  description: string;
  language: ShopLanguage;
  savedAt: string;
  persisted: boolean;
  message: string;
}

async function parseJson<T>(response: Response): Promise<T & { error?: string }> {
  try {
    return (await response.json()) as T & { error?: string };
  } catch {
    return {} as T & { error?: string };
  }
}

function authHeaders(accessToken: string): Record<string, string> {
  return {
    Authorization: `Bearer ${accessToken}`,
    Accept: 'application/json',
  };
}

/**
 * Frontend API client.
 * Strictly communicates only with our own Express `/api/*` backend routes.
 */
export async function fetchConfigStatus(): Promise<ConfigStatusResponse> {
  const response = await fetch('/api/config/status', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error('Could not check backend configuration status.');
  }

  return (await response.json()) as ConfigStatusResponse;
}

export async function signupWithEmail(payload: {
  email: string;
  password: string;
  fullName: string;
}): Promise<AuthSessionResponse> {
  const response = await fetch('/api/auth/signup', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Requested-With': 'DukaanAI',
    },
    body: JSON.stringify(payload),
  });

  const data = await parseJson<AuthSessionResponse>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not create your account. Please try again.');
  }
  return data;
}

export async function loginWithEmail(payload: {
  email: string;
  password: string;
}): Promise<AuthSessionResponse> {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Requested-With': 'DukaanAI',
    },
    body: JSON.stringify(payload),
  });

  const data = await parseJson<AuthSessionResponse>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Incorrect email or password.');
  }
  return data;
}

export async function refreshAuthSession(): Promise<RefreshResponse> {
  const response = await fetch('/api/auth/refresh', {
    method: 'POST',
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'X-Requested-With': 'DukaanAI',
    },
  });

  if (!response.ok) {
    return { authenticated: false };
  }
  return (await response.json()) as RefreshResponse;
}

export async function logoutSession(): Promise<void> {
  await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'X-Requested-With': 'DukaanAI',
    },
  });
}

export async function fetchCurrentAccount(accessToken: string): Promise<{
  user: AuthUser;
  profile: UserProfile | null;
  shop: ShopProfile | null;
  schemaMissing?: boolean;
}> {
  const response = await fetch('/api/auth/me', {
    method: 'GET',
    headers: authHeaders(accessToken),
  });

  const data = await parseJson<{
    user: AuthUser;
    profile: UserProfile | null;
    shop: ShopProfile | null;
    schemaMissing?: boolean;
  }>(response);

  if (!response.ok) {
    throw new Error(data.error ?? 'Your session expired. Please log in again.');
  }
  return data;
}

export async function submitShopOnboarding(
  accessToken: string,
  payload: OnboardingPayload
): Promise<OnboardingResponse> {
  const response = await fetch('/api/shop/onboarding', {
    method: 'POST',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await parseJson<OnboardingResponse>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not finish setting up your shop.');
  }
  return data;
}

export async function fetchShopSummary(accessToken: string): Promise<ShopSummaryResponse> {
  const response = await fetch('/api/shop/summary', {
    method: 'GET',
    headers: authHeaders(accessToken),
  });

  const data = await parseJson<ShopSummaryResponse>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not load your shop summary.');
  }
  return data;
}

// Inventory API
export async function fetchProducts(
  accessToken: string,
  params?: { search?: string; category?: string; lowStockOnly?: boolean }
): Promise<ProductListResponse> {
  const query = new URLSearchParams();
  if (params?.search) query.set('search', params.search);
  if (params?.category && params.category !== 'all') query.set('category', params.category);
  if (params?.lowStockOnly) query.set('lowStockOnly', 'true');
  const qs = query.toString();

  const response = await fetch(`/api/products${qs ? `?${qs}` : ''}`, {
    method: 'GET',
    headers: authHeaders(accessToken),
  });

  const data = await parseJson<ProductListResponse>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not load inventory.');
  }
  return data;
}

export async function createProductApi(
  accessToken: string,
  payload: ProductPayload
): Promise<{ product: ProductItem; message: string }> {
  const response = await fetch('/api/products', {
    method: 'POST',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await parseJson<{ product: ProductItem; message: string }>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not add product.');
  }
  return data;
}

export async function updateProductApi(
  accessToken: string,
  productId: string,
  payload: Partial<ProductPayload>
): Promise<{ product: ProductItem; message: string }> {
  const response = await fetch(`/api/products/${encodeURIComponent(productId)}`, {
    method: 'PATCH',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await parseJson<{ product: ProductItem; message: string }>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not update product.');
  }
  return data;
}

export async function adjustProductStockApi(
  accessToken: string,
  productId: string,
  payload: { mode: 'set' | 'add' | 'subtract'; quantity: number }
): Promise<{ product: ProductItem; message: string }> {
  const response = await fetch(`/api/products/${encodeURIComponent(productId)}/stock`, {
    method: 'POST',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await parseJson<{ product: ProductItem; message: string }>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not update stock.');
  }
  return data;
}

export async function deleteProductApi(
  accessToken: string,
  productId: string
): Promise<{ ok: boolean; message: string }> {
  const response = await fetch(`/api/products/${encodeURIComponent(productId)}`, {
    method: 'DELETE',
    headers: authHeaders(accessToken),
  });

  const data = await parseJson<{ ok: boolean; message: string }>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not delete product.');
  }
  return data;
}

// Sales API
export async function fetchSales(accessToken: string): Promise<SalesListResponse> {
  const response = await fetch('/api/sales', {
    method: 'GET',
    headers: authHeaders(accessToken),
  });

  const data = await parseJson<SalesListResponse>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not load sales.');
  }
  return data;
}

export async function createSaleApi(
  accessToken: string,
  payload: CreateSalePayload
): Promise<{ sale: SaleRecord; message: string }> {
  const response = await fetch('/api/sales', {
    method: 'POST',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await parseJson<{ sale: SaleRecord; message: string }>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not record sale.');
  }
  return data;
}

// Purchases API
export async function fetchPurchases(accessToken: string): Promise<PurchasesListResponse> {
  const response = await fetch('/api/purchases', {
    method: 'GET',
    headers: authHeaders(accessToken),
  });

  const data = await parseJson<PurchasesListResponse>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not load purchases.');
  }
  return data;
}

export async function createPurchaseApi(
  accessToken: string,
  payload: CreatePurchasePayload
): Promise<{ purchase: PurchaseRecord; message: string }> {
  const response = await fetch('/api/purchases', {
    method: 'POST',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await parseJson<{ purchase: PurchaseRecord; message: string }>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not log purchase.');
  }
  return data;
}

// Expenses API
export async function fetchExpenses(accessToken: string): Promise<ExpensesListResponse> {
  const response = await fetch('/api/expenses', {
    method: 'GET',
    headers: authHeaders(accessToken),
  });

  const data = await parseJson<ExpensesListResponse>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not load expenses.');
  }
  return data;
}

export async function createExpenseApi(
  accessToken: string,
  payload: CreateExpensePayload
): Promise<{ expense: ExpenseRecord; message: string }> {
  const response = await fetch('/api/expenses', {
    method: 'POST',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await parseJson<{ expense: ExpenseRecord; message: string }>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not add expense.');
  }
  return data;
}

export type VoiceLanguageHint = 'auto' | 'mr' | 'hi' | 'en';
export type VoiceTransactionType = 'sale' | 'purchase' | 'expense' | 'credit_payment';

export type VoiceUncertaintyField = 'amount' | 'product' | 'customer' | 'quantity';
export type VoiceUncertaintyReason =
  | 'missing_amount'
  | 'amount_mismatch'
  | 'quantity_mismatch'
  | 'unknown_product'
  | 'ambiguous_customer'
  | 'missing_customer'
  | 'model_uncertain';

export interface SuggestedProductOption {
  id: string;
  name: string;
  unit: string;
  selling_price: number;
  purchase_price: number;
  available_stock: number;
}

export interface SuggestedCustomerOption {
  id: string;
  name: string;
  credit_balance: number;
}

export interface VoiceFieldUncertainty {
  field: VoiceUncertaintyField;
  reason: VoiceUncertaintyReason;
  message: string;
  suggestedProducts?: SuggestedProductOption[];
  suggestedCustomers?: SuggestedCustomerOption[];
  transcriptNumbers?: number[];
}

export interface VoiceExtractedTransaction {
  id: string;
  type: VoiceTransactionType;
  product_id: string | null;
  item_name: string;
  quantity: number;
  unit: string;
  unit_price: number;
  amount: number;
  payment_method: string;
  category: string | null;
  supplier_name: string | null;
  customer_id: string | null;
  customer_name: string | null;
  notes: string | null;
  available_stock: number | null;
  stock_warning: string | null;
  is_unknown_product?: boolean;
  uncertainties?: VoiceFieldUncertainty[];
}

export interface VoiceProcessResponse {
  transcript: string;
  detectedLanguage: string;
  summary: string;
  transactions: VoiceExtractedTransaction[];
  needsClarification?: boolean;
  clarificationQuestion?: string | null;
  inputSource?: 'voice' | 'typed';
  transcriptNumbers?: number[];
}

export interface NewProductInlineInput {
  name: string;
  category?: string;
  unit?: string;
  purchasePrice?: number;
  sellingPrice?: number;
  openingStock?: number;
}

export interface VoiceConfirmTransactionInput {
  type: VoiceTransactionType;
  productId?: string | null;
  newProduct?: NewProductInlineInput | null;
  itemName: string;
  quantity: number;
  unit?: string;
  amount: number;
  paymentMethod?: string;
  category?: string;
  supplierName?: string;
  customerId?: string | null;
  customerName?: string | null;
  notes?: string;
}

export interface VoiceConfirmResponse {
  savedCount: number;
  totalAmount: number;
  results: Array<{
    id: string;
    type: VoiceTransactionType;
    itemName: string;
    amount: number;
  }>;
  voiceDurationMs?: number | null;
  confirmationSpeechText?: string;
  confirmationLanguage?: ShopLanguage;
  message: string;
}

export class VoiceApiError extends Error {
  code?: string;
  fallbackToManual: boolean;

  constructor(message: string, code?: string, fallbackToManual = true) {
    super(message);
    this.name = 'VoiceApiError';
    this.code = code;
    this.fallbackToManual = fallbackToManual;
  }
}

export async function processVoiceAudio(
  accessToken: string,
  audioBlob: Blob,
  languageHint: VoiceLanguageHint = 'auto',
  previousContext?: string,
  uiLanguage?: ShopLanguage
): Promise<VoiceProcessResponse> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new VoiceApiError(
      'No internet connection detected.',
      'NETWORK_OFFLINE',
      true
    );
  }

  const mimeType = audioBlob.type || 'audio/webm';
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    Accept: 'application/json',
    'Content-Type': mimeType,
    'X-Voice-Language': languageHint,
  };
  if (uiLanguage) {
    headers['X-UI-Language'] = uiLanguage;
  }
  if (previousContext) {
    headers['X-Voice-Context'] = encodeURIComponent(previousContext.slice(0, 280));
  }

  let response: Response;
  try {
    response = await fetch('/api/voice/process', {
      method: 'POST',
      headers,
      body: audioBlob,
    });
  } catch {
    throw new VoiceApiError(
      'Could not reach the server. Please check your internet connection.',
      'NETWORK_OFFLINE',
      true
    );
  }

  const data = await parseJson<
    VoiceProcessResponse & { code?: string; fallbackToManual?: boolean }
  >(response);

  if (!response.ok) {
    throw new VoiceApiError(
      data.error ??
        'Could not process your voice recording right now. You can type your command or use the manual entry form.',
      data.code ?? 'VOICE_PIPELINE_ERROR',
      data.fallbackToManual ?? true
    );
  }

  return data;
}

export async function processTextCommandApi(
  accessToken: string,
  payload: {
    command: string;
    languageHint?: VoiceLanguageHint;
    preferredLanguage?: ShopLanguage;
    previousContext?: string;
  }
): Promise<VoiceProcessResponse> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new VoiceApiError(
      'No internet connection detected.',
      'NETWORK_OFFLINE',
      true
    );
  }

  let response: Response;
  try {
    response = await fetch('/api/voice/text', {
      method: 'POST',
      headers: {
        ...authHeaders(accessToken),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new VoiceApiError(
      'Could not reach the server. Please check your internet connection.',
      'NETWORK_OFFLINE',
      true
    );
  }

  const data = await parseJson<
    VoiceProcessResponse & { code?: string; fallbackToManual?: boolean }
  >(response);

  if (!response.ok) {
    throw new VoiceApiError(
      data.error ??
        'Could not process your typed command right now. You can use the manual entry form.',
      data.code ?? 'VOICE_PIPELINE_ERROR',
      data.fallbackToManual ?? true
    );
  }

  return data;
}

export async function confirmVoiceTransactions(
  accessToken: string,
  payload: {
    transcript?: string;
    language?: ShopLanguage;
    inputSource?: 'voice' | 'typed';
    startedAt?: string | null;
    transactions: VoiceConfirmTransactionInput[];
  }
): Promise<VoiceConfirmResponse> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new VoiceApiError(
      'No internet connection detected.',
      'NETWORK_OFFLINE',
      true
    );
  }

  const response = await fetch('/api/voice/confirm', {
    method: 'POST',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await parseJson<VoiceConfirmResponse>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not save confirmed transactions.');
  }
  return data;
}

export interface AdvisorHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AdvisorChatResponse {
  reply: string;
  language: ShopLanguage;
  translated: boolean;
  fallbackUsed: boolean;
  apiError?: string;
}

export async function askBusinessAdvisorApi(
  accessToken: string,
  payload: {
    question: string;
    preferredLanguage: ShopLanguage;
    history?: AdvisorHistoryTurn[];
  }
): Promise<AdvisorChatResponse> {
  const response = await fetch('/api/advisor/chat', {
    method: 'POST',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await parseJson<AdvisorChatResponse>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not reach the AI Business Advisor right now.');
  }
  return data;
}

export interface TtsAudioResponse {
  audioBase64: string;
  mimeType: string;
  languageCode: string;
}

export async function synthesizeSpeechApi(
  accessToken: string,
  payload: {
    text: string;
    language: ShopLanguage;
  }
): Promise<TtsAudioResponse> {
  const response = await fetch('/api/voice/tts', {
    method: 'POST',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await parseJson<TtsAudioResponse>(response);
  if (!response.ok) {
    throw new Error(
      data.error ?? 'Voice playback is unavailable right now. You can read the text reply instead.'
    );
  }
  return data;
}

export interface TranslateTextResponse {
  translatedText: string;
  sourceLanguageCode: string;
  targetLanguageCode: string;
}

export async function translateTextApi(
  accessToken: string,
  payload: {
    text: string;
    sourceLanguage?: ShopLanguage | 'auto';
    targetLanguage: ShopLanguage;
  }
): Promise<TranslateTextResponse> {
  const response = await fetch('/api/voice/translate', {
    method: 'POST',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await parseJson<TranslateTextResponse>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not translate this reply right now.');
  }
  return data;
}

export async function savePreviewTransaction(
  accessToken: string,
  payload: PreviewTransactionPayload
): Promise<PreviewTransactionResponse> {
  const response = await fetch('/api/transactions/preview', {
    method: 'POST',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await parseJson<PreviewTransactionResponse>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not save entry. Please try again.');
  }
  return data;
}

// Shop Settings Update
export async function updateShopApi(
  accessToken: string,
  payload: UpdateShopPayload
): Promise<{ shop: ShopProfile; profile: UserProfile | null; message: string }> {
  const response = await fetch('/api/shop', {
    method: 'PATCH',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await parseJson<{ shop: ShopProfile; profile: UserProfile | null; message: string }>(
    response
  );
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not update shop settings right now.');
  }
  return data;
}

// Edit / Delete / Undo Transactions
export async function updateSaleApi(
  accessToken: string,
  saleId: string,
  payload: Partial<CreateSalePayload>
): Promise<{ sale: SaleRecord; message: string }> {
  const response = await fetch(`/api/sales/${encodeURIComponent(saleId)}`, {
    method: 'PATCH',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await parseJson<{ sale: SaleRecord; message: string }>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not update this sale.');
  }
  return data;
}

export async function deleteSaleApi(
  accessToken: string,
  saleId: string
): Promise<{ amount: number; description: string; message: string }> {
  const response = await fetch(`/api/sales/${encodeURIComponent(saleId)}`, {
    method: 'DELETE',
    headers: authHeaders(accessToken),
  });
  const data = await parseJson<{ amount: number; description: string; message: string }>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not delete this sale.');
  }
  return data;
}

export async function updatePurchaseApi(
  accessToken: string,
  purchaseId: string,
  payload: Partial<CreatePurchasePayload>
): Promise<{ purchase: PurchaseRecord; message: string }> {
  const response = await fetch(`/api/purchases/${encodeURIComponent(purchaseId)}`, {
    method: 'PATCH',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await parseJson<{ purchase: PurchaseRecord; message: string }>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not update this purchase.');
  }
  return data;
}

export async function deletePurchaseApi(
  accessToken: string,
  purchaseId: string
): Promise<{ amount: number; description: string; message: string }> {
  const response = await fetch(`/api/purchases/${encodeURIComponent(purchaseId)}`, {
    method: 'DELETE',
    headers: authHeaders(accessToken),
  });
  const data = await parseJson<{ amount: number; description: string; message: string }>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not delete this purchase.');
  }
  return data;
}

export async function updateExpenseApi(
  accessToken: string,
  expenseId: string,
  payload: Partial<CreateExpensePayload>
): Promise<{ expense: ExpenseRecord; message: string }> {
  const response = await fetch(`/api/expenses/${encodeURIComponent(expenseId)}`, {
    method: 'PATCH',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await parseJson<{ expense: ExpenseRecord; message: string }>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not update this expense.');
  }
  return data;
}

export async function deleteExpenseApi(
  accessToken: string,
  expenseId: string
): Promise<{ amount: number; description: string; message: string }> {
  const response = await fetch(`/api/expenses/${encodeURIComponent(expenseId)}`, {
    method: 'DELETE',
    headers: authHeaders(accessToken),
  });
  const data = await parseJson<{ amount: number; description: string; message: string }>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not delete this expense.');
  }
  return data;
}

export type AuditSource = 'voice' | 'typed' | 'manual';

export interface AuditHistoryItem {
  id: string;
  reference_id: string | null;
  type: 'sale' | 'purchase' | 'expense' | 'credit_payment' | 'adjustment';
  direction: 'in' | 'out';
  amount: number;
  payment_method: string;
  description: string;
  source: AuditSource;
  original_transcript: string | null;
  occurred_at: string;
  created_at: string;
  customer_name: string | null;
  canEdit: boolean;
  canUndo: boolean;
  editableSale?: SaleRecord | null;
  editablePurchase?: PurchaseRecord | null;
  editableExpense?: ExpenseRecord | null;
}

export interface TransactionHistoryResponse {
  items: AuditHistoryItem[];
  counts: {
    all: number;
    voice: number;
    typed: number;
    manual: number;
  };
}

export async function fetchTransactionHistoryApi(
  accessToken: string,
  params?: { source?: AuditSource | 'all'; type?: string; limit?: number }
): Promise<TransactionHistoryResponse> {
  const qs = new URLSearchParams();
  if (params?.source && params.source !== 'all') qs.set('source', params.source);
  if (params?.type && params.type !== 'all') qs.set('type', params.type);
  if (params?.limit) qs.set('limit', String(params.limit));
  const query = qs.toString();

  const response = await fetch(`/api/transactions/history${query ? `?${query}` : ''}`, {
    method: 'GET',
    headers: authHeaders(accessToken),
  });
  const data = await parseJson<TransactionHistoryResponse>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not load transaction history.');
  }
  return data;
}

export interface UndoTransactionResponse {
  undoneType: string;
  amount: number;
  description: string;
  message: string;
}

export async function undoLastTransactionApi(
  accessToken: string
): Promise<UndoTransactionResponse> {
  const response = await fetch('/api/transactions/undo-last', {
    method: 'POST',
    headers: authHeaders(accessToken),
  });
  const data = await parseJson<UndoTransactionResponse>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not undo your last entry.');
  }
  return data;
}

export async function undoTransactionByIdApi(
  accessToken: string,
  transactionId: string
): Promise<UndoTransactionResponse> {
  const response = await fetch(`/api/transactions/${encodeURIComponent(transactionId)}`, {
    method: 'DELETE',
    headers: authHeaders(accessToken),
  });
  const data = await parseJson<UndoTransactionResponse>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not undo this transaction.');
  }
  return data;
}

// Khata / Udhaar API
export interface CustomerRecord {
  id: string;
  shop_id: string;
  name: string;
  phone: string | null;
  address: string | null;
  credit_balance: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface KhataListResponse {
  customers: CustomerRecord[];
  totalToCollect: number;
  customersWithDueCount: number;
  totalCustomersCount: number;
}

export interface CustomerHistoryEntry {
  id: string;
  type: 'sale' | 'credit_payment' | 'adjustment';
  direction: 'in' | 'out';
  amount: number;
  payment_method: string;
  description: string;
  reference_id: string | null;
  occurred_at: string;
}

export interface CustomerHistoryResponse {
  customer: CustomerRecord;
  entries: CustomerHistoryEntry[];
  totalCreditSales: number;
  totalPaymentsReceived: number;
}

export async function fetchKhataApi(accessToken: string): Promise<KhataListResponse> {
  const response = await fetch('/api/khata', {
    method: 'GET',
    headers: authHeaders(accessToken),
  });
  const data = await parseJson<KhataListResponse>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not load Khata ledger.');
  }
  return data;
}

export async function createKhataCustomerApi(
  accessToken: string,
  payload: {
    name: string;
    phone?: string;
    address?: string;
    notes?: string;
    openingBalance?: number;
  }
): Promise<{ customer: CustomerRecord; message: string }> {
  const response = await fetch('/api/khata/customers', {
    method: 'POST',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await parseJson<{ customer: CustomerRecord; message: string }>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not add customer.');
  }
  return data;
}

export async function fetchCustomerHistoryApi(
  accessToken: string,
  customerId: string
): Promise<CustomerHistoryResponse> {
  const response = await fetch(`/api/khata/customers/${encodeURIComponent(customerId)}/history`, {
    method: 'GET',
    headers: authHeaders(accessToken),
  });
  const data = await parseJson<CustomerHistoryResponse>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not load customer history.');
  }
  return data;
}

export async function recordCreditPaymentApi(
  accessToken: string,
  payload: {
    customerId?: string;
    customerName?: string;
    amount: number;
    paymentMethod: 'cash' | 'upi' | 'card' | 'bank_transfer';
    notes?: string;
  }
): Promise<{
  transactionId: string;
  customer: CustomerRecord;
  amount: number;
  paymentMethod: string;
  message: string;
}> {
  const response = await fetch('/api/khata/payments', {
    method: 'POST',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await parseJson<{
    transactionId: string;
    customer: CustomerRecord;
    amount: number;
    paymentMethod: string;
    message: string;
  }>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not record payment.');
  }
  return data;
}

export async function deleteCreditPaymentApi(
  accessToken: string,
  paymentId: string
): Promise<{ customerName: string; amount: number; message: string }> {
  const response = await fetch(`/api/khata/payments/${encodeURIComponent(paymentId)}`, {
    method: 'DELETE',
    headers: authHeaders(accessToken),
  });
  const data = await parseJson<{ customerName: string; amount: number; message: string }>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not reverse this payment.');
  }
  return data;
}

// Reports API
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

export async function fetchReportApi(
  accessToken: string,
  period: ReportPeriod
): Promise<ShopReportResponse> {
  const response = await fetch(`/api/reports?period=${encodeURIComponent(period)}`, {
    method: 'GET',
    headers: authHeaders(accessToken),
  });
  const data = await parseJson<ShopReportResponse>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not load shop report.');
  }
  return data;
}

// Proactive Insights & Spoken End-of-Day Summary API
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
  todayWeekdayIndex: number;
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

export interface PlainInsightLine {
  id: 'weekday_sales' | 'restock' | 'stock_runway' | 'best_sellers' | 'khata';
  tone: 'positive' | 'warning' | 'neutral';
  text: string;
  hasData: boolean;
}

export interface ShopProactiveInsightsResponse {
  generatedAt: string;
  currency: string;
  language: ShopLanguage;
  rateWindowDays: number;
  stockRunway: ProductStockRunwayItem[];
  restockNow: ProductStockRunwayItem[];
  weekdayComparison: WeekdaySalesComparison;
  bestSellersWeek: WeeklyBestSellerItem[];
  khata: {
    totalToCollect: number;
    customersWithDueCount: number;
    oldestDues: OldestDueCustomerItem[];
  };
  insights: PlainInsightLine[];
  aiRephrased: boolean;
}

export interface EndOfDaySummaryResponse {
  generatedAt: string;
  language: ShopLanguage;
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

export async function fetchProactiveInsightsApi(
  accessToken: string,
  params?: { language?: ShopLanguage; aiRephrase?: boolean }
): Promise<ShopProactiveInsightsResponse> {
  const qs = new URLSearchParams();
  if (params?.language) qs.set('lang', params.language);
  if (params?.aiRephrase) qs.set('aiRephrase', 'true');
  const query = qs.toString();

  const response = await fetch(`/api/insights${query ? `?${query}` : ''}`, {
    method: 'GET',
    headers: authHeaders(accessToken),
  });
  const data = await parseJson<ShopProactiveInsightsResponse>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not load shop insights right now.');
  }
  return data;
}

export async function generateEndOfDaySummaryApi(
  accessToken: string,
  payload: { language: ShopLanguage; includeAudio?: boolean }
): Promise<EndOfDaySummaryResponse> {
  const response = await fetch('/api/insights/eod-summary', {
    method: 'POST',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await parseJson<EndOfDaySummaryResponse>(response);
  if (!response.ok) {
    throw new Error(data.error ?? 'Could not prepare your end-of-day summary right now.');
  }
  return data;
}
