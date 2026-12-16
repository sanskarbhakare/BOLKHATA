import { getPublicConfigStatus, getServerConfig } from '../../config/env.ts';
import type { ProductDTO } from './inventoryService.ts';
import type { CustomerRecord } from './khataService.ts';
import {
  INDIAN_UNITS_AND_NUMBERS_PROMPT_GUIDE,
  convertQuantityToProductUnit,
  doItemNamesShareKiranaGroup,
  formatIndianCurrencyServer,
  formatIndianNumberServer,
  normalizeDevanagariDigits,
  normalizeIndianUnit,
  normalizeSpokenNumbersForExtraction,
  protectNumbersForTranslation,
  restoreNumbersAfterTranslation,
} from './indianUnits.ts';
import { AppError, roundMoney, roundStock } from './shopHelper.ts';

export type VoiceLanguageHint = 'auto' | 'mr' | 'hi' | 'en';
export type ExtractedTransactionType = 'sale' | 'purchase' | 'expense' | 'credit_payment';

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

export interface ValidatedVoiceTransaction {
  id: string;
  type: ExtractedTransactionType;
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
  is_unknown_product: boolean;
  uncertainties: VoiceFieldUncertainty[];
}

export interface VoiceProcessResult {
  transcript: string;
  detectedLanguage: string;
  summary: string;
  transactions: ValidatedVoiceTransaction[];
  needsClarification: boolean;
  clarificationQuestion: string | null;
  inputSource: 'voice' | 'typed';
  transcriptNumbers: number[];
}

export type SupportedShopLanguage = 'mr' | 'hi' | 'en';

const SARVAM_STT_ENDPOINT = 'https://api.sarvam.ai/speech-to-text';
const SARVAM_CHAT_ENDPOINT = 'https://api.sarvam.ai/v2/chat/completions';
const SARVAM_TTS_ENDPOINT = 'https://api.sarvam.ai/text-to-speech';
const SARVAM_TRANSLATE_ENDPOINT = 'https://api.sarvam.ai/translate';

const LANGUAGE_CODE_MAP: Record<SupportedShopLanguage, string> = {
  mr: 'mr-IN',
  hi: 'hi-IN',
  en: 'en-IN',
};

export function toSarvamLanguageCode(lang: SupportedShopLanguage): string {
  return LANGUAGE_CODE_MAP[lang] ?? 'en-IN';
}

const MIME_TO_EXTENSION: Record<string, { mime: string; ext: string }> = {
  'audio/webm': { mime: 'audio/webm', ext: 'webm' },
  'audio/ogg': { mime: 'audio/ogg', ext: 'ogg' },
  'audio/mp4': { mime: 'audio/mp4', ext: 'm4a' },
  'audio/x-m4a': { mime: 'audio/mp4', ext: 'm4a' },
  'audio/m4a': { mime: 'audio/mp4', ext: 'm4a' },
  'audio/mpeg': { mime: 'audio/mpeg', ext: 'mp3' },
  'audio/mp3': { mime: 'audio/mpeg', ext: 'mp3' },
  'audio/wav': { mime: 'audio/wav', ext: 'wav' },
  'audio/x-wav': { mime: 'audio/wav', ext: 'wav' },
  'audio/aac': { mime: 'audio/aac', ext: 'aac' },
  'audio/flac': { mime: 'audio/flac', ext: 'flac' },
};

const SALE_PAYMENT_METHODS = new Set(['cash', 'upi', 'card', 'credit', 'mixed']);
const PURCHASE_PAYMENT_METHODS = new Set(['cash', 'upi', 'bank_transfer', 'credit']);
const EXPENSE_PAYMENT_METHODS = new Set(['cash', 'upi', 'card', 'bank_transfer']);

export function assertSarvamConfigured(): {
  apiKey: string;
  sttModel: string;
  llmModel: string;
  ttsModel: string;
  ttsSpeaker: string;
  translateModel: string;
} {
  const status = getPublicConfigStatus();
  if (!status.sarvamConfigured) {
    throw new AppError(
      503,
      'Sarvam API key is not configured on the server yet. Add SARVAM_API_KEY in backend environment variables to use live Sarvam AI features.',
      'SARVAM_KEY_MISSING'
    );
  }

  const cfg = getServerConfig();
  return {
    apiKey: cfg.sarvamApiKey,
    sttModel: cfg.sarvamSttModel,
    llmModel: cfg.sarvamLlmModel,
    ttsModel: cfg.sarvamTtsModel,
    ttsSpeaker: cfg.sarvamTtsSpeaker,
    translateModel: cfg.sarvamTranslateModel,
  };
}

function resolveAudioMimeAndFilename(rawContentType: string | undefined): {
  mime: string;
  filename: string;
} {
  const baseMime = (rawContentType ?? '').split(';')[0].trim().toLowerCase();
  if (baseMime && MIME_TO_EXTENSION[baseMime]) {
    const info = MIME_TO_EXTENSION[baseMime];
    return { mime: info.mime, filename: `voice-input.${info.ext}` };
  }
  if (!baseMime || baseMime === 'application/octet-stream') {
    return { mime: 'audio/webm', filename: 'voice-input.webm' };
  }
  if (baseMime.startsWith('audio/')) {
    return { mime: baseMime, filename: 'voice-input.webm' };
  }
  throw new AppError(
    400,
    'Unsupported audio format. Please record using your browser microphone or use the manual entry form.',
    'UNSUPPORTED_AUDIO_TYPE'
  );
}

function normalizePaymentMethod(
  type: ExtractedTransactionType,
  raw: unknown
): string {
  const val = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (type === 'sale') {
    if (SALE_PAYMENT_METHODS.has(val)) return val;
    if (val === 'bank_transfer') return 'upi';
    if (val === 'udhaar' || val === 'udhar' || val === 'khata') return 'credit';
    return 'cash';
  }
  if (type === 'purchase') {
    if (PURCHASE_PAYMENT_METHODS.has(val)) return val;
    if (val === 'card' || val === 'mixed') return 'bank_transfer';
    return 'cash';
  }
  if (EXPENSE_PAYMENT_METHODS.has(val)) return val;
  if (val === 'credit' || val === 'mixed') return 'cash';
  return 'cash';
}

