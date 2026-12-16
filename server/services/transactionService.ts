import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, roundMoney, roundStock } from './shopHelper.ts';
import {
  deleteCreditPayment,
  resolveOrCreateCustomer,
  type CustomerRecord,
} from './khataService.ts';

export interface SaleLineItem {
  product_id: string | null;
  name: string;
  quantity: number;
  unit: string;
  unit_price: number;
  unit_cost: number;
  line_total: number;
}

export interface PurchaseLineItem {
  product_id: string | null;
  name: string;
  quantity: number;
  unit: string;
  unit_cost: number;
  line_total: number;
}

export interface SaleRecord {
  id: string;
  shop_id: string;
  customer_id: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  invoice_number: string | null;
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
  created_at: string;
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
  created_at: string;
}

export interface ExpenseRecord {
  id: string;
  shop_id: string;
  category: string;
  description: string;
  amount: number;
  payment_method: string;
  expense_date: string;
  created_at: string;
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

export interface UndoTransactionResult {
  undoneType: string;
  amount: number;
  description: string;
  message: string;
}

const SALE_PAYMENT_METHODS = new Set(['cash', 'upi', 'card', 'credit', 'mixed']);
const PURCHASE_PAYMENT_METHODS = new Set(['cash', 'upi', 'bank_transfer', 'credit']);
const EXPENSE_PAYMENT_METHODS = new Set(['cash', 'upi', 'card', 'bank_transfer']);
const PAYMENT_STATUSES = new Set(['paid', 'partial', 'unpaid']);
const SALE_SOURCES = new Set(['voice', 'manual', 'billing']);

const SALE_SELECT =
  'id, shop_id, customer_id, invoice_number, items, subtotal, discount, tax_amount, total_amount, payment_method, payment_status, notes, source, sale_date, created_at';

function normalizeAuditSource(raw: unknown): AuditSource {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (value === 'voice' || value === 'typed') return value;
  return 'manual';
}

function normalizeOriginalTranscript(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().slice(0, 400);
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeVoiceStartedAt(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Date.parse(trimmed);
  if (!Number.isFinite(parsed)) return null;
  return new Date(parsed).toISOString();
}

function normalizeVoiceDurationMs(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num < 100 || num > 900_000) return null;
  return Math.round(num);
}

function isMissingAuditColumnError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    /original_transcript|column.*source|voice_started_at|voice_duration_ms/i.test(
      err.message ?? ''
    )
  );
}

function isMissingSpeedColumnError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    (err.code === '42703' || err.code === 'PGRST204') &&
    /voice_started_at|voice_duration_ms/i.test(err.message ?? '')
  );
}

async function insertAuditTransaction(
  supabase: SupabaseClient,
  payload: {
    shop_id: string;
    customer_id?: string | null;
    type: 'sale' | 'purchase' | 'expense' | 'credit_payment' | 'adjustment';
    direction: 'in' | 'out';
    amount: number;
    payment_method: string;
    reference_id: string | null;
    description: string;
    language: 'en' | 'hi' | 'mr';
    source: AuditSource;
    original_transcript: string | null;
    voice_started_at?: string | null;
    voice_duration_ms?: number | null;
  }
): Promise<void> {
  const {
    source,
    original_transcript,
    voice_started_at,
    voice_duration_ms,
    ...basePayload
  } = payload;
  const insertRow: Record<string, unknown> = {
    ...basePayload,
    source,
    original_transcript,
  };
  if (voice_started_at) insertRow.voice_started_at = voice_started_at;
  if (voice_duration_ms !== null && voice_duration_ms !== undefined) {
    insertRow.voice_duration_ms = voice_duration_ms;
  }

  const { error } = await supabase.from('transactions').insert(insertRow);

  if (isMissingSpeedColumnError(error)) {
    const retry = await supabase.from('transactions').insert({
      ...basePayload,
      source,
      original_transcript,
    });
    if (!isMissingAuditColumnError(retry.error)) {
      return;
    }
  }

  if (isMissingAuditColumnError(error)) {
    const fallbackDesc =
      source !== 'manual' && original_transcript
        ? `${basePayload.description} [${source}: ${original_transcript}]`.slice(0, 220)
        : basePayload.description;
    await supabase.from('transactions').insert({
      ...basePayload,
      description: fallbackDesc,
    });
  }
}

function parseFallbackAuditFromDescription(description: string): {
  cleanDescription: string;
  inferredSource: AuditSource | null;
  inferredTranscript: string | null;
} {
  const markerMatch = description.match(/^(.*?)\s*\[(voice|typed):\s*([^\]]+)\]\s*$/i);
  if (markerMatch) {
    const src = markerMatch[2].toLowerCase() === 'typed' ? 'typed' : 'voice';
    return {
      cleanDescription: markerMatch[1].trim() || description,
      inferredSource: src,
      inferredTranscript: markerMatch[3].trim(),
    };
  }
  const legacyVoice = description.match(/^(?:Udhaar \([^)]+\):\s*)?Voice:\s*(.+)$/i);
  if (legacyVoice) {
    return {
      cleanDescription: description,
      inferredSource: 'voice',
      inferredTranscript: legacyVoice[1].trim(),
    };
  }
  return {
    cleanDescription: description,
    inferredSource: null,
    inferredTranscript: null,
  };
}

function requirePositiveNumber(raw: unknown, label: string): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num <= 0) {
    throw new AppError(400, `${label} must be greater than 0.`);
  }
  if (num > 10_000_000) {
    throw new AppError(400, `${label} is too large.`);
  }
  return num;
}

function requireNonNegativeNumber(raw: unknown, label: string): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num < 0) {
    throw new AppError(400, `${label} cannot be negative.`);
  }
  if (num > 10_000_000) {
    throw new AppError(400, `${label} is too large.`);
  }
  return num;
}

function generateInvoiceNumber(): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const suffix = crypto.randomInt(1000, 9999);
  return `INV-${yy}${mm}${dd}-${suffix}`;
}

function computeBackendDiscount(
  subtotal: number,
  body: Record<string, unknown>
): number {
  const discountType =
    body.discountType === 'percent' || body.discountType === 'amount'
      ? body.discountType
      : 'amount';

  const rawValue =
    body.discountValue !== undefined && body.discountValue !== ''
      ? body.discountValue
      : (body.discount ?? 0);

  const numericValue = requireNonNegativeNumber(rawValue, 'Discount');

  if (discountType === 'percent') {
    if (numericValue > 100) {
      throw new AppError(400, 'Discount percentage cannot exceed 100%.');
    }
    return roundMoney((subtotal * numericValue) / 100);
  }

  return roundMoney(numericValue);
}

export async function listSales(
  supabase: SupabaseClient,
  shopId: string
): Promise<SaleRecord[]> {
  const [salesRes, customersRes] = await Promise.all([
    supabase
      .from('sales')
      .select(SALE_SELECT)
      .eq('shop_id', shopId)
      .order('sale_date', { ascending: false })
      .limit(100),
    supabase
      .from('customers')
      .select('id, name, phone')
      .eq('shop_id', shopId)
      .limit(500),
  ]);

  if (salesRes.error) {
    throw new AppError(500, 'Could not load sales records right now.');
  }

  const customerMap = new Map<string, { name: string; phone: string | null }>();
  for (const c of customersRes.data ?? []) {
    customerMap.set(String(c.id), {
      name: String(c.name ?? ''),
      phone: typeof c.phone === 'string' && c.phone.trim() ? c.phone.trim() : null,
    });
  }

  return (salesRes.data ?? []).map((row) => {
    const cid = row.customer_id ? String(row.customer_id) : null;
    const cust = cid ? customerMap.get(cid) : undefined;
    return {
      ...(row as unknown as SaleRecord),
      customer_id: cid,
      customer_name: cust?.name ?? null,
      customer_phone: cust?.phone ?? null,
      items: Array.isArray(row.items) ? (row.items as SaleLineItem[]) : [],
      subtotal: roundMoney(Number(row.subtotal ?? 0)),
      discount: roundMoney(Number(row.discount ?? 0)),
      tax_amount: roundMoney(Number(row.tax_amount ?? 0)),
      total_amount: roundMoney(Number(row.total_amount ?? 0)),
    };
  });
}

