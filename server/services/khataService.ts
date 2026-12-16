import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, roundMoney } from './shopHelper.ts';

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

const CUSTOMER_SELECT =
  'id, shop_id, name, phone, address, credit_balance, notes, created_at, updated_at';

const PAYMENT_METHODS = new Set(['cash', 'upi', 'card', 'bank_transfer']);

function normalizeCustomer(row: Record<string, unknown>): CustomerRecord {
  return {
    id: String(row.id),
    shop_id: String(row.shop_id),
    name: String(row.name ?? ''),
    phone: typeof row.phone === 'string' && row.phone.trim() ? row.phone.trim() : null,
    address: typeof row.address === 'string' && row.address.trim() ? row.address.trim() : null,
    credit_balance: roundMoney(Number(row.credit_balance ?? 0)),
    notes: typeof row.notes === 'string' && row.notes.trim() ? row.notes.trim() : null,
    created_at: String(row.created_at ?? ''),
    updated_at: String(row.updated_at ?? ''),
  };
}

/**
 * Lists all customers for a shop and computes total money to collect strictly on the backend.
 */
export async function listKhataCustomers(
  supabase: SupabaseClient,
  shopId: string
): Promise<KhataListResponse> {
  const { data, error } = await supabase
    .from('customers')
    .select(CUSTOMER_SELECT)
    .eq('shop_id', shopId)
    .order('credit_balance', { ascending: false })
    .order('name', { ascending: true })
    .limit(500);

  if (error) {
    if (error.code === '42P01') {
      throw new AppError(
        503,
        'Database tables are missing. Please run supabase/schema.sql in Supabase SQL Editor.'
      );
    }
    throw new AppError(500, 'Could not load your Khata ledger right now.');
  }

  const customers = (data ?? []).map((row) =>
    normalizeCustomer(row as Record<string, unknown>)
  );

  let totalToCollect = 0;
  let customersWithDueCount = 0;

  for (const c of customers) {
    if (c.credit_balance > 0) {
      totalToCollect = roundMoney(totalToCollect + c.credit_balance);
      customersWithDueCount += 1;
    }
  }

  return {
    customers,
    totalToCollect,
    customersWithDueCount,
    totalCustomersCount: customers.length,
  };
}

/**
 * Finds an existing customer by id or case-insensitive name within the user's shop,
 * or creates a new customer record cleanly if not found.
 */
export async function resolveOrCreateCustomer(
  supabase: SupabaseClient,
  shopId: string,
  params: {
    customerId?: string | null;
    customerName?: string | null;
    phone?: string | null;
  }
): Promise<CustomerRecord> {
  if (params.customerId && params.customerId.trim()) {
    const { data, error } = await supabase
      .from('customers')
      .select(CUSTOMER_SELECT)
      .eq('id', params.customerId.trim())
      .eq('shop_id', shopId)
      .maybeSingle();

    if (error) {
      throw new AppError(500, 'Could not verify customer details.');
    }
    if (!data) {
      throw new AppError(404, 'Selected customer was not found in your Khata.');
    }
    return normalizeCustomer(data as Record<string, unknown>);
  }

  const cleanName = typeof params.customerName === 'string' ? params.customerName.trim().slice(0, 80) : '';
  if (cleanName.length < 2) {
    throw new AppError(400, 'Please enter a customer name (at least 2 characters).');
  }

  // Case-insensitive lookup in the shop's customers
  const { data: existingList, error: lookupError } = await supabase
    .from('customers')
    .select(CUSTOMER_SELECT)
    .eq('shop_id', shopId)
    .ilike('name', cleanName)
    .limit(1);

  if (lookupError) {
    throw new AppError(500, 'Could not search your Khata customers.');
  }

  if (existingList && existingList.length > 0) {
    return normalizeCustomer(existingList[0] as Record<string, unknown>);
  }

  const cleanPhone =
    typeof params.phone === 'string' && params.phone.trim()
      ? params.phone.trim().slice(0, 24)
      : null;

  const { data: created, error: createError } = await supabase
    .from('customers')
    .insert({
      shop_id: shopId,
      name: cleanName,
      phone: cleanPhone,
      credit_balance: 0,
    })
    .select(CUSTOMER_SELECT)
    .single();

  if (createError || !created) {
    throw new AppError(500, 'Could not add this customer to your Khata.');
  }

  return normalizeCustomer(created as Record<string, unknown>);
}