function extractSarvamErrorMessage(rawText: string, status: number, stage: string): string {
  let detail = '';
  try {
    const parsed = JSON.parse(rawText) as {
      error?: { message?: string } | string;
      message?: string;
      detail?: string;
    };
    if (typeof parsed.error === 'string') {
      detail = parsed.error;
    } else if (parsed.error && typeof parsed.error.message === 'string') {
      detail = parsed.error.message;
    } else if (typeof parsed.message === 'string') {
      detail = parsed.message;
    } else if (typeof parsed.detail === 'string') {
      detail = parsed.detail;
    }
  } catch {
    // Keep message clean if response body is non-JSON
  }

  if (status === 401 || status === 403) {
    return `Sarvam ${stage} rejected the API key. Please check SARVAM_API_KEY on the server, or use the manual entry form.`;
  }
  if (status === 429) {
    return `Sarvam ${stage} rate limit reached. Please wait a moment and try again, or use the manual entry form.`;
  }
  if (status >= 500) {
    return `Sarvam ${stage} service is temporarily unavailable (${status}). Please use the manual entry form.`;
  }
  if (detail) {
    return `Sarvam ${stage} error: ${detail.slice(0, 180)}`;
  }
  return `Sarvam ${stage} failed (HTTP ${status}). Please try again or use the manual entry form.`;
}

/**
 * Step 1 of Voice Pipeline:
 * Sends recorded audio directly from Express to Sarvam Saaras Speech-to-Text.
 */
export async function transcribeAudioWithSaaras(params: {
  audioBuffer: Buffer;
  contentType?: string;
  languageHint?: VoiceLanguageHint;
}): Promise<{ transcript: string; languageCode: string | null }> {
  const { apiKey, sttModel } = assertSarvamConfigured();

  if (!params.audioBuffer || params.audioBuffer.length < 400) {
    throw new AppError(
      400,
      'Recording was too short or silent. Tap the mic, speak clearly, and tap again to stop.',
      'AUDIO_TOO_SHORT'
    );
  }

  if (params.audioBuffer.length > 10 * 1024 * 1024) {
    throw new AppError(
      413,
      'Audio recording is too large. Please keep each voice command under 30 seconds.',
      'AUDIO_TOO_LARGE'
    );
  }

  const { mime, filename } = resolveAudioMimeAndFilename(params.contentType);

  const formData = new FormData();
  const audioBlob = new Blob([new Uint8Array(params.audioBuffer)], { type: mime });
  formData.append('file', audioBlob, filename);
  formData.append('model', sttModel);
  formData.append('mode', 'transcribe');

  if (params.languageHint && params.languageHint !== 'auto') {
    const mappedCode = LANGUAGE_CODE_MAP[params.languageHint];
    if (mappedCode) {
      formData.append('language_code', mappedCode);
    }
  }

  let response: Response;
  try {
    response = await fetch(SARVAM_STT_ENDPOINT, {
      method: 'POST',
      headers: {
        'api-subscription-key': apiKey,
      },
      body: formData,
      signal: AbortSignal.timeout(25_000),
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'TimeoutError';
    throw new AppError(
      504,
      isTimeout
        ? 'Sarvam speech recognition timed out. Please try a shorter recording or use the manual entry form.'
        : 'Could not reach Sarvam speech recognition service. Please use the manual entry form.',
      'SARVAM_STT_NETWORK_ERROR'
    );
  }

  const rawBody = await response.text();
  if (!response.ok) {
    throw new AppError(
      502,
      extractSarvamErrorMessage(rawBody, response.status, 'Speech-to-Text'),
      'SARVAM_STT_FAILED'
    );
  }

  let parsed: { transcript?: unknown; language_code?: unknown };
  try {
    parsed = JSON.parse(rawBody) as { transcript?: unknown; language_code?: unknown };
  } catch {
    throw new AppError(
      502,
      'Sarvam Speech-to-Text returned an unreadable response. Please use the manual entry form.',
      'SARVAM_STT_INVALID_JSON'
    );
  }

  const transcript = typeof parsed.transcript === 'string' ? parsed.transcript.trim() : '';
  if (!transcript) {
    throw new AppError(
      422,
      'Could not hear any speech clearly. Try speaking closer to the microphone, or use the manual entry form.',
      'EMPTY_TRANSCRIPT'
    );
  }

  const languageCode =
    typeof parsed.language_code === 'string' && parsed.language_code.trim()
      ? parsed.language_code.trim()
      : null;

  return { transcript, languageCode };
}

function stripJsonFences(text: string): string {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  return trimmed;
}

function findProductByNameOrAlias(
  itemName: string,
  products: ProductDTO[]
): ProductDTO | null {
  const needle = itemName.trim().toLowerCase();
  if (!needle) return null;

  // 1. Exact match on product name or stored aliases (e.g. "Sugar" = "साखर" = "चीनी")
  for (const p of products) {
    if (p.name.trim().toLowerCase() === needle) {
      return p;
    }
    if (p.aliases.some((alias) => alias.trim().toLowerCase() === needle)) {
      return p;
    }
  }

  // 2. Canonical Kirana synonym group match across Marathi / Hindi / English
  //    (matches even if shopkeeper only saved "Sugar" and spoke "साखर" or "चीनी")
  for (const p of products) {
    if (doItemNamesShareKiranaGroup(needle, p.name)) {
      return p;
    }
    if (p.aliases.some((alias) => doItemNamesShareKiranaGroup(needle, alias))) {
      return p;
    }
  }

  // 3. Soft contains match for short spoken phrases (e.g. "tata salt" -> "Salt")
  if (needle.length >= 3) {
    for (const p of products) {
      const pName = p.name.trim().toLowerCase();
      if (pName.length >= 3 && (pName.includes(needle) || needle.includes(pName))) {
        return p;
      }
      if (
        p.aliases.some((alias) => {
          const a = alias.trim().toLowerCase();
          return a.length >= 3 && (a.includes(needle) || needle.includes(a));
        })
      ) {
        return p;
      }
    }
  }

  return null;
}

const GENERIC_ITEM_NAMES = new Set([
  'general sale',
  'stock purchase',
  'shop expense',
  'sale',
  'purchase',
  'expense',
  'item',
  'items',
  'goods',
  'groceries',
  'grocery',
  'saman',
  'saaman',
  'सामान',
  'माल',
  'किराणा',
  'किराना',
  'विक्री',
  'बिक्री',
  'खरेदी',
  'खरीदी',
  'general item',
  'general items',
  'miscellaneous',
]);

function isGenericItemLabel(name: string): boolean {
  const lower = name.trim().toLowerCase();
  if (!lower || lower.length < 2) return true;
  if (GENERIC_ITEM_NAMES.has(lower)) return true;
  if (lower.startsWith('udhaar items') || lower.startsWith('udhaar payment')) return true;
  return false;
}

/**
 * Deterministically extracts every positive number from a transcript,
 * including Devanagari digits and Marathi/Hindi/English spoken numbers.
 */
export function extractNumbersFromTranscript(transcript: string): number[] {
  if (!transcript || !transcript.trim()) return [];
  const normalized = normalizeSpokenNumbersForExtraction(normalizeDevanagariDigits(transcript));
  // Remove Indian/Western digit grouping commas (e.g. "1,25,000" -> "125000")
  const deComma = normalized.replace(/(?<=\d),(?=\d)/g, '');
  const matches = deComma.match(/\d+(?:\.\d+)?/g) ?? [];
  const nums: number[] = [];
  for (const raw of matches) {
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0 && n <= 10_000_000) {
      if (!nums.some((existing) => Math.abs(existing - n) < 0.001)) {
        nums.push(n);
      }
    }
  }
  return nums;
}

function findSuggestedProducts(
  itemName: string,
  products: ProductDTO[]
): SuggestedProductOption[] {
  const needle = itemName.trim().toLowerCase();
  const tokens = needle.split(/\s+/).filter((t) => t.length >= 2);

  const scored = products.map((p) => {
    const pName = p.name.trim().toLowerCase();
    const aliasText = p.aliases.join(' ').toLowerCase();
    let score = 0;
    if (needle && (pName.includes(needle) || needle.includes(pName))) score += 5;
    if (needle && aliasText.includes(needle)) score += 4;
    for (const tok of tokens) {
      if (pName.includes(tok)) score += 3;
      if (aliasText.includes(tok)) score += 2;
      if (pName.slice(0, 3) === tok.slice(0, 3) && tok.length >= 3) score += 1;
    }
    return { product: p, score };
  });

  scored.sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name));
  const best = scored.filter((s) => s.score > 0).slice(0, 5);
  const finalList = best.length > 0 ? best : scored.slice(0, 5);

  return finalList.map(({ product }) => ({
    id: product.id,
    name: product.name,
    unit: product.unit,
    selling_price: product.selling_price,
    purchase_price: product.purchase_price,
    available_stock: product.available_stock,
  }));
}