async function normalizeSaleLineItems(
  supabase: SupabaseClient,
  shopId: string,
  rawItems: unknown[],
  restoredQtyByProduct: Map<string, number> = new Map()
): Promise<{
  normalizedItems: SaleLineItem[];
  subtotal: number;
  requestedQtyByProduct: Map<string, number>;
  productMap: Map<
    string,
    {
      id: string;
      name: string;
      unit: string;
      purchase_price: number;
      selling_price: number;
      available_stock: number;
    }
  >;
}> {
  if (rawItems.length === 0) {
    throw new AppError(400, 'Please add at least one item to record a sale.');
  }
  if (rawItems.length > 50) {
    throw new AppError(400, 'A single sale can contain up to 50 line items.');
  }

  const requestedQtyByProduct = new Map<string, number>();
  const productIds: string[] = [];

  for (const item of rawItems) {
    const obj = (item ?? {}) as Record<string, unknown>;
    const productId =
      typeof obj.productId === 'string' && obj.productId.trim()
        ? obj.productId.trim()
        : typeof obj.product_id === 'string' && obj.product_id.trim()
          ? obj.product_id.trim()
          : null;
    const qty = roundStock(requirePositiveNumber(obj.quantity, 'Quantity'));
    if (productId) {
      if (!requestedQtyByProduct.has(productId)) {
        productIds.push(productId);
      }
      requestedQtyByProduct.set(
        productId,
        roundStock((requestedQtyByProduct.get(productId) ?? 0) + qty)
      );
    }
  }

  const productMap = new Map<
    string,
    {
      id: string;
      name: string;
      unit: string;
      purchase_price: number;
      selling_price: number;
      available_stock: number;
    }
  >();

  if (productIds.length > 0) {
    const { data: dbProducts, error: prodError } = await supabase
      .from('products')
      .select('id, name, unit, purchase_price, selling_price, available_stock')
      .eq('shop_id', shopId)
      .in('id', productIds);

    if (prodError) {
      throw new AppError(500, 'Could not verify product stock. Please try again.');
    }

    for (const p of dbProducts ?? []) {
      productMap.set(String(p.id), {
        id: String(p.id),
        name: String(p.name),
        unit: String(p.unit),
        purchase_price: roundMoney(Number(p.purchase_price ?? 0)),
        selling_price: roundMoney(Number(p.selling_price ?? 0)),
        available_stock: roundStock(Number(p.available_stock ?? 0)),
      });
    }

    for (const pid of productIds) {
      const prod = productMap.get(pid);
      if (!prod) {
        throw new AppError(404, 'One of the selected products was not found in your inventory.');
      }
      const totalRequested = requestedQtyByProduct.get(pid) ?? 0;
      const effectiveAvailable = roundStock(
        prod.available_stock + (restoredQtyByProduct.get(pid) ?? 0)
      );
      if (roundStock(effectiveAvailable - totalRequested) < 0) {
        throw new AppError(
          400,
          `Not enough stock for ${prod.name}. Available: ${effectiveAvailable} ${prod.unit}, trying to sell: ${totalRequested} ${prod.unit}.`
        );
      }
    }
  }

  const normalizedItems: SaleLineItem[] = [];
  let subtotal = 0;

  for (const raw of rawItems) {
    const obj = (raw ?? {}) as Record<string, unknown>;
    const productId =
      typeof obj.productId === 'string' && obj.productId.trim()
        ? obj.productId.trim()
        : typeof obj.product_id === 'string' && obj.product_id.trim()
          ? obj.product_id.trim()
          : null;
    const quantity = roundStock(requirePositiveNumber(obj.quantity, 'Quantity'));

    if (productId) {
      const prod = productMap.get(productId)!;
      const rawUnitPrice =
        obj.unitPrice !== undefined && obj.unitPrice !== ''
          ? obj.unitPrice
          : obj.unit_price !== undefined && obj.unit_price !== ''
            ? obj.unit_price
            : undefined;
      const unitPrice =
        rawUnitPrice !== undefined
          ? roundMoney(requirePositiveNumber(rawUnitPrice, `Selling price for ${prod.name}`))
          : prod.selling_price;

      if (unitPrice <= 0) {
        throw new AppError(400, `Please enter a valid selling price for ${prod.name}.`);
      }

      const lineTotal = roundMoney(quantity * unitPrice);
      subtotal = roundMoney(subtotal + lineTotal);

      normalizedItems.push({
        product_id: prod.id,
        name: prod.name,
        quantity,
        unit: prod.unit,
        unit_price: unitPrice,
        unit_cost: prod.purchase_price,
        line_total: lineTotal,
      });
    } else {
      const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 100) : '';
      if (name.length < 2) {
        throw new AppError(400, 'Please enter an item name or select a product from inventory.');
      }
      const unit =
        typeof obj.unit === 'string' && obj.unit.trim() ? obj.unit.trim().slice(0, 20) : 'pcs';
      const rawUnitPrice = obj.unitPrice ?? obj.unit_price;
      const rawUnitCost = obj.unitCost ?? obj.unit_cost ?? 0;
      const unitPrice = roundMoney(requirePositiveNumber(rawUnitPrice, `Price for ${name}`));
      const unitCost = roundMoney(requireNonNegativeNumber(rawUnitCost, `Cost for ${name}`));
      const lineTotal = roundMoney(quantity * unitPrice);
      subtotal = roundMoney(subtotal + lineTotal);

      normalizedItems.push({
        product_id: null,
        name,
        quantity,
        unit,
        unit_price: unitPrice,
        unit_cost: unitCost,
        line_total: lineTotal,
      });
    }
  }

  return { normalizedItems, subtotal, requestedQtyByProduct, productMap };
}

/**
 * Validates and confirms a sale:
 * - Verifies all referenced products exist in the user's shop
 * - Rejects negative stock (before and during decrement)
 * - Calculates subtotal, percent/amount discount, COGS, and total_amount strictly on the backend
 * - Decrements product available_stock
 * - For Udhaar/credit sales, adds total_amount to customer's Khata balance (and does NOT count as cash received)
 * - Records rows in both `sales` and `transactions`
 */