export async function createKhataCustomer(
  supabase: SupabaseClient,
  shopId: string,
  body: Record<string, unknown>
): Promise<CustomerRecord> {
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
  if (name.length < 2) {
    throw new AppError(400, 'Please enter a customer name (at least 2 characters).');
  }

  const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 24) : '';
  const address = typeof body.address === 'string' ? body.address.trim().slice(0, 160) : '';
  const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 200) : '';

  const openingBalance =
    body.openingBalance !== undefined && body.openingBalance !== ''
      ? roundMoney(Number(body.openingBalance))
      : 0;

  if (!Number.isFinite(openingBalance) || openingBalance < 0 || openingBalance > 10_000_000) {
    throw new AppError(400, 'Opening balance must be 0 or greater.');
  }

  const { data: dup } = await supabase
    .from('customers')
    .select('id')
    .eq('shop_id', shopId)
    .ilike('name', name)
    .limit(1);

  if (dup && dup.length > 0) {
    throw new AppError(409, `A customer named "${name}" is already in your Khata.`);
  }

  const { data, error } = await supabase
    .from('customers')
    .insert({
      shop_id: shopId,
      name,
      phone: phone || null,
      address: address || null,
      notes: notes || null,
      credit_balance: openingBalance,
    })
    .select(CUSTOMER_SELECT)
    .single();

  if (error || !data) {
    throw new AppError(500, 'Could not save this customer right now.');
  }

  return normalizeCustomer(data as Record<string, unknown>);
}

export async function getCustomerHistory(
  supabase: SupabaseClient,
  shopId: string,
  customerId: string
): Promise<CustomerHistoryResponse> {
  if (!customerId || customerId.length < 8) {
    throw new AppError(400, 'Invalid customer identifier.');
  }

  const [custRes, txnsRes] = await Promise.all([
    supabase
      .from('customers')
      .select(CUSTOMER_SELECT)
      .eq('id', customerId)
      .eq('shop_id', shopId)
      .maybeSingle(),
    supabase
      .from('transactions')
      .select('id, type, direction, amount, payment_method, description, reference_id, occurred_at')
      .eq('shop_id', shopId)
      .eq('customer_id', customerId)
      .order('occurred_at', { ascending: false })
      .limit(100),
  ]);

  if (custRes.error) {
    throw new AppError(500, 'Could not load customer details.');
  }
  if (!custRes.data) {
    throw new AppError(404, 'Customer not found in your Khata.');
  }

  const customer = normalizeCustomer(custRes.data as Record<string, unknown>);
  let totalCreditSales = 0;
  let totalPaymentsReceived = 0;

  const entries: CustomerHistoryEntry[] = (txnsRes.data ?? []).map((row) => {
    const amount = roundMoney(Number(row.amount ?? 0));
    const type =
      row.type === 'sale' || row.type === 'credit_payment' ? row.type : 'adjustment';
    const paymentMethod = String(row.payment_method ?? 'cash');

    if (type === 'sale' && paymentMethod === 'credit') {
      totalCreditSales = roundMoney(totalCreditSales + amount);
    } else if (type === 'credit_payment') {
      totalPaymentsReceived = roundMoney(totalPaymentsReceived + amount);
    }

    return {
      id: String(row.id),
      type,
      direction: row.direction === 'in' ? 'in' : 'out',
      amount,
      payment_method: paymentMethod,
      description: String(row.description ?? ''),
      reference_id: row.reference_id ? String(row.reference_id) : null,
      occurred_at: String(row.occurred_at ?? ''),
    };
  });

  return {
    customer,
    entries,
    totalCreditSales,
    totalPaymentsReceived,
  };
}

/**
 * Records a Khata/Udhaar payment received from a customer:
 * - Decreases customer's outstanding credit_balance on the backend
 * - Logs a `credit_payment` inflow in `transactions` (counted as cash/UPI received!)
 */