function findCustomerMatches(
  customerName: string | null,
  customers: CustomerRecord[]
): {
  exact: CustomerRecord | null;
  ambiguousCandidates: SuggestedCustomerOption[];
} {
  if (!customerName) {
    return { exact: null, ambiguousCandidates: [] };
  }
  const needle = customerName.trim().toLowerCase();
  if (!needle) {
    return { exact: null, ambiguousCandidates: [] };
  }

  // 1. Exact full-name match
  const exactMatches = customers.filter((c) => c.name.trim().toLowerCase() === needle);
  if (exactMatches.length === 1) {
    return { exact: exactMatches[0], ambiguousCandidates: [] };
  }

  // 2. Partial / first-name / substring matches (e.g. "Ramesh" -> "Ramesh Patil", "Ramesh Sharma")
  if (needle.length >= 2) {
    const partialMatches = customers.filter((c) => {
      const cName = c.name.trim().toLowerCase();
      const words = cName.split(/\s+/);
      return (
        cName.includes(needle) ||
        needle.includes(cName) ||
        words.some((w) => w.startsWith(needle) || (w.length >= 3 && needle.startsWith(w)))
      );
    });

    if (partialMatches.length === 1) {
      return { exact: partialMatches[0], ambiguousCandidates: [] };
    }

    if (partialMatches.length >= 2) {
      return {
        exact: null,
        ambiguousCandidates: partialMatches.slice(0, 6).map((c) => ({
          id: c.id,
          name: c.name,
          credit_balance: c.credit_balance,
        })),
      };
    }
  }

  return { exact: null, ambiguousCandidates: [] };
}

function numberMatchesAny(target: number, candidates: number[], tolerance = 0.02): boolean {
  return candidates.some((c) => Math.abs(c - target) <= Math.max(tolerance, target * 0.005));
}

function isAmountExplainedByTranscript(params: {
  amount: number;
  quantity: number;
  transcriptNumbers: number[];
  matchedProduct: ProductDTO | null;
  type: ExtractedTransactionType;
}): boolean {
  const { amount, quantity, transcriptNumbers, matchedProduct, type } = params;
  if (transcriptNumbers.length === 0) return true;

  // 1. Direct match with a spoken number in the transcript
  if (numberMatchesAny(amount, transcriptNumbers)) return true;

  // 2. Backend-calculated from matched inventory catalog rate * quantity
  if (matchedProduct) {
    const catalogRate = type === 'purchase' ? matchedProduct.purchase_price : matchedProduct.selling_price;
    if (catalogRate > 0 && Math.abs(roundMoney(quantity * catalogRate) - amount) <= 1) {
      return true;
    }
  }

  // 3. Backend-calculated from quantity * spoken unit price
  for (const n of transcriptNumbers) {
    if (Math.abs(roundMoney(quantity * n) - amount) <= 1) {
      return true;
    }
    // Also check if two spoken numbers multiply to amount (e.g., "5 packets at 10 rupees")
    for (const m of transcriptNumbers) {
      if (Math.abs(roundMoney(n * m) - amount) <= 1) {
        return true;
      }
    }
  }

  return false;
}

function isQuantityExplainedByTranscript(
  quantity: number,
  transcriptNumbers: number[]
): boolean {
  if (transcriptNumbers.length === 0) return true;
  if (Math.abs(quantity - 1) < 0.001) return true;
  if (numberMatchesAny(quantity, transcriptNumbers)) return true;

  // Common unit conversions: grams -> kg (500g = 0.5kg), ml -> L, dozen -> 12 pcs
  for (const n of transcriptNumbers) {
    if (
      Math.abs(n / 1000 - quantity) < 0.005 ||
      Math.abs(n * 1000 - quantity) < 0.05 ||
      Math.abs(n * 12 - quantity) < 0.01 ||
      Math.abs(n / 12 - quantity) < 0.01
    ) {
      return true;
    }
  }
  return false;
}