export async function createSale(
  supabase: SupabaseClient,
  shopId: string,
  body: Record<string, unknown>,
  shopLanguage: 'en' | 'hi' | 'mr'
): Promise<SaleRecord> {
  const rawItems = Array.isArray(body.items) ? body.items : [];

  const paymentMethod =
    typeof body.paymentMethod === 'string' && SALE_PAYMENT_METHODS.has(body.paymentMethod)
      ? body.paymentMethod
      : 'cash';

  const paymentStatus =
    typeof body.paymentStatus === 'string' && PAYMENT_STATUSES.has(body.paymentStatus)
      ? body.paymentStatus
      : paymentMethod === 'credit'
        ? 'unpaid'
        : 'paid';

  const auditSource = normalizeAuditSource(body.auditSource ?? body.source);
  const originalTranscript = normalizeOriginalTranscript(body.originalTranscript);
  const source =
    typeof body.source === 'string' && SALE_SOURCES.has(body.source)
      ? body.source
      : auditSource === 'voice'
        ? 'voice'
        : 'manual';

  const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 240) : '';

  const customerIdRaw =
    typeof body.customerId === 'string' && body.customerId.trim() ? body.customerId.trim() : null;
  const customerNameRaw =
    typeof body.customerName === 'string' && body.customerName.trim()
      ? body.customerName.trim()
      : null;
  const customerPhoneRaw =
    typeof body.customerPhone === 'string' && body.customerPhone.trim()
      ? body.customerPhone.trim()
      : null;

  if (paymentMethod === 'credit' && !customerIdRaw && !customerNameRaw) {
    throw new AppError(
      400,
      'Please select or enter the customer name for an Udhaar (credit) sale.'
    );
  }

  const { normalizedItems, subtotal, requestedQtyByProduct, productMap } =
    await normalizeSaleLineItems(supabase, shopId, rawItems);

  const discount = computeBackendDiscount(subtotal, body);
  if (discount > subtotal) {
    throw new AppError(400, 'Discount cannot be greater than the sale subtotal.');
  }

  const totalAmount = roundMoney(subtotal - discount);
  if (totalAmount <= 0) {
    throw new AppError(400, 'Total sale amount must be greater than ₹0.');
  }

  // Resolve or create customer if provided (mandatory for credit, optional for cash/UPI bills)
  let customer: CustomerRecord | null = null;
  if (customerIdRaw || customerNameRaw) {
    customer = await resolveOrCreateCustomer(supabase, shopId, {
      customerId: customerIdRaw,
      customerName: customerNameRaw,
      phone: customerPhoneRaw,
    });
  }

  const invoiceNumber =
    typeof body.invoiceNumber === 'string' && body.invoiceNumber.trim()
      ? body.invoiceNumber.trim().slice(0, 40)
      : source === 'billing'
        ? generateInvoiceNumber()
        : null;

  // Decrement inventory stock + update customer credit_balance with rollback on failure
  const decremented: { id: string; previousStock: number }[] = [];
  let creditBalanceUpdated = false;
  const previousCreditBalance = customer?.credit_balance ?? 0;

  try {
    for (const [pid, qty] of requestedQtyByProduct.entries()) {
      const prod = productMap.get(pid)!;
      const nextStock = roundStock(prod.available_stock - qty);

      const { data: updatedProd, error: decError } = await supabase
        .from('products')
        .update({ available_stock: nextStock })
        .eq('id', pid)
        .eq('shop_id', shopId)
        .gte('available_stock', qty)
        .select('id')
        .maybeSingle();

      if (decError || !updatedProd) {
        throw new AppError(
          409,
          `Stock changed for ${prod.name} while saving. Please refresh and try again.`
        );
      }
      decremented.push({ id: pid, previousStock: prod.available_stock });
    }

    if (paymentMethod === 'credit' && customer) {
      const nextBalance = roundMoney(customer.credit_balance + totalAmount);
      const { error: custErr } = await supabase
        .from('customers')
        .update({ credit_balance: nextBalance })
        .eq('id', customer.id)
        .eq('shop_id', shopId);

      if (custErr) {
        throw new AppError(500, 'Could not update customer Khata balance right now.');
      }
      creditBalanceUpdated = true;
    }

    const { data: saleRow, error: saleError } = await supabase
      .from('sales')
      .insert({
        shop_id: shopId,
        customer_id: customer?.id ?? null,
        invoice_number: invoiceNumber,
        items: normalizedItems,
        subtotal,
        discount,
        tax_amount: 0,
        total_amount: totalAmount,
        payment_method: paymentMethod,
        payment_status: paymentStatus,
        notes: notes || null,
        source,
      })
      .select(SALE_SELECT)
      .single();

    if (saleError || !saleRow) {
      throw new AppError(500, 'Could not save this sale right now. Please try again.');
    }

    const itemsSummary = normalizedItems
      .slice(0, 3)
      .map((i) => `${i.quantity} ${i.unit} ${i.name}`)
      .join(', ');

    const summaryNote =
      paymentMethod === 'credit' && customer
        ? `Udhaar (${customer.name}): ${notes || itemsSummary}`
        : notes || itemsSummary;

    await insertAuditTransaction(supabase, {
      shop_id: shopId,
      customer_id: customer?.id ?? null,
      type: 'sale',
      direction: 'in',
      amount: totalAmount,
      payment_method: paymentMethod === 'mixed' ? 'cash' : paymentMethod,
      reference_id: saleRow.id,
      description: summaryNote.slice(0, 140),
      language: shopLanguage,
      source: auditSource,
      original_transcript: originalTranscript,
      voice_started_at: normalizeVoiceStartedAt(body.voiceStartedAt),
      voice_duration_ms: normalizeVoiceDurationMs(body.voiceDurationMs),
    });

    return {
      ...(saleRow as unknown as SaleRecord),
      customer_id: customer?.id ?? null,
      customer_name: customer?.name ?? null,
      customer_phone: customer?.phone ?? null,
      items: normalizedItems,
      subtotal: roundMoney(Number(saleRow.subtotal)),
      discount: roundMoney(Number(saleRow.discount)),
      tax_amount: roundMoney(Number(saleRow.tax_amount)),
      total_amount: roundMoney(Number(saleRow.total_amount)),
    };
  } catch (err) {
    for (const item of decremented) {
      await supabase
        .from('products')
        .update({ available_stock: item.previousStock })
        .eq('id', item.id)
        .eq('shop_id', shopId);
    }
    if (creditBalanceUpdated && customer) {
      await supabase
        .from('customers')
        .update({ credit_balance: previousCreditBalance })
        .eq('id', customer.id)
        .eq('shop_id', shopId);
    }
    throw err;
  }
}

/**
 * Deletes a recorded sale, restoring inventory stock and reversing customer Khata credit balance if applicable.
 */
export async function deleteSale(
  supabase: SupabaseClient,
  shopId: string,
  saleId: string
): Promise<{ amount: number; description: string }> {
  const { data: existing, error: fetchErr } = await supabase
    .from('sales')
    .select(SALE_SELECT)
    .eq('id', saleId)
    .eq('shop_id', shopId)
    .maybeSingle();

  if (fetchErr) {
    throw new AppError(500, 'Could not load this sale record.');
  }
  if (!existing) {
    throw new AppError(404, 'Sale record not found.');
  }

  const items = Array.isArray(existing.items) ? (existing.items as SaleLineItem[]) : [];
  const totalAmount = roundMoney(Number(existing.total_amount ?? 0));

  // Restore inventory stock
  const qtyByProduct = new Map<string, number>();
  for (const item of items) {
    if (item.product_id && Number(item.quantity) > 0) {
      qtyByProduct.set(
        item.product_id,
        roundStock((qtyByProduct.get(item.product_id) ?? 0) + Number(item.quantity))
      );
    }
  }

  for (const [pid, qty] of qtyByProduct.entries()) {
    const { data: prod } = await supabase
      .from('products')
      .select('id, available_stock')
      .eq('id', pid)
      .eq('shop_id', shopId)
      .maybeSingle();
    if (prod) {
      const nextStock = roundStock(Number(prod.available_stock ?? 0) + qty);
      await supabase
        .from('products')
        .update({ available_stock: nextStock })
        .eq('id', pid)
        .eq('shop_id', shopId);
    }
  }

  // Reverse customer credit_balance if it was a credit sale
  if (existing.payment_method === 'credit' && existing.customer_id) {
    const { data: cust } = await supabase
      .from('customers')
      .select('id, credit_balance')
      .eq('id', existing.customer_id)
      .eq('shop_id', shopId)
      .maybeSingle();
    if (cust) {
      const nextBal = Math.max(0, roundMoney(Number(cust.credit_balance ?? 0) - totalAmount));
      await supabase
        .from('customers')
        .update({ credit_balance: nextBal })
        .eq('id', cust.id)
        .eq('shop_id', shopId);
    }
  }

  await supabase
    .from('transactions')
    .delete()
    .eq('reference_id', saleId)
    .eq('shop_id', shopId);

  const { error: delErr } = await supabase
    .from('sales')
    .delete()
    .eq('id', saleId)
    .eq('shop_id', shopId);

  if (delErr) {
    throw new AppError(500, 'Could not delete this sale right now.');
  }

  const label =
    existing.notes ||
    items
      .slice(0, 2)
      .map((i) => `${i.quantity} ${i.unit} ${i.name}`)
      .join(', ') ||
    'Sale';

  return { amount: totalAmount, description: label };
}

/**
 * Updates an existing sale, accurately recalculating stock deltas, totals, and customer Khata balance.
 */