export async function recordCreditPayment(
  supabase: SupabaseClient,
  shopId: string,
  body: Record<string, unknown>,
  shopLanguage: 'en' | 'hi' | 'mr'
): Promise<{
  transactionId: string;
  customer: CustomerRecord;
  amount: number;
  paymentMethod: string;
}> {
  const amount = roundMoney(Number(body.amount));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
    throw new AppError(400, 'Payment amount must be greater than ₹0.');
  }

  const paymentMethod =
    typeof body.paymentMethod === 'string' && PAYMENT_METHODS.has(body.paymentMethod)
      ? body.paymentMethod
      : 'cash';

  const customer = await resolveOrCreateCustomer(supabase, shopId, {
    customerId: typeof body.customerId === 'string' ? body.customerId : null,
    customerName: typeof body.customerName === 'string' ? body.customerName : null,
  });

  if (customer.credit_balance <= 0) {
    throw new AppError(
      400,
      `${customer.name} currently has ₹0 outstanding udhaar balance.`
    );
  }

  if (amount > customer.credit_balance) {
    throw new AppError(
      400,
      `Payment of ₹${amount} exceeds ${customer.name}'s outstanding balance of ₹${customer.credit_balance}.`
    );
  }

  const nextBalance = roundMoney(customer.credit_balance - amount);
  const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 120) : '';
  const description = notes
    ? `Udhaar received from ${customer.name} · ${notes}`
    : `Udhaar payment received from ${customer.name}`;

  const { data: updatedCustomer, error: balErr } = await supabase
    .from('customers')
    .update({ credit_balance: nextBalance })
    .eq('id', customer.id)
    .eq('shop_id', shopId)
    .select(CUSTOMER_SELECT)
    .single();

  if (balErr || !updatedCustomer) {
    throw new AppError(500, 'Could not update customer balance right now.');
  }

  const rawSource = typeof body.source === 'string' ? body.source.trim().toLowerCase() : 'manual';
  const auditSource: 'voice' | 'typed' | 'manual' =
    rawSource === 'voice' || rawSource === 'typed' ? rawSource : 'manual';
  const originalTranscript =
    typeof body.originalTranscript === 'string' && body.originalTranscript.trim()
      ? body.originalTranscript.trim().slice(0, 400)
      : null;

  const baseTxnPayload = {
    shop_id: shopId,
    customer_id: customer.id,
    type: 'credit_payment',
    direction: 'in',
    amount,
    payment_method: paymentMethod,
    reference_id: null,
    description: description.slice(0, 140),
    language: shopLanguage,
  };

  const voiceStartedAt =
    typeof body.voiceStartedAt === 'string' && Number.isFinite(Date.parse(body.voiceStartedAt))
      ? new Date(Date.parse(body.voiceStartedAt)).toISOString()
      : null;
  const rawVoiceDuration =
    typeof body.voiceDurationMs === 'number'
      ? body.voiceDurationMs
      : Number(body.voiceDurationMs);
  const voiceDurationMs =
    Number.isFinite(rawVoiceDuration) && rawVoiceDuration >= 100 && rawVoiceDuration <= 900_000
      ? Math.round(rawVoiceDuration)
      : null;

  const insertPayload: Record<string, unknown> = {
    ...baseTxnPayload,
    source: auditSource,
    original_transcript: originalTranscript,
  };
  if (voiceStartedAt) insertPayload.voice_started_at = voiceStartedAt;
  if (voiceDurationMs !== null) insertPayload.voice_duration_ms = voiceDurationMs;

  let txnRes = await supabase
    .from('transactions')
    .insert(insertPayload)
    .select('id')
    .single();

  if (
    txnRes.error &&
    (txnRes.error.code === '42703' || txnRes.error.code === 'PGRST204') &&
    /voice_started_at|voice_duration_ms/i.test(txnRes.error.message ?? '')
  ) {
    txnRes = await supabase
      .from('transactions')
      .insert({
        ...baseTxnPayload,
        source: auditSource,
        original_transcript: originalTranscript,
      })
      .select('id')
      .single();
  }

  if (
    txnRes.error &&
    (txnRes.error.code === '42703' ||
      txnRes.error.code === 'PGRST204' ||
      /original_transcript|column.*source/i.test(txnRes.error.message ?? ''))
  ) {
    const fallbackDesc =
      auditSource !== 'manual' && originalTranscript
        ? `${description} [${auditSource}: ${originalTranscript}]`.slice(0, 220)
        : baseTxnPayload.description;
    txnRes = await supabase
      .from('transactions')
      .insert({
        ...baseTxnPayload,
        description: fallbackDesc,
      })
      .select('id')
      .single();
  }

  const { data: txnRow, error: txnErr } = txnRes;

  if (txnErr || !txnRow) {
    // Roll back balance if transaction insert failed
    await supabase
      .from('customers')
      .update({ credit_balance: customer.credit_balance })
      .eq('id', customer.id)
      .eq('shop_id', shopId);
    throw new AppError(500, 'Could not record this udhaar payment.');
  }

  return {
    transactionId: String(txnRow.id),
    customer: normalizeCustomer(updatedCustomer as Record<string, unknown>),
    amount,
    paymentMethod,
  };
}

/**
 * Deletes a recorded credit_payment and restores the customer's outstanding balance.
 */
export async function deleteCreditPayment(
  supabase: SupabaseClient,
  shopId: string,
  transactionId: string
): Promise<{ customerName: string; amount: number }> {
  const { data: txn, error: fetchErr } = await supabase
    .from('transactions')
    .select('id, customer_id, amount, type')
    .eq('id', transactionId)
    .eq('shop_id', shopId)
    .eq('type', 'credit_payment')
    .maybeSingle();

  if (fetchErr) {
    throw new AppError(500, 'Could not load this udhaar payment.');
  }
  if (!txn) {
    throw new AppError(404, 'Udhaar payment entry not found.');
  }

  const amount = roundMoney(Number(txn.amount ?? 0));
  let customerName = 'Customer';

  if (txn.customer_id) {
    const { data: cust } = await supabase
      .from('customers')
      .select('id, name, credit_balance')
      .eq('id', txn.customer_id)
      .eq('shop_id', shopId)
      .maybeSingle();

    if (cust) {
      customerName = String(cust.name ?? 'Customer');
      const restoredBalance = roundMoney(Number(cust.credit_balance ?? 0) + amount);
      await supabase
        .from('customers')
        .update({ credit_balance: restoredBalance })
        .eq('id', cust.id)
        .eq('shop_id', shopId);
    }
  }

  const { error: delErr } = await supabase
    .from('transactions')
    .delete()
    .eq('id', transactionId)
    .eq('shop_id', shopId);

  if (delErr) {
    throw new AppError(500, 'Could not delete this payment entry.');
  }

  return { customerName, amount };
}