export function validateExtractedJson(
  rawJson: unknown,
  products: ProductDTO[],
  customers: CustomerRecord[],
  fallbackLanguage: string,
  transcript = ''
): {
  detectedLanguage: string;
  summary: string;
  transactions: ValidatedVoiceTransaction[];
  needsClarification: boolean;
  clarificationQuestion: string | null;
  transcriptNumbers: number[];
} {
  if (!rawJson || typeof rawJson !== 'object' || Array.isArray(rawJson)) {
    throw new AppError(
      502,
      'Sarvam AI returned an unexpected structure. Please try again or use the manual entry form.',
      'SARVAM_LLM_SCHEMA_ERROR'
    );
  }

  const transcriptNumbers = extractNumbersFromTranscript(transcript);
  const obj = rawJson as Record<string, unknown>;
  const detectedLanguage =
    typeof obj.detected_language === 'string' && obj.detected_language.trim()
      ? obj.detected_language.trim().slice(0, 20)
      : fallbackLanguage;

  const modelNeedsClarification = obj.needs_clarification === true;
  const modelClarificationQuestion =
    typeof obj.clarification_question === 'string' && obj.clarification_question.trim()
      ? obj.clarification_question.trim().slice(0, 240)
      : null;

  const rawTransactions = Array.isArray(obj.transactions) ? obj.transactions : [];

  // Only ask a standalone clarification question if NO draft transactions could be parsed at all.
  // If partial drafts exist, we return editable cards with highlighted uncertain fields!
  if (rawTransactions.length === 0) {
    if (modelNeedsClarification && modelClarificationQuestion) {
      return {
        detectedLanguage,
        summary: 'Need one quick detail before preparing your entry.',
        transactions: [],
        needsClarification: true,
        clarificationQuestion: modelClarificationQuestion,
        transcriptNumbers,
      };
    }

    return {
      detectedLanguage,
      summary: 'Need a bit more detail to record this entry.',
      transactions: [],
      needsClarification: true,
      clarificationQuestion:
        modelClarificationQuestion ??
        'Could you clarify whether this is a sale, purchase, expense, or udhaar payment, along with the rupee amount?',
      transcriptNumbers,
    };
  }

  const productById = new Map<string, ProductDTO>();
  for (const p of products) {
    productById.set(p.id, p);
  }

  const customerById = new Map<string, CustomerRecord>();
  for (const c of customers) {
    customerById.set(c.id, c);
  }

  const validated: ValidatedVoiceTransaction[] = [];
  const rawList = rawTransactions.slice(0, 15);

  for (let i = 0; i < rawList.length; i += 1) {
    const entry = rawList[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new AppError(
        502,
        'Sarvam AI returned a malformed transaction item. Please use the manual entry form.',
        'SARVAM_LLM_SCHEMA_ERROR'
      );
    }

    const row = entry as Record<string, unknown>;
    const rawType = typeof row.type === 'string' ? row.type.trim().toLowerCase() : '';
    if (
      rawType !== 'sale' &&
      rawType !== 'purchase' &&
      rawType !== 'expense' &&
      rawType !== 'credit_payment'
    ) {
      throw new AppError(
        502,
        'Sarvam AI returned an invalid transaction type. Please try again or use the manual entry form.',
        'SARVAM_LLM_SCHEMA_ERROR'
      );
    }
    const type: ExtractedTransactionType = rawType;
    const uncertainties: VoiceFieldUncertainty[] = [];

    // Resolve customer if mentioned (detect ambiguous multi-matches!)
    const rawCustomerId =
      typeof row.customer_id === 'string' && row.customer_id.trim()
        ? row.customer_id.trim()
        : null;
    let matchedCustomer: CustomerRecord | null = rawCustomerId
      ? (customerById.get(rawCustomerId) ?? null)
      : null;

    let customerName =
      typeof row.customer_name === 'string' && row.customer_name.trim()
        ? row.customer_name.trim().slice(0, 80)
        : null;

    let ambiguousCustomerCandidates: SuggestedCustomerOption[] = [];

    if (customerName) {
      const matchRes = findCustomerMatches(customerName, customers);
      if (matchRes.ambiguousCandidates.length >= 2) {
        // Never silently pick one of multiple customers sharing a name!
        matchedCustomer = null;
        ambiguousCustomerCandidates = matchRes.ambiguousCandidates;
      } else if (!matchedCustomer && matchRes.exact) {
        matchedCustomer = matchRes.exact;
      }
    }

    if (matchedCustomer) {
      customerName = matchedCustomer.name;
    }

    const paymentMethod = normalizePaymentMethod(type, row.payment_method);
    const requiresCustomer =
      type === 'credit_payment' || (type === 'sale' && paymentMethod === 'credit');

    if (ambiguousCustomerCandidates.length >= 2) {
      uncertainties.push({
        field: 'customer',
        reason: 'ambiguous_customer',
        message: `Multiple customers match "${customerName}". Please choose the exact customer.`,
        suggestedCustomers: ambiguousCustomerCandidates,
      });
    } else if (requiresCustomer && !customerName) {
      uncertainties.push({
        field: 'customer',
        reason: 'missing_customer',
        message:
          type === 'credit_payment'
            ? 'Customer name was not clear for this udhaar payment. Please select or enter the customer.'
            : 'Customer name is required for an udhaar sale. Please select or enter the customer.',
        suggestedCustomers: customers.slice(0, 6).map((c) => ({
          id: c.id,
          name: c.name,
          credit_balance: c.credit_balance,
        })),
      });
    }

    // Resolve matched product from the shop's own inventory only
    const rawProductId =
      typeof row.product_id === 'string' && row.product_id.trim()
        ? row.product_id.trim()
        : null;
    let matchedProduct: ProductDTO | null =
      (type === 'sale' || type === 'purchase') && rawProductId
        ? (productById.get(rawProductId) ?? null)
        : null;

    let itemName =
      typeof row.item_name === 'string' ? row.item_name.trim().slice(0, 100) : '';

    if (!matchedProduct && (type === 'sale' || type === 'purchase') && itemName) {
      matchedProduct = findProductByNameOrAlias(itemName, products);
    }

    if (matchedProduct && !itemName) {
      itemName = matchedProduct.name;
    }

    const hadSpecificSpokenItem =
      (type === 'sale' || type === 'purchase') &&
      itemName.length >= 2 &&
      !isGenericItemLabel(itemName);

    if (itemName.length < 2) {
      itemName =
        type === 'sale'
          ? paymentMethod === 'credit' && customerName
            ? `Udhaar items (${customerName})`
            : 'General Sale'
          : type === 'purchase'
            ? 'Stock Purchase'
            : type === 'credit_payment'
              ? `Udhaar payment from ${customerName ?? 'Customer'}`
              : 'Shop Expense';
    }

    const isUnknownProduct =
      (type === 'sale' || type === 'purchase') && !matchedProduct && hadSpecificSpokenItem;

    if (isUnknownProduct) {
      uncertainties.push({
        field: 'product',
        reason: 'unknown_product',
        message: `"${itemName}" was not found in your inventory. Pick an existing product, add it as new, or record as a general item.`,
        suggestedProducts: findSuggestedProducts(itemName, products),
      });
    }

    let quantity = 1;
    let unit =
      type === 'expense' || type === 'credit_payment'
        ? 'entry'
        : normalizeIndianUnit(
            typeof row.unit === 'string' ? row.unit : undefined,
            matchedProduct?.unit ?? 'pcs'
          );

    if (type === 'sale' || type === 'purchase') {
      const parsedQty =
        row.quantity !== undefined && row.quantity !== null && row.quantity !== ''
          ? Number(row.quantity)
          : 1;
      if (!Number.isFinite(parsedQty) || parsedQty <= 0 || parsedQty > 100_000) {
        quantity = 1;
        uncertainties.push({
          field: 'quantity',
          reason: 'quantity_mismatch',
          message: `Quantity for "${itemName}" was unclear. Please check it.`,
          transcriptNumbers,
        });
      } else if (matchedProduct) {
        const converted = convertQuantityToProductUnit(
          parsedQty,
          typeof row.unit === 'string' ? row.unit : unit,
          matchedProduct.unit
        );
        quantity = roundStock(converted.quantity);
        unit = converted.unit;
      } else {
        quantity = roundStock(parsedQty);
      }

      if (
        transcriptNumbers.length > 0 &&
        !isQuantityExplainedByTranscript(quantity, transcriptNumbers) &&
        !uncertainties.some((u) => u.field === 'quantity')
      ) {
        uncertainties.push({
          field: 'quantity',
          reason: 'quantity_mismatch',
          message: `Quantity (${quantity} ${unit}) does not match the numbers heard (${transcriptNumbers.join(', ')}). Please check.`,
          transcriptNumbers,
        });
      }
    }

    const rawAmount =
      row.amount !== undefined && row.amount !== null && row.amount !== ''
        ? Number(row.amount)
        : NaN;
    const rawUnitPrice =
      row.unit_price !== undefined && row.unit_price !== null && row.unit_price !== ''
        ? Number(row.unit_price)
        : NaN;

    // Backend derives amount deterministically — never trusts AI-invented totals
    let amount = Number.isFinite(rawAmount) && rawAmount > 0 ? roundMoney(rawAmount) : 0;

    if (amount <= 0 && Number.isFinite(rawUnitPrice) && rawUnitPrice > 0) {
      amount = roundMoney(quantity * rawUnitPrice);
    }

    if (amount <= 0 && matchedProduct) {
      const fallbackRate =
        type === 'sale' ? matchedProduct.selling_price : matchedProduct.purchase_price;
      if (fallbackRate > 0) {
        amount = roundMoney(quantity * fallbackRate);
      }
    }

    if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
      amount = 0;
      uncertainties.push({
        field: 'amount',
        reason: 'missing_amount',
        message: `Amount for "${itemName}" is missing. Enter the exact rupee amount before confirming.`,
        transcriptNumbers,
      });
    } else if (
      transcriptNumbers.length > 0 &&
      !isAmountExplainedByTranscript({
        amount,
        quantity,
        transcriptNumbers,
        matchedProduct,
        type,
      })
    ) {
      uncertainties.push({
        field: 'amount',
        reason: 'amount_mismatch',
        message: `Amount ${formatIndianCurrencyServer(amount)} does not match the numbers heard (${transcriptNumbers.join(', ')}). Please verify.`,
        transcriptNumbers,
      });
    }

    // Honor any field the AI model itself marked as uncertain
    if (Array.isArray(row.uncertain_fields)) {
      for (const rawField of row.uncertain_fields) {
        const f = typeof rawField === 'string' ? rawField.trim().toLowerCase() : '';
        if (
          (f === 'amount' || f === 'product' || f === 'customer' || f === 'quantity') &&
          !uncertainties.some((u) => u.field === f)
        ) {
          uncertainties.push({
            field: f,
            reason: 'model_uncertain',
            message: `Please double-check ${f} against what you said.`,
            ...(f === 'product' ? { suggestedProducts: findSuggestedProducts(itemName, products) } : {}),
            ...(f === 'customer'
              ? {
                  suggestedCustomers: customers.slice(0, 6).map((c) => ({
                    id: c.id,
                    name: c.name,
                    credit_balance: c.credit_balance,
                  })),
                }
              : {}),
            ...(f === 'amount' || f === 'quantity' ? { transcriptNumbers } : {}),
          });
        }
      }
    }

    const unitPrice = amount > 0 && quantity > 0 ? roundMoney(amount / quantity) : 0;

    const category =
      type === 'expense'
        ? typeof row.category === 'string' && row.category.trim().length >= 2
          ? row.category.trim().slice(0, 60)
          : 'Miscellaneous'
        : null;

    const supplierName =
      type === 'purchase'
        ? typeof row.supplier_name === 'string' && row.supplier_name.trim().length >= 2
          ? row.supplier_name.trim().slice(0, 100)
          : 'Local Supplier'
        : null;

    const notes =
      typeof row.notes === 'string' && row.notes.trim()
        ? row.notes.trim().slice(0, 200)
        : null;

    let stockWarning: string | null = null;
    if (type === 'sale' && matchedProduct && matchedProduct.available_stock < quantity) {
      stockWarning = `Only ${matchedProduct.available_stock} ${matchedProduct.unit} in stock (trying to sell ${quantity} ${matchedProduct.unit}). Adjust quantity or unlink inventory before confirming.`;
    }
    if (type === 'credit_payment' && matchedCustomer) {
      if (matchedCustomer.credit_balance <= 0) {
        stockWarning = `${matchedCustomer.name} currently has ₹0 pending udhaar balance.`;
      } else if (amount > matchedCustomer.credit_balance) {
        stockWarning = `Payment ${formatIndianCurrencyServer(amount)} exceeds ${matchedCustomer.name}'s current udhaar balance of ${formatIndianCurrencyServer(matchedCustomer.credit_balance)}.`;
      }
    }

    validated.push({
      id: `voice-tx-${i + 1}-${Date.now()}`,
      type,
      product_id: matchedProduct ? matchedProduct.id : null,
      item_name: matchedProduct ? matchedProduct.name : itemName,
      quantity,
      unit,
      unit_price: unitPrice,
      amount,
      payment_method: paymentMethod,
      category,
      supplier_name: supplierName,
      customer_id: matchedCustomer ? matchedCustomer.id : null,
      customer_name: customerName,
      notes,
      available_stock: matchedProduct ? matchedProduct.available_stock : null,
      stock_warning: stockWarning,
      is_unknown_product: isUnknownProduct,
      uncertainties,
    });
  }

  const summary =
    typeof obj.summary === 'string' && obj.summary.trim()
      ? obj.summary.trim().slice(0, 220)
      : `${validated.length} transaction${validated.length > 1 ? 's' : ''} ready to confirm`;

  return {
    detectedLanguage,
    summary,
    transactions: validated,
    needsClarification: false,
    clarificationQuestion: null,
    transcriptNumbers,
  };
}