export async function updateSale(
  supabase: SupabaseClient,
  shopId: string,
  saleId: string,
  body: Record<string, unknown>,
  shopLanguage: 'en' | 'hi' | 'mr'
): Promise<SaleRecord> {
  const { data: existing, error: fetchErr } = await supabase
    .from('sales')
    .select(SALE_SELECT)
    .eq('id', saleId)
    .eq('shop_id', shopId)
    .maybeSingle();

  if (fetchErr) {
    throw new AppError(500, 'Could not load this sale to edit.');
  }
  if (!existing) {
    throw new AppError(404, 'Sale record not found.');
  }

  const oldItems = Array.isArray(existing.items) ? (existing.items as SaleLineItem[]) : [];
  const oldTotal = roundMoney(Number(existing.total_amount ?? 0));
  const oldPaymentMethod = String(existing.payment_method ?? 'cash');
  const oldCustomerId = existing.customer_id ? String(existing.customer_id) : null;

  const oldQtyByProduct = new Map<string, number>();
  for (const item of oldItems) {
    if (item.product_id && Number(item.quantity) > 0) {
      oldQtyByProduct.set(
        item.product_id,
        roundStock((oldQtyByProduct.get(item.product_id) ?? 0) + Number(item.quantity))
      );
    }
  }

  const rawItems = Array.isArray(body.items) ? body.items : oldItems;
  const paymentMethod =
    typeof body.paymentMethod === 'string' && SALE_PAYMENT_METHODS.has(body.paymentMethod)
      ? body.paymentMethod
      : oldPaymentMethod;
  const paymentStatus =
    typeof body.paymentStatus === 'string' && PAYMENT_STATUSES.has(body.paymentStatus)
      ? body.paymentStatus
      : paymentMethod === 'credit'
        ? 'unpaid'
        : 'paid';
  const notes =
    typeof body.notes === 'string'
      ? body.notes.trim().slice(0, 240)
      : String(existing.notes ?? '');

  const customerIdRaw =
    typeof body.customerId === 'string' && body.customerId.trim()
      ? body.customerId.trim()
      : body.customerId === null
        ? null
        : oldCustomerId;
  const customerNameRaw =
    typeof body.customerName === 'string' && body.customerName.trim()
      ? body.customerName.trim()
      : null;

  if (paymentMethod === 'credit' && !customerIdRaw && !customerNameRaw) {
    throw new AppError(400, 'Please specify the customer name for an Udhaar (credit) sale.');
  }

  const { normalizedItems, subtotal, requestedQtyByProduct } = await normalizeSaleLineItems(
    supabase,
    shopId,
    rawItems,
    oldQtyByProduct
  );

  const discount = computeBackendDiscount(subtotal, body);
  if (discount > subtotal) {
    throw new AppError(400, 'Discount cannot be greater than the sale subtotal.');
  }
  const totalAmount = roundMoney(subtotal - discount);
  if (totalAmount <= 0) {
    throw new AppError(400, 'Total sale amount must be greater than ₹0.');
  }

  let newCustomer: CustomerRecord | null = null;
  if (customerNameRaw) {
    newCustomer = await resolveOrCreateCustomer(supabase, shopId, {
      customerName: customerNameRaw,
    });
  } else if (customerIdRaw) {
    newCustomer = await resolveOrCreateCustomer(supabase, shopId, {
      customerId: customerIdRaw,
    });
  }

  // Apply net stock changes across union of old and new productIds
  const allProductIds = new Set<string>([
    ...oldQtyByProduct.keys(),
    ...requestedQtyByProduct.keys(),
  ]);

  for (const pid of allProductIds) {
    const oldQty = oldQtyByProduct.get(pid) ?? 0;
    const newQty = requestedQtyByProduct.get(pid) ?? 0;
    const netDelta = roundStock(oldQty - newQty); // positive = stock increases, negative = stock decreases
    if (netDelta === 0) continue;

    const { data: prod } = await supabase
      .from('products')
      .select('id, name, available_stock, unit')
      .eq('id', pid)
      .eq('shop_id', shopId)
      .maybeSingle();

    if (prod) {
      const nextStock = roundStock(Number(prod.available_stock ?? 0) + netDelta);
      if (nextStock < 0) {
        throw new AppError(
          400,
          `Not enough stock for ${prod.name} to save this edit.`
        );
      }
      await supabase
        .from('products')
        .update({ available_stock: nextStock })
        .eq('id', pid)
        .eq('shop_id', shopId);
    }
  }

  // Reverse old credit balance if old sale was credit
  if (oldPaymentMethod === 'credit' && oldCustomerId) {
    const { data: oldCust } = await supabase
      .from('customers')
      .select('id, credit_balance')
      .eq('id', oldCustomerId)
      .eq('shop_id', shopId)
      .maybeSingle();
    if (oldCust) {
      const reduced = Math.max(0, roundMoney(Number(oldCust.credit_balance ?? 0) - oldTotal));
      await supabase
        .from('customers')
        .update({ credit_balance: reduced })
        .eq('id', oldCust.id)
        .eq('shop_id', shopId);
    }
  }

  // Apply new credit balance if new sale is credit
  if (paymentMethod === 'credit' && newCustomer) {
    const { data: freshCust } = await supabase
      .from('customers')
      .select('id, credit_balance')
      .eq('id', newCustomer.id)
      .eq('shop_id', shopId)
      .maybeSingle();
    if (freshCust) {
      const nextBal = roundMoney(Number(freshCust.credit_balance ?? 0) + totalAmount);
      await supabase
        .from('customers')
        .update({ credit_balance: nextBal })
        .eq('id', freshCust.id)
        .eq('shop_id', shopId);
    }
  }

  const { data: updatedSale, error: updateErr } = await supabase
    .from('sales')
    .update({
      customer_id: newCustomer?.id ?? null,
      items: normalizedItems,
      subtotal,
      discount,
      total_amount: totalAmount,
      payment_method: paymentMethod,
      payment_status: paymentStatus,
      notes: notes || null,
    })
    .eq('id', saleId)
    .eq('shop_id', shopId)
    .select(SALE_SELECT)
    .single();

  if (updateErr || !updatedSale) {
    throw new AppError(500, 'Could not update this sale right now.');
  }

  const itemsSummary = normalizedItems
    .slice(0, 3)
    .map((i) => `${i.quantity} ${i.unit} ${i.name}`)
    .join(', ');
  const summaryNote =
    paymentMethod === 'credit' && newCustomer
      ? `Udhaar (${newCustomer.name}): ${notes || itemsSummary}`
      : notes || itemsSummary;

  const { data: existingTxn } = await supabase
    .from('transactions')
    .select('id')
    .eq('reference_id', saleId)
    .eq('shop_id', shopId)
    .maybeSingle();

  if (existingTxn) {
    await supabase
      .from('transactions')
      .update({
        customer_id: newCustomer?.id ?? null,
        amount: totalAmount,
        payment_method: paymentMethod === 'mixed' ? 'cash' : paymentMethod,
        description: summaryNote.slice(0, 140),
      })
      .eq('id', existingTxn.id)
      .eq('shop_id', shopId);
  } else {
    await supabase.from('transactions').insert({
      shop_id: shopId,
      customer_id: newCustomer?.id ?? null,
      type: 'sale',
      direction: 'in',
      amount: totalAmount,
      payment_method: paymentMethod === 'mixed' ? 'cash' : paymentMethod,
      reference_id: saleId,
      description: summaryNote.slice(0, 140),
      language: shopLanguage,
    });
  }

  return {
    ...(updatedSale as unknown as SaleRecord),
    customer_id: newCustomer?.id ?? null,
    customer_name: newCustomer?.name ?? null,
    customer_phone: newCustomer?.phone ?? null,
    items: normalizedItems,
    subtotal: roundMoney(Number(updatedSale.subtotal)),
    discount: roundMoney(Number(updatedSale.discount)),
    tax_amount: roundMoney(Number(updatedSale.tax_amount)),
    total_amount: roundMoney(Number(updatedSale.total_amount)),
  };
}

export async function listPurchases(
  supabase: SupabaseClient,
  shopId: string
): Promise<PurchaseRecord[]> {
  const { data, error } = await supabase
    .from('purchases')
    .select(
      'id, shop_id, supplier_name, supplier_phone, invoice_number, items, total_amount, payment_method, payment_status, notes, purchase_date, created_at'
    )
    .eq('shop_id', shopId)
    .order('purchase_date', { ascending: false })
    .limit(100);

  if (error) {
    throw new AppError(500, 'Could not load purchase records right now.');
  }

  return (data ?? []).map((row) => ({
    ...(row as unknown as PurchaseRecord),
    items: Array.isArray(row.items) ? (row.items as PurchaseLineItem[]) : [],
    total_amount: roundMoney(Number(row.total_amount ?? 0)),
  }));
}

/**
 * Validates and confirms a purchase:
 * - Increases product available_stock and updates latest purchase_price
 * - Records rows in both `purchases` and `transactions`
 */
