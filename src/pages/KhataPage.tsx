import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookUser,
  CheckCircle2,
  Clock,
  MessageCircle,
  Plus,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  SkeletonCard,
  SkeletonRow,
  useToast,
  type ShopLanguage,
} from '../design-system';
import { useAuth } from '../auth/AuthContext';
import { useTranslation } from '../i18n';
import {
  createKhataCustomerApi,
  createSaleApi,
  deleteCreditPaymentApi,
  fetchCustomerHistoryApi,
  fetchKhataApi,
  fetchProducts,
  recordCreditPaymentApi,
  type CustomerHistoryResponse,
  type CustomerRecord,
  type ProductItem,
} from '../services/api';
import { buildWhatsAppUdhaarReminderUrl, formatMoney } from '../utils/exportUtils';
import { formatDateTime, formatPaymentMethod } from '../utils/format';

interface KhataPageProps {
  onTransactionSaved?: () => void;
  onInventoryChanged?: () => void;
}

export function KhataPage({ onTransactionSaved, onInventoryChanged }: KhataPageProps) {
  const { accessToken, shop } = useAuth();
  const { language, t } = useTranslation();
  const { toast } = useToast();
  const currency = shop?.currency ?? 'INR';

  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [totalToCollect, setTotalToCollect] = useState(0);
  const [customersWithDueCount, setCustomersWithDueCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [reminderLanguage, setReminderLanguage] = useState<ShopLanguage>(language);

  useEffect(() => {
    setReminderLanguage(language);
  }, [language]);

  // Add customer modal
  const [addCustOpen, setAddCustOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [newOpeningBalance, setNewOpeningBalance] = useState('');
  const [savingCust, setSavingCust] = useState(false);

  // Receive Payment modal (with explicit confirmation step)
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payStep, setPayStep] = useState<'form' | 'confirm'>('form');
  const [payCustomerName, setPayCustomerName] = useState('');
  const [payCustomerId, setPayCustomerId] = useState<string | undefined>(undefined);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'cash' | 'upi' | 'card' | 'bank_transfer'>('cash');
  const [payNotes, setPayNotes] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);

  // Record Udhaar Sale modal (with explicit confirmation step)
  const [udhaarModalOpen, setUdhaarModalOpen] = useState(false);
  const [udhaarStep, setUdhaarStep] = useState<'form' | 'confirm'>('form');
  const [udhaarCustomerName, setUdhaarCustomerName] = useState('');
  const [udhaarProductId, setUdhaarProductId] = useState('');
  const [udhaarItemName, setUdhaarItemName] = useState('');
  const [udhaarQty, setUdhaarQty] = useState('1');
  const [udhaarAmount, setUdhaarAmount] = useState('');
  const [udhaarNotes, setUdhaarNotes] = useState('');
  const [savingUdhaar, setSavingUdhaar] = useState(false);

  // Customer History modal
  const [historyData, setHistoryData] = useState<CustomerHistoryResponse | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [deletingPaymentId, setDeletingPaymentId] = useState<string | null>(null);

  const loadKhata = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const [khataRes, prodRes] = await Promise.all([
        fetchKhataApi(accessToken),
        fetchProducts(accessToken),
      ]);
      setCustomers(khataRes.customers);
      setTotalToCollect(khataRes.totalToCollect);
      setCustomersWithDueCount(khataRes.customersWithDueCount);
      setProducts(prodRes.products);
    } catch (err) {
      toast({
        variant: 'error',
        title: t.common.somethingWentWrong,
        description: err instanceof Error ? err.message : t.common.tryAgain,
      });
    } finally {
      setLoading(false);
    }
  }, [accessToken, toast, t.common.somethingWentWrong, t.common.tryAgain]);

  useEffect(() => {
    void loadKhata();
  }, [loadKhata]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.phone ?? '').toLowerCase().includes(q)
    );
  }, [customers, search]);

  const openReceivePayment = (customer?: CustomerRecord) => {
    setPayCustomerId(customer?.id);
    setPayCustomerName(customer?.name ?? '');
    setPayAmount(customer && customer.credit_balance > 0 ? String(customer.credit_balance) : '');
    setPayMethod('cash');
    setPayNotes('');
    setPayStep('form');
    setPayModalOpen(true);
  };

  const openUdhaarSale = (customer?: CustomerRecord) => {
    setUdhaarCustomerName(customer?.name ?? '');
    setUdhaarProductId('');
    setUdhaarItemName('');
    setUdhaarQty('1');
    setUdhaarAmount('');
    setUdhaarNotes('');
    setUdhaarStep('form');
    setUdhaarModalOpen(true);
  };

  const openHistory = async (customer: CustomerRecord) => {
    if (!accessToken) return;
    setHistoryLoading(true);
    setHistoryData({
      customer,
      entries: [],
      totalCreditSales: 0,
      totalPaymentsReceived: 0,
    });
    try {
      const res = await fetchCustomerHistoryApi(accessToken, customer.id);
      setHistoryData(res);
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Could not load history',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setSavingCust(true);
    try {
      const res = await createKhataCustomerApi(accessToken, {
        name: newName.trim(),
        phone: newPhone.trim() || undefined,
        notes: newNotes.trim() || undefined,
        openingBalance: newOpeningBalance ? Number(newOpeningBalance) : 0,
      });
      toast({ variant: 'success', title: t.khata.customerAddedToast, description: res.message });
      setAddCustOpen(false);
      setNewName('');
      setNewPhone('');
      setNewNotes('');
      setNewOpeningBalance('');
      await loadKhata();
      onTransactionSaved?.();
    } catch (err) {
      toast({
        variant: 'error',
        title: t.common.somethingWentWrong,
        description: err instanceof Error ? err.message : t.common.tryAgain,
      });
    } finally {
      setSavingCust(false);
    }
  };

  const handleReviewPayment = () => {
    const amt = Number(payAmount);
    if (payCustomerName.trim().length < 2) {
      toast({ variant: 'error', title: t.khata.customerNameLabel, description: t.common.required });
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      toast({ variant: 'error', title: t.common.amount, description: t.common.tryAgain });
      return;
    }
    setPayStep('confirm');
  };

  const handleConfirmPayment = async () => {
    if (!accessToken) return;
    setSavingPayment(true);
    try {
      const res = await recordCreditPaymentApi(accessToken, {
        customerId: payCustomerId,
        customerName: payCustomerName.trim(),
        amount: Number(payAmount),
        paymentMethod: payMethod,
        notes: payNotes.trim() || undefined,
      });
      toast({
        variant: 'success',
        title: t.khata.paymentReceivedToast,
        description: res.message,
      });
      setPayModalOpen(false);
      await loadKhata();
      onTransactionSaved?.();
    } catch (err) {
      toast({
        variant: 'error',
        title: t.common.somethingWentWrong,
        description: err instanceof Error ? err.message : t.common.tryAgain,
      });
      setPayStep('form');
    } finally {
      setSavingPayment(false);
    }
  };

  const selectedUdhaarProduct = useMemo(
    () => products.find((p) => p.id === udhaarProductId) ?? null,
    [products, udhaarProductId]
  );

  const handleSelectUdhaarProduct = (pid: string) => {
    setUdhaarProductId(pid);
    const prod = products.find((p) => p.id === pid);
    if (prod) {
      setUdhaarItemName(prod.name);
      const q = Number(udhaarQty) || 1;
      setUdhaarAmount(String(Math.round(prod.selling_price * q * 100) / 100));
    }
  };

  const handleReviewUdhaar = () => {
    if (udhaarCustomerName.trim().length < 2) {
      toast({ variant: 'error', title: 'Customer name required', description: 'Enter the customer name.' });
      return;
    }
    const amt = Number(udhaarAmount);
    const qty = Number(udhaarQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      toast({ variant: 'error', title: 'Invalid quantity', description: 'Quantity must be greater than 0.' });
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      toast({ variant: 'error', title: 'Invalid amount', description: 'Amount must be greater than 0.' });
      return;
    }
    if (!selectedUdhaarProduct && udhaarItemName.trim().length < 2) {
      toast({ variant: 'error', title: 'Item required', description: 'Pick an inventory item or describe the goods.' });
      return;
    }
    setUdhaarStep('confirm');
  };

  const handleConfirmUdhaar = async () => {
    if (!accessToken) return;
    const qty = Number(udhaarQty);
    const amt = Number(udhaarAmount);
    const unitPrice = Math.round((amt / qty) * 100) / 100;

    setSavingUdhaar(true);
    try {
      const res = await createSaleApi(accessToken, {
        customerName: udhaarCustomerName.trim(),
        paymentMethod: 'credit',
        source: 'manual',
        notes: udhaarNotes.trim() || undefined,
        items: [
          selectedUdhaarProduct
            ? { productId: selectedUdhaarProduct.id, quantity: qty, unitPrice }
            : { name: udhaarItemName.trim(), unit: 'pcs', quantity: qty, unitPrice },
        ],
      });
      toast({
        variant: 'success',
        title: t.khata.creditAddedToast,
        description: res.message,
      });
      setUdhaarModalOpen(false);
      await loadKhata();
      onTransactionSaved?.();
      onInventoryChanged?.();
    } catch (err) {
      toast({
        variant: 'error',
        title: t.common.somethingWentWrong,
        description: err instanceof Error ? err.message : t.common.tryAgain,
      });
      setUdhaarStep('form');
    } finally {
      setSavingUdhaar(false);
    }
  };

  const handleDeletePayment = async (paymentId: string) => {
    if (!accessToken || !historyData) return;
    setDeletingPaymentId(paymentId);
    try {
      const res = await deleteCreditPaymentApi(accessToken, paymentId);
      toast({ variant: 'info', title: 'Payment reversed', description: res.message });
      const fresh = await fetchCustomerHistoryApi(accessToken, historyData.customer.id);
      setHistoryData(fresh);
      await loadKhata();
      onTransactionSaved?.();
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Could not reverse payment',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setDeletingPaymentId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-[#101828] dark:text-[#F8FAFC]">
            {t.khata.title}
          </h2>
          <p className="mt-1 text-[15px] text-[#64748B] dark:text-[#94A3B8]">
            {t.khata.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<UserPlus className="h-4 w-4" />}
            onClick={() => setAddCustOpen(true)}
          >
            {t.khata.addCustomer}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<ArrowUpRight className="h-4 w-4" />}
            onClick={() => openUdhaarSale()}
          >
            {t.khata.giveUdhaar}
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<ArrowDownLeft className="h-4 w-4" />}
            onClick={() => openReceivePayment()}
          >
            {t.khata.receivePayment}
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Card tone="navy" padding="lg" className="md:col-span-2 flex flex-col justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
              <BookUser className="h-4 w-4" aria-hidden="true" />
              <span>{t.khata.totalToCollect}</span>
            </div>
            <p className="mt-3 text-3xl sm:text-4xl font-extrabold tabular-nums text-white">
              {formatMoney(totalToCollect, currency)}
            </p>
            <p className="mt-2 text-sm text-slate-300">
              {customersWithDueCount === 0
                ? t.khata.settled
                : `${customersWithDueCount} ${t.khata.customersWithDue}`}
            </p>
          </Card>

          <Card padding="lg" className="flex flex-col justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                {t.nav.routes.voice.label}
              </p>
              <p className="mt-2 text-sm font-medium leading-relaxed text-[#1E293B] dark:text-[#E2E8F0]">
                {t.khata.voiceTip}
              </p>
            </div>
            <p className="mt-3 text-xs text-[#64748B] dark:text-[#94A3B8]">
              {t.khata.totalCustomers}: {customers.length}
            </p>
          </Card>
        </div>
      )}

      <Card padding="lg" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-base font-bold text-[#101828] dark:text-[#F8FAFC]">
            {t.khata.totalCustomers} ({customers.length})
          </h3>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                {t.insights.reminderLanguageLabel}:
              </span>
              {(
                [
                  { id: 'mr', label: 'मराठी' },
                  { id: 'hi', label: 'हिन्दी' },
                  { id: 'en', label: 'EN' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setReminderLanguage(opt.id)}
                  className={`min-h-[34px] rounded-xl px-2.5 text-xs font-semibold transition-colors ${
                    reminderLanguage === opt.id
                      ? 'bg-[#101828] text-white dark:bg-[#10B981] dark:text-[#101828]'
                      : 'border border-[#E2E8F0] dark:border-[#263449] text-[#64748B] dark:text-[#94A3B8]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="sm:w-64">
              <Input
                placeholder={t.khata.searchPlaceholder}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                leftAddon={<Search className="h-4 w-4" />}
              />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="space-y-3">
            <SkeletonRow />
            <SkeletonRow />
            <SkeletonRow />
          </div>
        ) : filteredCustomers.length === 0 ? (
          <EmptyState
            emoji="📒"
            title={customers.length === 0 ? t.khata.emptyTitle : t.common.noResults}
            description={customers.length === 0 ? t.khata.emptyBody : t.khata.searchPlaceholder}
            action={
              customers.length === 0 ? (
                <Button
                  variant="primary"
                  leftIcon={<Plus className="h-4 w-4" />}
                  onClick={() => setAddCustOpen(true)}
                >
                  {t.khata.addCustomer}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="divide-y divide-[#E2E8F0] dark:divide-[#263449]">
            {filteredCustomers.map((cust) => {
              const hasDue = cust.credit_balance > 0;
              return (
                <div
                  key={cust.id}
                  className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="text-base font-bold text-[#101828] dark:text-[#F8FAFC] truncate">
                      {cust.name}
                    </p>
                    <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                      {cust.phone ? cust.phone : '—'}
                      {cust.notes ? ` · ${cust.notes}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    <div className="text-left sm:text-right mr-2">
                      <p
                        className={`text-base font-extrabold tabular-nums ${
                          hasDue
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-[#059669] dark:text-[#34D399]'
                        }`}
                      >
                        {formatMoney(cust.credit_balance, currency)}
                      </p>
                      <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                        {hasDue ? t.khata.balanceDue : t.khata.settled}
                      </p>
                    </div>

                    {hasDue && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => openReceivePayment(cust)}
                      >
                        {t.khata.receivePayment}
                      </Button>
                    )}

                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<Clock className="h-3.5 w-3.5" />}
                      onClick={() => void openHistory(cust)}
                    >
                      {t.khata.viewHistory}
                    </Button>

                    {hasDue && (
                      <a
                        href={buildWhatsAppUdhaarReminderUrl({
                          shopName: shop?.name ?? t.meta.brandName,
                          customerName: cust.name,
                          customerPhone: cust.phone,
                          balance: cust.credit_balance,
                          currency,
                          language: reminderLanguage,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[12px] bg-[#10B981]/12 px-3 text-xs font-semibold text-[#047857] dark:text-[#34D399] hover:bg-[#10B981]/20 transition-colors"
                      >
                        <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        {t.khata.sendReminder}
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Add Customer Modal */}
      <Modal
        open={addCustOpen}
        onClose={() => setAddCustOpen(false)}
        title={t.khata.addCustomer}
        description={t.khata.subtitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddCustOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button variant="primary" loading={savingCust} onClick={handleAddCustomer}>
              {t.common.save}
            </Button>
          </>
        }
      >
        <form onSubmit={handleAddCustomer} className="space-y-4">
          <Input
            label={t.khata.customerNameLabel}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={t.ledger.fields.customerPlaceholder}
            required
          />
          <Input
            label={`${t.khata.phoneLabel} (${t.common.optional})`}
            value={newPhone}
            onChange={(e) => setNewPhone(e.target.value)}
            placeholder={t.khata.phonePlaceholder}
          />
          <Input
            label={`${t.khata.balanceDue} (${t.common.optional})`}
            type="number"
            min="0"
            step="1"
            value={newOpeningBalance}
            onChange={(e) => setNewOpeningBalance(e.target.value)}
            placeholder="0"
          />
          <Input
            label={`${t.common.notes} (${t.common.optional})`}
            value={newNotes}
            onChange={(e) => setNewNotes(e.target.value)}
          />
        </form>
      </Modal>

      {/* Receive Payment Modal */}
      <Modal
        open={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        title={payStep === 'form' ? t.khata.recordPayment : t.khata.confirmStepTitle}
        description={payStep === 'form' ? t.khata.subtitle : t.khata.confirmStepSubtitle}
        footer={
          payStep === 'form' ? (
            <>
              <Button variant="ghost" onClick={() => setPayModalOpen(false)}>
                {t.common.cancel}
              </Button>
              <Button variant="primary" onClick={handleReviewPayment}>
                {t.common.continue}
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setPayStep('form')}>
                {t.common.back}
              </Button>
              <Button
                variant="primary"
                loading={savingPayment}
                leftIcon={<CheckCircle2 className="h-4 w-4" />}
                onClick={handleConfirmPayment}
              >
                {t.common.confirm}
              </Button>
            </>
          )
        }
      >
        {payStep === 'form' ? (
          <div className="space-y-4">
            <div>
              <label
                htmlFor="khata-pay-cust"
                className="block text-sm font-semibold text-[#101828] dark:text-[#E2E8F0] mb-1.5"
              >
                {t.common.customer}
              </label>
              <input
                id="khata-pay-cust"
                list="khata-pay-customers"
                value={payCustomerName}
                onChange={(e) => {
                  const val = e.target.value;
                  setPayCustomerName(val);
                  const found = customers.find(
                    (c) => c.name.toLowerCase() === val.trim().toLowerCase()
                  );
                  setPayCustomerId(found?.id);
                }}
                placeholder={t.ledger.fields.customerPlaceholder}
                className="min-h-[44px] w-full rounded-[14px] border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#101828] px-3.5 text-sm text-[#101828] dark:text-[#F8FAFC] focus:border-[#10B981] focus:outline-none"
              />
              <datalist id="khata-pay-customers">
                {customers
                  .filter((c) => c.credit_balance > 0)
                  .map((c) => (
                    <option key={c.id} value={c.name} />
                  ))}
              </datalist>
            </div>

            <Input
              label={t.common.amount}
              type="number"
              min="1"
              step="1"
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              placeholder="200"
            />

            <div>
              <p className="text-sm font-semibold text-[#101828] dark:text-[#E2E8F0] mb-1.5">
                {t.common.paymentMethod}
              </p>
              <div className="grid grid-cols-4 gap-2">
                {(['cash', 'upi', 'card', 'bank_transfer'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPayMethod(m)}
                    className={`min-h-[42px] rounded-[12px] border text-xs font-semibold ${
                      payMethod === m
                        ? 'border-[#10B981] bg-[#10B981]/12 text-[#047857] dark:text-[#34D399]'
                        : 'border-[#E2E8F0] dark:border-[#263449] text-[#475569] dark:text-[#CBD5E1]'
                    }`}
                  >
                    {formatPaymentMethod(m, language)}
                  </button>
                ))}
              </div>
            </div>

            <Input
              label={`${t.common.notes} (${t.common.optional})`}
              value={payNotes}
              onChange={(e) => setPayNotes(e.target.value)}
            />
          </div>
        ) : (
          <div className="rounded-[16px] border border-[#10B981]/30 bg-[#10B981]/8 p-4 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-[#64748B] dark:text-[#94A3B8]">{t.common.customer}</span>
              <span className="font-bold text-[#101828] dark:text-[#F8FAFC]">{payCustomerName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748B] dark:text-[#94A3B8]">{t.common.amount}</span>
              <span className="font-extrabold tabular-nums text-[#059669] dark:text-[#34D399]">
                {formatMoney(Number(payAmount), currency)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748B] dark:text-[#94A3B8]">{t.common.paymentMethod}</span>
              <span className="font-semibold text-[#101828] dark:text-[#F8FAFC]">
                {formatPaymentMethod(payMethod, language)}
              </span>
            </div>
          </div>
        )}
      </Modal>

      {/* Record Udhaar Sale Modal */}
      <Modal
        open={udhaarModalOpen}
        onClose={() => setUdhaarModalOpen(false)}
        title={udhaarStep === 'form' ? t.khata.recordCreditSale : t.khata.confirmStepTitle}
        description={udhaarStep === 'form' ? t.ledger.sales.creditSalesNote : t.khata.confirmStepSubtitle}
        footer={
          udhaarStep === 'form' ? (
            <>
              <Button variant="ghost" onClick={() => setUdhaarModalOpen(false)}>
                {t.common.cancel}
              </Button>
              <Button variant="primary" onClick={handleReviewUdhaar}>
                {t.common.continue}
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setUdhaarStep('form')}>
                {t.common.back}
              </Button>
              <Button
                variant="primary"
                loading={savingUdhaar}
                leftIcon={<CheckCircle2 className="h-4 w-4" />}
                onClick={handleConfirmUdhaar}
              >
                {t.common.confirm}
              </Button>
            </>
          )
        }
      >
        {udhaarStep === 'form' ? (
          <div className="space-y-4">
            <div>
              <label
                htmlFor="udhaar-cust"
                className="block text-sm font-semibold text-[#101828] dark:text-[#E2E8F0] mb-1.5"
              >
                {t.khata.customerNameLabel}
              </label>
              <input
                id="udhaar-cust"
                list="khata-all-customers"
                value={udhaarCustomerName}
                onChange={(e) => setUdhaarCustomerName(e.target.value)}
                placeholder={t.ledger.fields.customerPlaceholder}
                className="min-h-[44px] w-full rounded-[14px] border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#101828] px-3.5 text-sm text-[#101828] dark:text-[#F8FAFC] focus:border-[#10B981] focus:outline-none"
              />
              <datalist id="khata-all-customers">
                {customers.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </div>

            <div>
              <label
                htmlFor="udhaar-prod"
                className="block text-sm font-semibold text-[#101828] dark:text-[#E2E8F0] mb-1.5"
              >
                {t.ledger.fields.selectProduct} ({t.common.optional})
              </label>
              <select
                id="udhaar-prod"
                value={udhaarProductId}
                onChange={(e) => handleSelectUdhaarProduct(e.target.value)}
                className="min-h-[44px] w-full rounded-[14px] border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#101828] px-3 text-sm text-[#101828] dark:text-[#F8FAFC] focus:border-[#10B981] focus:outline-none"
              >
                <option value="">{t.ledger.fields.customItem}</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.available_stock} {p.unit} · {formatMoney(p.selling_price, currency)})
                  </option>
                ))}
              </select>
            </div>

            {!udhaarProductId && (
              <Input
                label={t.ledger.fields.itemName}
                value={udhaarItemName}
                onChange={(e) => setUdhaarItemName(e.target.value)}
                placeholder={t.ledger.fields.itemNamePlaceholder}
              />
            )}

            <div className="grid grid-cols-2 gap-3">
              <Input
                label={`${t.common.quantity} (${selectedUdhaarProduct?.unit ?? 'pcs'})`}
                type="number"
                min="0.01"
                step="0.25"
                value={udhaarQty}
                onChange={(e) => {
                  setUdhaarQty(e.target.value);
                  if (selectedUdhaarProduct) {
                    const q = Number(e.target.value);
                    if (Number.isFinite(q) && q > 0) {
                      setUdhaarAmount(
                        String(Math.round(selectedUdhaarProduct.selling_price * q * 100) / 100)
                      );
                    }
                  }
                }}
              />
              <Input
                label={t.ledger.fields.totalAmount}
                type="number"
                min="1"
                step="1"
                value={udhaarAmount}
                onChange={(e) => setUdhaarAmount(e.target.value)}
                placeholder="300"
              />
            </div>

            <Input
              label={`${t.common.notes} (${t.common.optional})`}
              value={udhaarNotes}
              onChange={(e) => setUdhaarNotes(e.target.value)}
            />
          </div>
        ) : (
          <div className="rounded-[16px] border border-amber-500/30 bg-amber-500/8 p-4 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-[#64748B] dark:text-[#94A3B8]">{t.common.customer}</span>
              <span className="font-bold text-[#101828] dark:text-[#F8FAFC]">{udhaarCustomerName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748B] dark:text-[#94A3B8]">{t.common.item}</span>
              <span className="font-semibold text-[#101828] dark:text-[#F8FAFC]">
                {udhaarQty} {selectedUdhaarProduct?.unit ?? 'pcs'}{' '}
                {selectedUdhaarProduct?.name ?? udhaarItemName}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748B] dark:text-[#94A3B8]">{t.common.amount}</span>
              <span className="font-extrabold tabular-nums text-amber-600 dark:text-amber-400">
                {formatMoney(Number(udhaarAmount), currency)}
              </span>
            </div>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] pt-1">
              {t.ledger.sales.creditSalesNote}
            </p>
          </div>
        )}
      </Modal>

      {/* Customer History Modal */}
      <Modal
        open={Boolean(historyData)}
        onClose={() => setHistoryData(null)}
        title={historyData ? `${historyData.customer.name} · ${t.khata.historyTitle}` : t.khata.historyTitle}
        description={t.khata.subtitle}
        maxWidthClass="max-w-lg"
      >
        {historyData && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-[14px] bg-[#F8FAFC] dark:bg-[#101828] border border-[#E2E8F0] dark:border-[#263449] p-3">
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">{t.khata.balanceDue}</p>
                <p className="mt-1 text-base font-extrabold tabular-nums text-amber-600 dark:text-amber-400">
                  {formatMoney(historyData.customer.credit_balance, currency)}
                </p>
              </div>
              <div className="rounded-[14px] bg-[#F8FAFC] dark:bg-[#101828] border border-[#E2E8F0] dark:border-[#263449] p-3">
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">{t.voice.txTypes.udhaar_sale}</p>
                <p className="mt-1 text-base font-extrabold tabular-nums text-[#101828] dark:text-[#F8FAFC]">
                  {formatMoney(historyData.totalCreditSales, currency)}
                </p>
              </div>
              <div className="rounded-[14px] bg-[#F8FAFC] dark:bg-[#101828] border border-[#E2E8F0] dark:border-[#263449] p-3">
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">{t.voice.txTypes.udhaar_payment}</p>
                <p className="mt-1 text-base font-extrabold tabular-nums text-[#059669] dark:text-[#34D399]">
                  {formatMoney(historyData.totalPaymentsReceived, currency)}
                </p>
              </div>
            </div>

            {historyLoading ? (
              <div className="space-y-2">
                <SkeletonRow />
                <SkeletonRow />
              </div>
            ) : historyData.entries.length === 0 ? (
              <p className="text-center text-sm text-[#64748B] dark:text-[#94A3B8] py-6">
                {t.khata.noHistory}
              </p>
            ) : (
              <div className="divide-y divide-[#E2E8F0] dark:divide-[#263449] max-h-[340px] overflow-y-auto pr-1">
                {historyData.entries.map((entry) => {
                  const isPayment = entry.type === 'credit_payment';
                  return (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC] truncate">
                          {entry.description}
                        </p>
                        <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                          {isPayment
                            ? `${t.voice.txTypes.udhaar_payment} (${formatPaymentMethod(entry.payment_method, language)})`
                            : t.voice.txTypes.udhaar_sale}{' '}
                          · {formatDateTime(entry.occurred_at, language)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-sm font-extrabold tabular-nums ${
                            isPayment
                              ? 'text-[#059669] dark:text-[#34D399]'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {isPayment ? '-' : '+'}
                          {formatMoney(entry.amount, currency)}
                        </span>
                        {isPayment && (
                          <button
                            type="button"
                            disabled={deletingPaymentId === entry.id}
                            onClick={() => void handleDeletePayment(entry.id)}
                            title={t.common.delete}
                            aria-label={t.common.delete}
                            className="p-1.5 text-[#64748B] hover:text-rose-600 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