/**
 * Step 2 of Voice / Text Command Pipeline:
 * Sends the transcript + shop inventory + Khata customers to Sarvam-105B
 * with strict JSON mode, then strictly validates the returned JSON on the server.
 */
export async function extractTransactionsWithSarvamLLM(params: {
  transcript: string;
  detectedLanguageCode: string | null;
  preferredLanguage?: SupportedShopLanguage;
  products: ProductDTO[];
  customers?: CustomerRecord[];
  currency: string;
  previousContext?: string;
}): Promise<{
  detectedLanguage: string;
  summary: string;
  transactions: ValidatedVoiceTransaction[];
  needsClarification: boolean;
  clarificationQuestion: string | null;
  transcriptNumbers: number[];
}> {
  const { apiKey, llmModel } = assertSarvamConfigured();

  const compactCatalog = params.products.slice(0, 120).map((p) => ({
    id: p.id,
    name: p.name,
    aliases: p.aliases,
    unit: p.unit,
    selling_price: p.selling_price,
    purchase_price: p.purchase_price,
    available_stock: p.available_stock,
  }));

  const compactCustomers = (params.customers ?? []).slice(0, 120).map((c) => ({
    id: c.id,
    name: c.name,
    credit_balance: c.credit_balance,
  }));

  const normalizedTranscript = normalizeDevanagariDigits(params.transcript);
  const spokenNumberHint = normalizeSpokenNumbersForExtraction(normalizedTranscript);
  const preferredLangLabel =
    params.preferredLanguage === 'mr'
      ? 'Marathi (मराठी)'
      : params.preferredLanguage === 'hi'
        ? 'Hindi (हिन्दी)'
        : 'English';

  const systemPrompt = `You are a strict financial transaction parser for Dukaan AI, an assistant for Indian kirana shops and small retailers.
You understand Marathi, Hindi, English, and mixed Hinglish/Marathinglish speech and text.

Your job: Extract EVERY business transaction mentioned by the shopkeeper and return STRICT JSON ONLY (no markdown, no explanation, no extra keys).

${INDIAN_UNITS_AND_NUMBERS_PROMPT_GUIDE}

Rules:
1. A single sentence may contain MULTIPLE transactions. Extract ALL of them as separate objects in "transactions".
   Example: "आज 500 रुपये की बिक्री हुई और 200 रुपये का सामान खरीदा।"
   Output MUST contain TWO transactions: one "sale" (500) and one "purchase" (200).
2. Classify each transaction type accurately:
   - "sale": selling goods to a customer (bikri, विक्री, becha, vikla, विकली, विकले). If the customer took goods on credit/udhaar (e.g. "Ramesh ne 300 ka saman udhaar liya" or "रमेशला 300 रुपयांचा माल उधार दिला"), set "type": "sale", "payment_method": "credit", and "customer_name": "Ramesh".
   - "credit_payment": a customer paying back their udhaar/khata balance (e.g. "Ramesh ne 200 rupaye diye", "रमेशने 200 रुपये उधार दिले", "Ramesh paid 200 udhaar"). Set "type": "credit_payment", "customer_name": "Ramesh", "amount": 200, "payment_method": "cash" (or "upi" if UPI/GPay/PhonePe mentioned), "item_name": "Udhaar payment from Ramesh".
   - "purchase": buying stock/inventory from wholesaler/supplier (saman kharida, माल खरेदी, restock).
   - "expense": shop operating costs like electricity bill (bijli/वीज), rent (bhada/भाडे), tea/snacks, staff salary, transport, delivery, maintenance, packaging.
3. Match spoken items to "inventory" using "name", "aliases", AND Marathi/Hindi/English equivalents (for example "Sugar" = "साखर" = "चीनी", "Rice" = "तांदूळ" = "चावल", "Oil" = "तेल", "Milk" = "दूध"). Match customer names to "customers" list if present; if it's a new customer name, still set "customer_name" and set "customer_id": null.
4. NEVER GUESS missing values and NEVER calculate shop totals, balances, or profit yourself!
   - Copy ONLY the exact spoken numbers from the transcript into "amount", "quantity", or "unit_price". Do not invent or estimate missing rupee amounts (set "amount": 0 and add "amount" to "uncertain_fields").
   - If multiple customers could match a spoken name (e.g. "Ramesh" matches "Ramesh Patil" and "Ramesh Sharma"), set "customer_id": null and add "customer" to "uncertain_fields".
   - If a spoken product is not clearly in "inventory", set "product_id": null, keep the spoken "item_name", and add "product" to "uncertain_fields".
   - If an udhaar/credit sale or credit_payment has no customer name, set "customer_name": null and add "customer" to "uncertain_fields".
   - Still return the partial transaction object in "transactions" whenever you can identify the type/item, so the shopkeeper can review and fix the highlighted field directly! Only set "needs_clarification": true with "transactions": [] when NO business transaction was mentioned at all.
5. Return strictly valid JSON with this exact shape:
{
  "detected_language": "mr" | "hi" | "en" | "mixed",
  "needs_clarification": boolean,
  "clarification_question": "Short question string in ${preferredLangLabel} or null",
  "summary": "Short friendly summary in ${preferredLangLabel}",
  "transactions": [
    {
      "type": "sale" | "purchase" | "expense" | "credit_payment",
      "product_id": "uuid-string-or-null",
      "item_name": "string",
      "quantity": number,
      "unit": "kg" | "g" | "L" | "ml" | "dozen" | "packet" | "pcs" | "bottle" | "box" | "bag" | "entry",
      "unit_price": number,
      "amount": number,
      "payment_method": "cash" | "upi" | "card" | "credit" | "bank_transfer",
      "category": "Expense category string or null",
      "supplier_name": "Supplier name string or null",
      "customer_id": "uuid-string-or-null",
      "customer_name": "Customer name string or null",
      "notes": "Optional short note or null",
      "uncertain_fields": ["amount" | "product" | "customer" | "quantity"]
    }
  ]
}`;

  const userPayload = JSON.stringify({
    transcript: normalizedTranscript,
    normalized_number_hint:
      spokenNumberHint !== normalizedTranscript ? spokenNumberHint : undefined,
    previous_context: params.previousContext
      ? normalizeSpokenNumbersForExtraction(params.previousContext)
      : undefined,
    speech_language_code: params.detectedLanguageCode,
    preferred_language: params.preferredLanguage ?? 'mr',
    currency: params.currency,
    inventory: compactCatalog,
    customers: compactCustomers,
  });

  let response: Response;
  try {
    response = await fetch(SARVAM_CHAT_ENDPOINT, {
      method: 'POST',
      headers: {
        'api-subscription-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: llmModel,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPayload },
        ],
      }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'TimeoutError';
    throw new AppError(
      504,
      isTimeout
        ? 'Sarvam AI took too long to understand the command. Please try again or use the manual entry form.'
        : 'Could not reach Sarvam AI intent service. Please use the manual entry form.',
      'SARVAM_LLM_NETWORK_ERROR'
    );
  }

  const rawBody = await response.text();
  if (!response.ok) {
    throw new AppError(
      502,
      extractSarvamErrorMessage(rawBody, response.status, 'Intent Extraction'),
      'SARVAM_LLM_FAILED'
    );
  }

  let completion: {
    choices?: Array<{ message?: { content?: unknown } }>;
  };
  try {
    completion = JSON.parse(rawBody) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
  } catch {
    throw new AppError(
      502,
      'Sarvam AI returned an unreadable response. Please use the manual entry form.',
      'SARVAM_LLM_INVALID_JSON'
    );
  }

  const rawContent = completion.choices?.[0]?.message?.content;
  if (typeof rawContent !== 'string' || !rawContent.trim()) {
    throw new AppError(
      502,
      'Sarvam AI did not return transaction details. Please try again or use the manual entry form.',
      'SARVAM_LLM_EMPTY'
    );
  }

  let structuredJson: unknown;
  try {
    structuredJson = JSON.parse(stripJsonFences(rawContent));
  } catch {
    throw new AppError(
      502,
      'Sarvam AI did not return strict JSON. For your safety, nothing was saved — please use the manual entry form.',
      'SARVAM_LLM_INVALID_JSON'
    );
  }

  return validateExtractedJson(
    structuredJson,
    params.products,
    params.customers ?? [],
    params.detectedLanguageCode ?? 'mixed',
    params.transcript
  );
}

/**
 * End-to-end voice analysis pipeline:
 * Audio -> Sarvam Saaras STT -> Sarvam-105B strict JSON extraction -> Backend validation.
 * NEVER persists anything to the database before explicit user confirmation.
 */
export async function processVoicePipeline(params: {
  audioBuffer: Buffer;
  contentType?: string;
  languageHint?: VoiceLanguageHint;
  preferredLanguage?: SupportedShopLanguage;
  products: ProductDTO[];
  customers?: CustomerRecord[];
  currency: string;
  previousContext?: string;
}): Promise<VoiceProcessResult> {
  const { transcript, languageCode } = await transcribeAudioWithSaaras({
    audioBuffer: params.audioBuffer,
    contentType: params.contentType,
    languageHint: params.languageHint,
  });

  const extracted = await extractTransactionsWithSarvamLLM({
    transcript,
    detectedLanguageCode: languageCode,
    preferredLanguage: params.preferredLanguage,
    products: params.products,
    customers: params.customers,
    currency: params.currency,
    previousContext: params.previousContext,
  });

  return {
    transcript,
    detectedLanguage: extracted.detectedLanguage,
    summary: extracted.summary,
    transactions: extracted.transactions,
    needsClarification: extracted.needsClarification,
    clarificationQuestion: extracted.clarificationQuestion,
    inputSource: 'voice',
    transcriptNumbers: extracted.transcriptNumbers,
  };
}

/**
 * Typed Command pipeline:
 * Typed command -> Sarvam-105B strict JSON extraction -> Backend validation.
 * Runs through the exact same Sarvam extraction and confirmation flow as voice!
 */
export async function processTextCommandPipeline(params: {
  command: string;
  languageHint?: VoiceLanguageHint;
  preferredLanguage?: SupportedShopLanguage;
  products: ProductDTO[];
  customers?: CustomerRecord[];
  currency: string;
  previousContext?: string;
}): Promise<VoiceProcessResult> {
  const cleaned = params.command.trim().slice(0, 500);
  if (cleaned.length < 2) {
    throw new AppError(
      400,
      'Please type a short command like "Ramesh ne 300 ka saman udhaar liya" or "2 kilo chini bechi".'
    );
  }

  const languageCode =
    params.languageHint && params.languageHint !== 'auto'
      ? LANGUAGE_CODE_MAP[params.languageHint]
      : null;

  const extracted = await extractTransactionsWithSarvamLLM({
    transcript: cleaned,
    detectedLanguageCode: languageCode,
    preferredLanguage: params.preferredLanguage,
    products: params.products,
    customers: params.customers,
    currency: params.currency,
    previousContext: params.previousContext,
  });

  return {
    transcript: cleaned,
    detectedLanguage: extracted.detectedLanguage,
    summary: extracted.summary,
    transactions: extracted.transactions,
    needsClarification: extracted.needsClarification,
    clarificationQuestion: extracted.clarificationQuestion,
    inputSource: 'typed',
    transcriptNumbers: extracted.transcriptNumbers,
  };
}

export interface SarvamTtsResult {
  audioBase64: string;
  mimeType: string;
  languageCode: string;
}

/**
 * Converts text to natural Indian-language speech using Sarvam Bulbul TTS.
 * Endpoint: POST https://api.sarvam.ai/text-to-speech
 */
export async function synthesizeSpeechWithBulbul(params: {
  text: string;
  language: SupportedShopLanguage;
}): Promise<SarvamTtsResult> {
  const { apiKey, ttsModel, ttsSpeaker } = assertSarvamConfigured();

  const cleanedText = params.text
    .replace(/[*_`#]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1500);

  if (!cleanedText) {
    throw new AppError(400, 'No text provided to speak.', 'EMPTY_TTS_TEXT');
  }

  const languageCode = toSarvamLanguageCode(params.language);

  let response: Response;
  try {
    response = await fetch(SARVAM_TTS_ENDPOINT, {
      method: 'POST',
      headers: {
        'api-subscription-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text: cleanedText,
        language_code: languageCode,
        model: ttsModel,
        speaker: ttsSpeaker,
        pace: 1.0,
        speech_sample_rate: 22050,
        output_audio_codec: 'wav',
      }),
      signal: AbortSignal.timeout(25_000),
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'TimeoutError';
    throw new AppError(
      504,
      isTimeout
        ? 'Voice playback timed out. You can still read the reply in text.'
        : 'Could not reach Sarvam Bulbul speech service. Showing text reply instead.',
      'SARVAM_TTS_NETWORK_ERROR'
    );
  }

  const rawBody = await response.text();
  if (!response.ok) {
    throw new AppError(
      502,
      extractSarvamErrorMessage(rawBody, response.status, 'Bulbul Text-to-Speech'),
      'SARVAM_TTS_FAILED'
    );
  }

  let parsed: { audios?: unknown };
  try {
    parsed = JSON.parse(rawBody) as { audios?: unknown };
  } catch {
    throw new AppError(
      502,
      'Sarvam Bulbul returned an unreadable audio response. Please read the text reply instead.',
      'SARVAM_TTS_INVALID_JSON'
    );
  }

  const firstAudio =
    Array.isArray(parsed.audios) && typeof parsed.audios[0] === 'string'
      ? parsed.audios[0].trim()
      : '';

  if (!firstAudio) {
    throw new AppError(
      502,
      'Sarvam Bulbul did not return audio data. Please read the text reply instead.',
      'SARVAM_TTS_EMPTY'
    );
  }

  return {
    audioBase64: firstAudio,
    mimeType: 'audio/wav',
    languageCode,
  };
}

export interface SarvamTranslateResult {
  translatedText: string;
  sourceLanguageCode: string;
  targetLanguageCode: string;
}

/**
 * Translates text between Marathi, Hindi, and English using the Sarvam Translation API.
 * Endpoint: POST https://api.sarvam.ai/translate
 */
export async function translateTextWithSarvam(params: {
  text: string;
  sourceLanguage?: SupportedShopLanguage | 'auto';
  targetLanguage: SupportedShopLanguage;
}): Promise<SarvamTranslateResult> {
  const { apiKey, translateModel } = assertSarvamConfigured();

  const cleanedText = params.text.trim().slice(0, 1800);
  if (!cleanedText) {
    throw new AppError(400, 'No text provided to translate.', 'EMPTY_TRANSLATE_TEXT');
  }

  const targetLanguageCode = toSarvamLanguageCode(params.targetLanguage);
  const sourceLanguageCode =
    params.sourceLanguage && params.sourceLanguage !== 'auto'
      ? toSarvamLanguageCode(params.sourceLanguage)
      : 'auto';

  if (sourceLanguageCode === targetLanguageCode) {
    return {
      translatedText: cleanedText,
      sourceLanguageCode,
      targetLanguageCode,
    };
  }

  // Protect all numbers and currency amounts so machine translation NEVER alters database figures
  const { maskedText, tokens } = protectNumbersForTranslation(cleanedText);

  let response: Response;
  try {
    response = await fetch(SARVAM_TRANSLATE_ENDPOINT, {
      method: 'POST',
      headers: {
        'api-subscription-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        input: maskedText,
        source_language_code: sourceLanguageCode,
        target_language_code: targetLanguageCode,
        model: translateModel,
        mode: 'formal',
        numerals_format: 'international',
      }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'TimeoutError';
    throw new AppError(
      504,
      isTimeout
        ? 'Sarvam Translation timed out. Keeping the original text reply.'
        : 'Could not reach Sarvam Translation service. Keeping the original text reply.',
      'SARVAM_TRANSLATE_NETWORK_ERROR'
    );
  }

  const rawBody = await response.text();
  if (!response.ok) {
    throw new AppError(
      502,
      extractSarvamErrorMessage(rawBody, response.status, 'Translation'),
      'SARVAM_TRANSLATE_FAILED'
    );
  }

  let parsed: { translated_text?: unknown; source_language_code?: unknown };
  try {
    parsed = JSON.parse(rawBody) as {
      translated_text?: unknown;
      source_language_code?: unknown;
    };
  } catch {
    throw new AppError(
      502,
      'Sarvam Translation returned an unreadable response.',
      'SARVAM_TRANSLATE_INVALID_JSON'
    );
  }

  const rawTranslatedText =
    typeof parsed.translated_text === 'string' ? parsed.translated_text.trim() : '';

  if (!rawTranslatedText) {
    throw new AppError(
      502,
      'Sarvam Translation returned empty text.',
      'SARVAM_TRANSLATE_EMPTY'
    );
  }

  const translatedText = restoreNumbersAfterTranslation(rawTranslatedText, tokens);

  return {
    translatedText,
    sourceLanguageCode:
      typeof parsed.source_language_code === 'string' && parsed.source_language_code
        ? parsed.source_language_code
        : sourceLanguageCode,
    targetLanguageCode,
  };
}

/**
 * Generates a short spoken confirmation message after a user confirms voice transactions.
 * Keeps database figures unchanged and formatted in Indian style.
 */
export function buildVoiceConfirmationSpeech(params: {
  savedCount: number;
  totalAmount: number;
  currency: string;
  language: SupportedShopLanguage;
}): string {
  const formattedAmount = formatIndianNumberServer(Math.round(params.totalAmount * 100) / 100);
  const currencyWord =
    params.currency === 'INR'
      ? params.language === 'mr'
        ? 'रुपये'
        : params.language === 'hi'
          ? 'रुपये'
          : 'rupees'
      : params.currency;

  if (params.language === 'mr') {
    if (params.savedCount === 1) {
      return `जतन झाले! ${formattedAmount} ${currencyWord} नोंदवले गेले आणि स्टॉक अपडेट झाला.`;
    }
    return `जतन झाले! ${params.savedCount} नोंदी, एकूण ${formattedAmount} ${currencyWord} जतन झाल्या आणि स्टॉक अपडेट झाला.`;
  }

  if (params.language === 'hi') {
    if (params.savedCount === 1) {
      return `सेव हो गया! ${formattedAmount} ${currencyWord} दर्ज कर लिए गए और स्टॉक अपडेट हो गया।`;
    }
    return `सेव हो गया! ${params.savedCount} एंट्री, कुल ${formattedAmount} ${currencyWord} सेव हो गए और स्टॉक अपडेट हो गया।`;
  }

  if (params.savedCount === 1) {
    return `Saved! ${formattedAmount} ${currencyWord} recorded and inventory updated.`;
  }
  return `Saved! ${params.savedCount} entries totaling ${formattedAmount} ${currencyWord} recorded and inventory updated.`;
}