export async function createPurchase(
  supabase: SupabaseClient,
  shopId: string,
  body: Record<string, unknown>,
  shopLanguage: 'en' | 'hi' | 'mr'
): Promise<PurchaseRecord> {
  const supplierName =
    typeof body.supplierName === 'string' ? body.supplierName.trim().slice(0, 100) : '';
  if (supplierName.length < 2) {
    throw new AppError(400, 'Please enter the supplier or wholesaler name.');
  }

  const supplierPhone =
    typeof body.supplierPhone === 'string' ? body.supplierPhone.trim().slice(0, 24) : '';
  const invoiceNumber =
    typeof body.invoiceNumber === 'string' ? body.invoiceNumber.trim().slice(0, 50) : '';
  const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 240) : '';
  const auditSource = normalizeAuditSource(body.auditSource ?? body.source);
  const originalTranscript = normalizeOriginalTranscript(body.originalTranscript);

  const paymentMethod =
    typeof body.paymentMethod === 'string' && PURCHASE_PAYMENT_METHODS.has(body.paymentMethod)
      ? body.paymentMethod
      : 'cash';

  const paymentStatus =
    typeof body.paymentStatus === 'string' && PAYMENT_STATUSES.has(body.paymentStatus)
      ? body.paymentStatus
      : paymentMethod === 'credit'
        ? 'unpaid'
        : 'paid';

  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) {
    throw new AppError(400, 'Please add at least one item to log a purchase.');
  }
  if (rawItems.length > 50) {
    throw new AppError(400, 'A single purchase can contain up to 50 line items.');
  }

  const productIds: string[] = [];
  for (const raw of rawItems) {
    const obj = (raw ?? {}) as Record<string, unknown>;
    const pid =
      typeof obj.productId === 'string' && obj.productId.trim()
        ? obj.productId.trim()
        : typeof obj.product_id === 'string' && obj.product_id.trim()
          ? obj.product_id.trim()
          : null;
    if (pid && !productIds.includes(pid)) {
      productIds.push(pid);
    }
  }

  const productMap = new Map<
    string,
    { id: string; name: string; unit: string; purchase_price: number; available_stock: number }
  >();

  if (productIds.length > 0) {
    const { data: dbProducts, error: prodError } = await supabase
      .from('products')
      .select('id, name, unit, purchase_price, available_stock')
      .eq('shop_id', shopId)
      .in('id', productIds);

    if (prodError) {
      throw new AppError(500, 'Could not load products for this purchase.');
    }

    for (const p of dbProducts ?? []) {
      productMap.set(String(p.id), {
        id: String(p.id),
        name: String(p.name),
        unit: String(p.unit),
        purchase_price: roundMoney(Number(p.purchase_price ?? 0)),
        available_stock: roundStock(Number(p.available_stock ?? 0)),
      });
    }

    for (const pid of productIds) {
      if (!productMap.has(pid)) {
        throw new AppError(404, 'One of the selected products was not found in your inventory.');
      }
    }
  }

  const normalizedItems: PurchaseLineItem[] = [];
  const stockIncrements = new Map<string, { qty: number; latestUnitCost: number }>();
  let totalAmount = 0;

  for (const raw of rawItems) {
    const obj = (raw ?? {}) as Record<string, unknown>;
    const productId =
      typeof obj.productId === 'string' && obj.productId.trim()
        ? obj.productId.trim()
        : typeof obj.product_id === 'string' && obj.product_id.trim()
          ? obj.product_id.trim()
          : null;
    const quantity = roundStock(requirePositiveNumber(obj.quantity, 'Quantity'));

    if (productId) {
      const prod = productMap.get(productId)!;
      const rawUnitCost = obj.unitCost ?? obj.unit_cost;
      const unitCost = roundMoney(
        requirePositiveNumber(
          rawUnitCost !== undefined && rawUnitCost !== '' ? rawUnitCost : prod.purchase_price,
          `Purchase price for ${prod.name}`
        )
      );
      const lineTotal = roundMoney(quantity * unitCost);
      totalAmount = roundMoney(totalAmount + lineTotal);

      normalizedItems.push({
        product_id: prod.id,
        name: prod.name,
        quantity,
        unit: prod.unit,
        unit_cost: unitCost,
        line_total: lineTotal,
      });

      const prev = stockIncrements.get(prod.id);
      stockIncrements.set(prod.id, {
        qty: roundStock((prev?.qty ?? 0) + quantity),
        latestUnitCost: unitCost,
      });
    } else {
      const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 100) : '';
      if (name.length < 2) {
        throw new AppError(400, 'Please enter an item name or pick a product from inventory.');
      }
      const unit =
        typeof obj.unit === 'string' && obj.unit.trim() ? obj.unit.trim().slice(0, 20) : 'pcs';
      const rawUnitCost = obj.unitCost ?? obj.unit_cost;
      const unitCost = roundMoney(
        requirePositiveNumber(rawUnitCost, `Purchase price for ${name}`)
      );
      const lineTotal = roundMoney(quantity * unitCost);
      totalAmount = roundMoney(totalAmount + lineTotal);

      normalizedItems.push({
        product_id: null,
        name,
        quantity,
        unit,
        unit_cost: unitCost,
        line_total: lineTotal,
      });
    }
  }

  if (totalAmount <= 0) {
    throw new AppError(400, 'Total purchase amount must be greater than ₹0.');
  }

  const incremented: { id: string; previousStock: number; previousPrice: number }[] = [];

  try {
    for (const [pid, delta] of stockIncrements.entries()) {
      const prod = productMap.get(pid)!;
      const nextStock = roundStock(prod.available_stock + delta.qty);

      const { error: incError } = await supabase
        .from('products')
        .update({
          available_stock: nextStock,
          purchase_price: delta.latestUnitCost,
        })
        .eq('id', pid)
        .eq('shop_id', shopId);

      if (incError) {
        throw new AppError(500, `Could not update stock for ${prod.name}.`);
      }

      incremented.push({
        id: pid,
        previousStock: prod.available_stock,
        previousPrice: prod.purchase_price,
      });
    }

    const { data: purchaseRow, error: purchaseError } = await supabase
      .from('purchases')
      .insert({
        shop_id: shopId,
        supplier_name: supplierName,
        supplier_phone: supplierPhone || null,
        invoice_number: invoiceNumber || null,
        items: normalizedItems,
        total_amount: totalAmount,
        payment_method: paymentMethod,
        payment_status: paymentStatus,
        notes: notes || null,
      })
      .select(
        'id, shop_id, supplier_name, supplier_phone, invoice_number, items, total_amount, payment_method, payment_status, notes, purchase_date, created_at'
      )
      .single();

    if (purchaseError || !purchaseRow) {
      throw new AppError(500, 'Could not save this purchase right now. Please try again.');
    }

    await insertAuditTransaction(supabase, {
      shop_id: shopId,
      type: 'purchase',
      direction: 'out',
      amount: totalAmount,
      payment_method: paymentMethod,
      reference_id: purchaseRow.id,
      description: `Restock from ${supplierName}`.slice(0, 140),
      language: shopLanguage,
      source: auditSource,
      original_transcript: originalTranscript,
      voice_started_at: normalizeVoiceStartedAt(body.voiceStartedAt),
      voice_duration_ms: normalizeVoiceDurationMs(body.voiceDurationMs),
    });

    return {
      ...(purchaseRow as unknown as PurchaseRecord),
      items: normalizedItems,
      total_amount: roundMoney(Number(purchaseRow.total_amount)),
    };
  } catch (err) {
    for (const item of incremented) {
      await supabase
        .from('products')
        .update({
          available_stock: item.previousStock,
          purchase_price: item.previousPrice,
        })
        .eq('id', item.id)
        .eq('shop_id', shopId);
    }
    throw err;
  }
}

export async function deletePurchase(
  supabase: SupabaseClient,
  shopId: string,
  purchaseId: string
): Promise<{ amount: number; description: string }> {
  const { data: existing, error: fetchErr } = await supabase
    .from('purchases')
    .select('id, supplier_name, items, total_amount')
    .eq('id', purchaseId)
    .eq('shop_id', shopId)
    .maybeSingle();

  if (fetchErr) {
    throw new AppError(500, 'Could not load this purchase record.');
  }
  if (!existing) {
    throw new AppError(404, 'Purchase record not found.');
  }

  const items = Array.isArray(existing.items) ? (existing.items as PurchaseLineItem[]) : [];
  const qtyByProduct = new Map<string, number>();
  for (const item of items) {
    if (item.product_id && Number(item.quantity) > 0) {
      qtyByProduct.set(
        item.product_id,
        roundStock((qtyByProduct.get(item.product_id) ?? 0) + Number(item.quantity))
      );
    }
  }

  // Validate reversing stock will not drop below 0
  const updates: { id: string; nextStock: number }[] = [];
  for (const [pid, qty] of qtyByProduct.entries()) {
    const { data: prod } = await supabase
      .from('products')
      .select('id, name, available_stock, unit')
      .eq('id', pid)
      .eq('shop_id', shopId)
      .maybeSingle();
    if (prod) {
      const nextStock = roundStock(Number(prod.available_stock ?? 0) - qty);
      if (nextStock < 0) {
        throw new AppError(
          400,
          `Cannot delete this purchase because ${prod.name} only has ${prod.available_stock} ${prod.unit} left in stock (some of it was already sold).`
        );
      }
      updates.push({ id: pid, nextStock });
    }
  }

  for (const u of updates) {
    await supabase
      .from('products')
      .update({ available_stock: u.nextStock })
      .eq('id', u.id)
      .eq('shop_id', shopId);
  }

  await supabase
    .from('transactions')
    .delete()
    .eq('reference_id', purchaseId)
    .eq('shop_id', shopId);

  const { error: delErr } = await supabase
    .from('purchases')
    .delete()
    .eq('id', purchaseId)
    .eq('shop_id', shopId);

  if (delErr) {
    throw new AppError(500, 'Could not delete this purchase right now.');
  }

  return {
    amount: roundMoney(Number(existing.total_amount ?? 0)),
    description: `Restock from ${String(existing.supplier_name ?? 'Supplier')}`,
  };
}

export async function updatePurchase(
  supabase: SupabaseClient,
  shopId: string,
  purchaseId: string,
  body: Record<string, unknown>,
  shopLanguage: 'en' | 'hi' | 'mr'
): Promise<PurchaseRecord> {
  const { data: existing, error: fetchErr } = await supabase
    .from('purchases')
    .select(
      'id, shop_id, supplier_name, supplier_phone, invoice_number, items, total_amount, payment_method, payment_status, notes, purchase_date, created_at'
    )
    .eq('id', purchaseId)
    .eq('shop_id', shopId)
    .maybeSingle();

  if (fetchErr) {
    throw new AppError(500, 'Could not load this purchase to edit.');
  }
  if (!existing) {
    throw new AppError(404, 'Purchase record not found.');
  }

  const oldItems = Array.isArray(existing.items) ? (existing.items as PurchaseLineItem[]) : [];
  const oldQtyByProduct = new Map<string, number>();
  for (const item of oldItems) {
    if (item.product_id && Number(item.quantity) > 0) {
      oldQtyByProduct.set(
        item.product_id,
        roundStock((oldQtyByProduct.get(item.product_id) ?? 0) + Number(item.quantity))
      );
    }
  }

  const supplierName =
    typeof body.supplierName === 'string' && body.supplierName.trim().length >= 2
      ? body.supplierName.trim().slice(0, 100)
      : String(existing.supplier_name ?? 'Supplier');
  const supplierPhone =
    typeof body.supplierPhone === 'string'
      ? body.supplierPhone.trim().slice(0, 24)
      : String(existing.supplier_phone ?? '');
  const invoiceNumber =
    typeof body.invoiceNumber === 'string'
      ? body.invoiceNumber.trim().slice(0, 50)
      : String(existing.invoice_number ?? '');
  const notes =
    typeof body.notes === 'string' ? body.notes.trim().slice(0, 240) : String(existing.notes ?? '');
  const paymentMethod =
    typeof body.paymentMethod === 'string' && PURCHASE_PAYMENT_METHODS.has(body.paymentMethod)
      ? body.paymentMethod
      : String(existing.payment_method ?? 'cash');
  const paymentStatus =
    typeof body.paymentStatus === 'string' && PAYMENT_STATUSES.has(body.paymentStatus)
      ? body.paymentStatus
      : paymentMethod === 'credit'
        ? 'unpaid'
        : 'paid';

  const rawItems = Array.isArray(body.items) ? body.items : oldItems;
  if (rawItems.length === 0) {
    throw new AppError(400, 'A purchase must have at least one item.');
  }

  const normalizedItems: PurchaseLineItem[] = [];
  const newQtyByProduct = new Map<string, { qty: number; unitCost: number }>();
  let totalAmount = 0;

  for (const raw of rawItems) {
    const obj = (raw ?? {}) as Record<string, unknown>;
    const productId =
      typeof obj.productId === 'string' && obj.productId.trim()
        ? obj.productId.trim()
        : typeof obj.product_id === 'string' && obj.product_id.trim()
          ? obj.product_id.trim()
          : null;
    const quantity = roundStock(requirePositiveNumber(obj.quantity, 'Quantity'));
    const unitCost = roundMoney(requirePositiveNumber(obj.unitCost ?? obj.unit_cost, 'Unit cost'));
    const lineTotal = roundMoney(quantity * unitCost);
    totalAmount = roundMoney(totalAmount + lineTotal);

    const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 100) : 'Item';
    const unit = typeof obj.unit === 'string' && obj.unit.trim() ? obj.unit.trim().slice(0, 20) : 'pcs';

    normalizedItems.push({
      product_id: productId,
      name,
      quantity,
      unit,
      unit_cost: unitCost,
      line_total: lineTotal,
    });

    if (productId) {
      const prev = newQtyByProduct.get(productId);
      newQtyByProduct.set(productId, {
        qty: roundStock((prev?.qty ?? 0) + quantity),
        unitCost,
      });
    }
  }

  const allPids = new Set<string>([...oldQtyByProduct.keys(), ...newQtyByProduct.keys()]);
  const stockUpdates: { id: string; nextStock: number; unitCost?: number }[] = [];

  for (const pid of allPids) {
    const oldQty = oldQtyByProduct.get(pid) ?? 0;
    const newEntry = newQtyByProduct.get(pid);
    const newQty = newEntry?.qty ?? 0;
    const delta = roundStock(newQty - oldQty);
    if (delta === 0 && !newEntry) continue;

    const { data: prod } = await supabase
      .from('products')
      .select('id, name, available_stock, unit')
      .eq('id', pid)
      .eq('shop_id', shopId)
      .maybeSingle();

    if (prod) {
      const nextStock = roundStock(Number(prod.available_stock ?? 0) + delta);
      if (nextStock < 0) {
        throw new AppError(
          400,
          `Cannot reduce quantity for ${prod.name} because it would push stock below 0.`
        );
      }
      stockUpdates.push({ id: pid, nextStock, unitCost: newEntry?.unitCost });
    }
  }

  for (const u of stockUpdates) {
    await supabase
      .from('products')
      .update({
        available_stock: u.nextStock,
        ...(u.unitCost !== undefined ? { purchase_price: u.unitCost } : {}),
      })
      .eq('id', u.id)
      .eq('shop_id', shopId);
  }

  const { data: updated, error: updateErr } = await supabase
    .from('purchases')
    .update({
      supplier_name: supplierName,
      supplier_phone: supplierPhone || null,
      invoice_number: invoiceNumber || null,
      items: normalizedItems,
      total_amount: totalAmount,
      payment_method: paymentMethod,
      payment_status: paymentStatus,
      notes: notes || null,
    })
    .eq('id', purchaseId)
    .eq('shop_id', shopId)
    .select(
      'id, shop_id, supplier_name, supplier_phone, invoice_number, items, total_amount, payment_method, payment_status, notes, purchase_date, created_at'
    )
    .single();

  if (updateErr || !updated) {
    throw new AppError(500, 'Could not update this purchase right now.');
  }

  const { data: existingTxn } = await supabase
    .from('transactions')
    .select('id')
    .eq('reference_id', purchaseId)
    .eq('shop_id', shopId)
    .maybeSingle();

  if (existingTxn) {
    await supabase
      .from('transactions')
      .update({
        amount: totalAmount,
        payment_method: paymentMethod,
        description: `Restock from ${supplierName}`.slice(0, 140),
      })
      .eq('id', existingTxn.id)
      .eq('shop_id', shopId);
  } else {
    await supabase.from('transactions').insert({
      shop_id: shopId,
      type: 'purchase',
      direction: 'out',
      amount: totalAmount,
      payment_method: paymentMethod,
      reference_id: purchaseId,
      description: `Restock from ${supplierName}`.slice(0, 140),
      language: shopLanguage,
    });
  }

  return {
    ...(updated as unknown as PurchaseRecord),
    items: normalizedItems,
    total_amount: roundMoney(Number(updated.total_amount)),
  };
}

export async function listExpenses(
  supabase: SupabaseClient,
  shopId: string
): Promise<ExpenseRecord[]> {
  const { data, error } = await supabase
    .from('expenses')
    .select('id, shop_id, category, description, amount, payment_method, expense_date, created_at')
    .eq('shop_id', shopId)
    .order('expense_date', { ascending: false })
    .limit(100);

  if (error) {
    throw new AppError(500, 'Could not load expense records right now.');
  }

  return (data ?? []).map((row) => ({
    ...(row as unknown as ExpenseRecord),
    amount: roundMoney(Number(row.amount ?? 0)),
  }));
}

export async function createExpense(
  supabase: SupabaseClient,
  shopId: string,
  body: Record<string, unknown>,
  shopLanguage: 'en' | 'hi' | 'mr'
): Promise<ExpenseRecord> {
  const category =
    typeof body.category === 'string' ? body.category.trim().slice(0, 60) : '';
  if (category.length < 2) {
    throw new AppError(400, 'Please choose or enter an expense category.');
  }

  const description =
    typeof body.description === 'string' ? body.description.trim().slice(0, 160) : '';
  if (description.length < 2) {
    throw new AppError(400, 'Please add a short note describing this expense.');
  }

  const amount = roundMoney(requirePositiveNumber(body.amount, 'Expense amount'));

  const paymentMethod =
    typeof body.paymentMethod === 'string' && EXPENSE_PAYMENT_METHODS.has(body.paymentMethod)
      ? body.paymentMethod
      : 'cash';

  const { data: expenseRow, error: expenseError } = await supabase
    .from('expenses')
    .insert({
      shop_id: shopId,
      category,
      description,
      amount,
      payment_method: paymentMethod,
    })
    .select('id, shop_id, category, description, amount, payment_method, expense_date, created_at')
    .single();

  if (expenseError || !expenseRow) {
    throw new AppError(500, 'Could not save this expense right now. Please try again.');
  }

  const auditSource = normalizeAuditSource(body.auditSource ?? body.source);
  const originalTranscript = normalizeOriginalTranscript(body.originalTranscript);

  await insertAuditTransaction(supabase, {
    shop_id: shopId,
    type: 'expense',
    direction: 'out',
    amount,
    payment_method: paymentMethod,
    reference_id: expenseRow.id,
    description: `${category}: ${description}`.slice(0, 140),
    language: shopLanguage,
    source: auditSource,
    original_transcript: originalTranscript,
    voice_started_at: normalizeVoiceStartedAt(body.voiceStartedAt),
    voice_duration_ms: normalizeVoiceDurationMs(body.voiceDurationMs),
  });

  return {
    ...(expenseRow as unknown as ExpenseRecord),
    amount: roundMoney(Number(expenseRow.amount)),
  };
}

export async function updateExpense(
  supabase: SupabaseClient,
  shopId: string,
  expenseId: string,
  body: Record<string, unknown>,
  shopLanguage: 'en' | 'hi' | 'mr'
): Promise<ExpenseRecord> {
  const { data: existing, error: fetchErr } = await supabase
    .from('expenses')
    .select('id, category, description, amount, payment_method')
    .eq('id', expenseId)
    .eq('shop_id', shopId)
    .maybeSingle();

  if (fetchErr) {
    throw new AppError(500, 'Could not load this expense to edit.');
  }
  if (!existing) {
    throw new AppError(404, 'Expense record not found.');
  }

  const category =
    typeof body.category === 'string' && body.category.trim().length >= 2
      ? body.category.trim().slice(0, 60)
      : String(existing.category);
  const description =
    typeof body.description === 'string' && body.description.trim().length >= 2
      ? body.description.trim().slice(0, 160)
      : String(existing.description);
  const amount =
    body.amount !== undefined && body.amount !== ''
      ? roundMoney(requirePositiveNumber(body.amount, 'Expense amount'))
      : roundMoney(Number(existing.amount));
  const paymentMethod =
    typeof body.paymentMethod === 'string' && EXPENSE_PAYMENT_METHODS.has(body.paymentMethod)
      ? body.paymentMethod
      : String(existing.payment_method ?? 'cash');

  const { data: updated, error: updErr } = await supabase
    .from('expenses')
    .update({
      category,
      description,
      amount,
      payment_method: paymentMethod,
    })
    .eq('id', expenseId)
    .eq('shop_id', shopId)
    .select('id, shop_id, category, description, amount, payment_method, expense_date, created_at')
    .single();

  if (updErr || !updated) {
    throw new AppError(500, 'Could not update this expense right now.');
  }

  const { data: existingTxn } = await supabase
    .from('transactions')
    .select('id')
    .eq('reference_id', expenseId)
    .eq('shop_id', shopId)
    .maybeSingle();

  if (existingTxn) {
    await supabase
      .from('transactions')
      .update({
        amount,
        payment_method: paymentMethod,
        description: `${category}: ${description}`.slice(0, 140),
      })
      .eq('id', existingTxn.id)
      .eq('shop_id', shopId);
  } else {
    await supabase.from('transactions').insert({
      shop_id: shopId,
      type: 'expense',
      direction: 'out',
      amount,
      payment_method: paymentMethod,
      reference_id: expenseId,
      description: `${category}: ${description}`.slice(0, 140),
      language: shopLanguage,
    });
  }

  return {
    ...(updated as unknown as ExpenseRecord),
    amount: roundMoney(Number(updated.amount)),
  };
}

export async function deleteExpense(
  supabase: SupabaseClient,
  shopId: string,
  expenseId: string
): Promise<{ amount: number; description: string }> {
  const { data: existing, error: fetchErr } = await supabase
    .from('expenses')
    .select('id, category, description, amount')
    .eq('id', expenseId)
    .eq('shop_id', shopId)
    .maybeSingle();

  if (fetchErr) {
    throw new AppError(500, 'Could not load this expense record.');
  }
  if (!existing) {
    throw new AppError(404, 'Expense record not found.');
  }

  await supabase
    .from('transactions')
    .delete()
    .eq('reference_id', expenseId)
    .eq('shop_id', shopId);

  const { error: delErr } = await supabase
    .from('expenses')
    .delete()
    .eq('id', expenseId)
    .eq('shop_id', shopId);

  if (delErr) {
    throw new AppError(500, 'Could not delete this expense right now.');
  }

  return {
    amount: roundMoney(Number(existing.amount ?? 0)),
    description: `${String(existing.category)}: ${String(existing.description)}`,
  };
}

/**
 * Undoes the most recently recorded shop transaction, accurately reversing stock and Khata balances.
 */
export async function undoLastTransaction(
  supabase: SupabaseClient,
  shopId: string
): Promise<UndoTransactionResult> {
  const { data: latest, error } = await supabase
    .from('transactions')
    .select('id, type, amount, description, reference_id, occurred_at')
    .eq('shop_id', shopId)
    .order('occurred_at', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new AppError(500, 'Could not look up your latest transaction.');
  }
  if (!latest) {
    throw new AppError(404, 'There are no recent entries to undo.');
  }

  const txnType = String(latest.type ?? 'adjustment');
  const refId = latest.reference_id ? String(latest.reference_id) : null;
  const amount = roundMoney(Number(latest.amount ?? 0));
  const description = String(latest.description ?? 'Transaction');

  if (txnType === 'sale' && refId) {
    const res = await deleteSale(supabase, shopId, refId);
    return {
      undoneType: 'sale',
      amount: res.amount,
      description: res.description,
      message: `Undid last sale (₹${res.amount}) and restored stock & balances.`,
    };
  }

  if (txnType === 'purchase' && refId) {
    const res = await deletePurchase(supabase, shopId, refId);
    return {
      undoneType: 'purchase',
      amount: res.amount,
      description: res.description,
      message: `Undid last purchase (₹${res.amount}) and reversed stock update.`,
    };
  }

  if (txnType === 'expense' && refId) {
    const res = await deleteExpense(supabase, shopId, refId);
    return {
      undoneType: 'expense',
      amount: res.amount,
      description: res.description,
      message: `Undid last expense (₹${res.amount}).`,
    };
  }

  if (txnType === 'credit_payment') {
    const res = await deleteCreditPayment(supabase, shopId, String(latest.id));
    return {
      undoneType: 'credit_payment',
      amount: res.amount,
      description: `Udhaar payment from ${res.customerName}`,
      message: `Undid ₹${res.amount} payment from ${res.customerName} and restored their Khata balance.`,
    };
  }

  await supabase
    .from('transactions')
    .delete()
    .eq('id', latest.id)
    .eq('shop_id', shopId);

  return {
    undoneType: txnType,
    amount,
    description,
    message: `Undid last entry (₹${amount}).`,
  };
}

/**
 * Undoes a specific transaction by its audit log ID, reversing stock and Khata balances cleanly.
 */
export async function undoTransactionById(
  supabase: SupabaseClient,
  shopId: string,
  transactionId: string
): Promise<UndoTransactionResult> {
  if (!transactionId || transactionId.length < 8) {
    throw new AppError(400, 'Invalid transaction identifier.');
  }

  const { data: target, error } = await supabase
    .from('transactions')
    .select('id, type, amount, description, reference_id')
    .eq('id', transactionId)
    .eq('shop_id', shopId)
    .maybeSingle();

  if (error) {
    throw new AppError(500, 'Could not load this transaction entry.');
  }
  if (!target) {
    throw new AppError(404, 'Transaction entry not found.');
  }

  const txnType = String(target.type ?? 'adjustment');
  const refId = target.reference_id ? String(target.reference_id) : null;
  const amount = roundMoney(Number(target.amount ?? 0));
  const description = String(target.description ?? 'Transaction');

  if (txnType === 'sale' && refId) {
    const res = await deleteSale(supabase, shopId, refId);
    return {
      undoneType: 'sale',
      amount: res.amount,
      description: res.description,
      message: `Undid sale (₹${res.amount}) and restored stock & balances.`,
    };
  }

  if (txnType === 'purchase' && refId) {
    const res = await deletePurchase(supabase, shopId, refId);
    return {
      undoneType: 'purchase',
      amount: res.amount,
      description: res.description,
      message: `Undid purchase (₹${res.amount}) and reversed stock update.`,
    };
  }

  if (txnType === 'expense' && refId) {
    const res = await deleteExpense(supabase, shopId, refId);
    return {
      undoneType: 'expense',
      amount: res.amount,
      description: res.description,
      message: `Undid expense (₹${res.amount}).`,
    };
  }

  if (txnType === 'credit_payment') {
    const res = await deleteCreditPayment(supabase, shopId, String(target.id));
    return {
      undoneType: 'credit_payment',
      amount: res.amount,
      description: `Udhaar payment from ${res.customerName}`,
      message: `Undid ₹${res.amount} payment from ${res.customerName} and restored their Khata balance.`,
    };
  }

  await supabase
    .from('transactions')
    .delete()
    .eq('id', target.id)
    .eq('shop_id', shopId);

  return {
    undoneType: txnType,
    amount,
    description,
    message: `Undid entry (₹${amount}).`,
  };
}

/**
 * Returns the full transaction audit history for a shop, including source (voice/typed/manual),
 * original transcript, timestamp, and linked sale/purchase/expense payloads for editing.
 */
export async function listTransactionHistory(
  supabase: SupabaseClient,
  shopId: string,
  filters?: { source?: string; type?: string; limit?: number }
): Promise<TransactionHistoryResponse> {
  const limit = Math.min(Math.max(Number(filters?.limit ?? 120), 1), 200);

  let hasAuditColumns = true;
  let txnQuery = await supabase
    .from('transactions')
    .select(
      'id, customer_id, type, direction, amount, payment_method, reference_id, description, source, original_transcript, occurred_at, created_at'
    )
    .eq('shop_id', shopId)
    .order('occurred_at', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit);

  if (isMissingAuditColumnError(txnQuery.error)) {
    hasAuditColumns = false;
    txnQuery = (await supabase
      .from('transactions')
      .select(
        'id, customer_id, type, direction, amount, payment_method, reference_id, description, occurred_at, created_at'
      )
      .eq('shop_id', shopId)
      .order('occurred_at', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(limit)) as typeof txnQuery;
  }

  if (txnQuery.error) {
    throw new AppError(500, 'Could not load transaction history right now.');
  }

  const rows = (txnQuery.data ?? []) as Array<Record<string, unknown>>;

  const saleIds: string[] = [];
  const purchaseIds: string[] = [];
  const expenseIds: string[] = [];
  const customerIds = new Set<string>();

  for (const row of rows) {
    const refId = typeof row.reference_id === 'string' ? row.reference_id : null;
    const type = String(row.type ?? '');
    if (refId) {
      if (type === 'sale') saleIds.push(refId);
      else if (type === 'purchase') purchaseIds.push(refId);
      else if (type === 'expense') expenseIds.push(refId);
    }
    if (typeof row.customer_id === 'string' && row.customer_id) {
      customerIds.add(row.customer_id);
    }
  }

  const [salesRes, purchasesRes, expensesRes, customersRes] = await Promise.all([
    saleIds.length > 0
      ? supabase.from('sales').select(SALE_SELECT).eq('shop_id', shopId).in('id', saleIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    purchaseIds.length > 0
      ? supabase
          .from('purchases')
          .select(
            'id, shop_id, supplier_name, supplier_phone, invoice_number, items, total_amount, payment_method, payment_status, notes, purchase_date, created_at'
          )
          .eq('shop_id', shopId)
          .in('id', purchaseIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    expenseIds.length > 0
      ? supabase
          .from('expenses')
          .select('id, shop_id, category, description, amount, payment_method, expense_date, created_at')
          .eq('shop_id', shopId)
          .in('id', expenseIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    customerIds.size > 0
      ? supabase
          .from('customers')
          .select('id, name, phone')
          .eq('shop_id', shopId)
          .in('id', Array.from(customerIds))
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
  ]);

  const customerMap = new Map<string, { name: string; phone: string | null }>();
  for (const c of (customersRes.data ?? []) as Array<Record<string, unknown>>) {
    customerMap.set(String(c.id), {
      name: String(c.name ?? ''),
      phone: typeof c.phone === 'string' && c.phone.trim() ? c.phone.trim() : null,
    });
  }

  const salesMap = new Map<string, SaleRecord>();
  for (const s of (salesRes.data ?? []) as Array<Record<string, unknown>>) {
    const cid = s.customer_id ? String(s.customer_id) : null;
    const cust = cid ? customerMap.get(cid) : undefined;
    salesMap.set(String(s.id), {
      ...(s as unknown as SaleRecord),
      customer_id: cid,
      customer_name: cust?.name ?? null,
      customer_phone: cust?.phone ?? null,
      items: Array.isArray(s.items) ? (s.items as SaleLineItem[]) : [],
      subtotal: roundMoney(Number(s.subtotal ?? 0)),
      discount: roundMoney(Number(s.discount ?? 0)),
      tax_amount: roundMoney(Number(s.tax_amount ?? 0)),
      total_amount: roundMoney(Number(s.total_amount ?? 0)),
    });
  }

  const purchasesMap = new Map<string, PurchaseRecord>();
  for (const p of (purchasesRes.data ?? []) as Array<Record<string, unknown>>) {
    purchasesMap.set(String(p.id), {
      ...(p as unknown as PurchaseRecord),
      items: Array.isArray(p.items) ? (p.items as PurchaseLineItem[]) : [],
      total_amount: roundMoney(Number(p.total_amount ?? 0)),
    });
  }

  const expensesMap = new Map<string, ExpenseRecord>();
  for (const e of (expensesRes.data ?? []) as Array<Record<string, unknown>>) {
    expensesMap.set(String(e.id), {
      ...(e as unknown as ExpenseRecord),
      amount: roundMoney(Number(e.amount ?? 0)),
    });
  }

  const allItems: AuditHistoryItem[] = rows.map((row) => {
    const rawType = String(row.type ?? 'adjustment');
    const type: AuditHistoryItem['type'] =
      rawType === 'sale' ||
      rawType === 'purchase' ||
      rawType === 'expense' ||
      rawType === 'credit_payment'
        ? rawType
        : 'adjustment';
    const refId = typeof row.reference_id === 'string' ? row.reference_id : null;
    const editableSale = type === 'sale' && refId ? (salesMap.get(refId) ?? null) : null;
    const editablePurchase = type === 'purchase' && refId ? (purchasesMap.get(refId) ?? null) : null;
    const editableExpense = type === 'expense' && refId ? (expensesMap.get(refId) ?? null) : null;

    const rawDesc = String(row.description ?? '');
    const parsedFallback = parseFallbackAuditFromDescription(rawDesc);

    let source: AuditSource = 'manual';
    if (hasAuditColumns && typeof row.source === 'string') {
      source = normalizeAuditSource(row.source);
    } else if (parsedFallback.inferredSource) {
      source = parsedFallback.inferredSource;
    } else if (editableSale?.source === 'voice') {
      source = 'voice';
    }

    let originalTranscript: string | null =
      hasAuditColumns && typeof row.original_transcript === 'string' && row.original_transcript.trim()
        ? row.original_transcript.trim()
        : parsedFallback.inferredTranscript;

    if (!originalTranscript && editableSale?.notes) {
      const m = editableSale.notes.match(/^Voice:\s*(.+)$/i);
      if (m) {
        originalTranscript = m[1].trim();
        if (source === 'manual') source = 'voice';
      }
    }

    const cid = typeof row.customer_id === 'string' ? row.customer_id : null;
    const customerName = cid ? (customerMap.get(cid)?.name ?? null) : null;

    return {
      id: String(row.id),
      reference_id: refId,
      type,
      direction: row.direction === 'in' ? 'in' : 'out',
      amount: roundMoney(Number(row.amount ?? 0)),
      payment_method: String(row.payment_method ?? 'cash'),
      description: parsedFallback.cleanDescription || rawDesc,
      source,
      original_transcript: originalTranscript,
      occurred_at: String(row.occurred_at ?? row.created_at ?? ''),
      created_at: String(row.created_at ?? row.occurred_at ?? ''),
      customer_name: customerName,
      canEdit: Boolean(editableSale || editablePurchase || editableExpense),
      canUndo:
        type === 'credit_payment' ||
        Boolean(editableSale || editablePurchase || editableExpense),
      editableSale,
      editablePurchase,
      editableExpense,
    };
  });

  const counts = {
    all: allItems.length,
    voice: allItems.filter((i) => i.source === 'voice').length,
    typed: allItems.filter((i) => i.source === 'typed').length,
    manual: allItems.filter((i) => i.source === 'manual').length,
  };

  const sourceFilter = (filters?.source ?? 'all').trim().toLowerCase();
  const typeFilter = (filters?.type ?? 'all').trim().toLowerCase();

  const filtered = allItems.filter((item) => {
    if (sourceFilter && sourceFilter !== 'all' && item.source !== sourceFilter) {
      return false;
    }
    if (typeFilter && typeFilter !== 'all' && item.type !== typeFilter) {
      return false;
    }
    return true;
  });

  return { items: filtered, counts };
}
