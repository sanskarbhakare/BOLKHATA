import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  IndianRupee,
  MessageCircle,
  Mic,
  Pencil,
  Plus,
  Trash2,
  TrendingUp,
  Undo2,
} from 'lucide-react';
import {
  Button,
  Card,
  Input,
  Modal,
  SkeletonCard,
  SkeletonRow,
  useToast,
} from '../design-system';
import { useAuth } from '../auth/AuthContext';
import { useTranslation } from '../i18n';
import {
  createSaleApi,
  deleteSaleApi,
  fetchKhataApi,
  fetchProducts,
  fetchSales,
  undoLastTransactionApi,
  updateSaleApi,
  type CustomerRecord,
  type ProductItem,
  type SaleRecord,
} from '../services/api';
import { buildWhatsAppBillUrl } from '../utils/exportUtils';
import {
  formatCurrency,
  formatDateTime,
  formatPaymentMethod,
} from '../utils/format';

export interface SalesPageProps {
  onOpenVoice: () => void;
  onTransactionSaved: (summary: { title: string; subtitle: string }) => void;
}

interface SaleDraftLine {
  key: string;
  productId: string;
  customName: string;
  customUnit: string;
  quantity: string;
  unitPrice: string;
}

const PAYMENT_OPTION_IDS = ['cash', 'upi', 'card', 'credit'] as const;

function createEmptyLine(): SaleDraftLine {
  return {
    key: `line_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    productId: '',
    customName: '',
    customUnit: 'pcs',
    quantity: '1',
    unitPrice: '',
  };
}

export function SalesPage({ onOpenVoice, onTransactionSaved }: SalesPageProps) {
  const { accessToken, shop } = useAuth();
  const { toast } = useToast();
  const { t, language } = useTranslation();
  const currency = shop?.currency ?? 'INR';

  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [todaySalesTotal, setTodaySalesTotal] = useState(0);
  const [todayCashReceived, setTodayCashReceived] = useState(0);
  const [todayCreditSalesTotal, setTodayCreditSalesTotal] = useState(0);
  const [todaySalesCount, setTodaySalesCount] = useState(0);
  const [estimatedGrossProfit, setEstimatedGrossProfit] = useState(0);
  const [todayCogs, setTodayCogs] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Manual sale add/edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSaleId, setEditingSaleId] = useState<string | null>(null);
  const [lines, setLines] = useState<SaleDraftLine[]>([createEmptyLine()]);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi' | 'card' | 'credit'>('cash');
  const [customerName, setCustomerName] = useState('');
  const [discount, setDiscount] = useState('0');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Delete & Undo confirmation modal state
  const [deletingSale, setDeletingSale] = useState<SaleRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [undoOpen, setUndoOpen] = useState(false);
  const [undoing, setUndoing] = useState(false);

  const loadData = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setLoadError('');
    try {
      const [salesRes, productsRes, khataRes] = await Promise.all([
        fetchSales(accessToken),
        fetchProducts(accessToken),
        fetchKhataApi(accessToken).catch(() => null),
      ]);
      setSales(salesRes.sales);
      setTodaySalesTotal(salesRes.todaySalesTotal);
      setTodayCashReceived(salesRes.todayCashReceived ?? salesRes.todaySalesTotal);
      setTodayCreditSalesTotal(salesRes.todayCreditSalesTotal ?? 0);
      setTodaySalesCount(salesRes.todaySalesCount);
      setEstimatedGrossProfit(salesRes.estimatedGrossProfit);
      setTodayCogs(salesRes.todayCogs);
      setProducts(productsRes.products);
      if (khataRes) setCustomers(khataRes.customers);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : t.common.somethingWentWrong
      );
    } finally {
      setLoading(false);
    }
  }, [accessToken, t.common.somethingWentWrong]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openModal = () => {
    setEditingSaleId(null);
    setLines([createEmptyLine()]);
    setPaymentMethod('cash');
    setCustomerName('');
    setDiscount('0');
    setNotes('');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (sale: SaleRecord) => {
    setEditingSaleId(sale.id);
    setLines(
      sale.items.length > 0
        ? sale.items.map((item, idx) => ({
            key: `edit_${sale.id}_${idx}`,
            productId: item.product_id ?? '',
            customName: item.product_id ? '' : item.name,
            customUnit: item.unit || 'pcs',
            quantity: String(item.quantity),
            unitPrice: String(item.unit_price),
          }))
        : [createEmptyLine()]
    );
    setPaymentMethod(
      sale.payment_method === 'upi' ||
        sale.payment_method === 'card' ||
        sale.payment_method === 'credit'
        ? sale.payment_method
        : 'cash'
    );
    setCustomerName(sale.customer_name ?? '');
    setDiscount(String(sale.discount ?? 0));
    setNotes(sale.notes ?? '');
    setFormError('');
    setModalOpen(true);
  };

  const updateLine = (key: string, patch: Partial<SaleDraftLine>) => {
    setLines((prev) =>
      prev.map((line) => (line.key === key ? { ...line, ...patch } : line))
    );
  };

  const handleProductSelect = (key: string, productId: string) => {
    const found = products.find((p) => p.id === productId);
    updateLine(key, {
      productId,
      unitPrice: found ? String(found.selling_price) : '',
    });
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!accessToken) return;
    setFormError('');

    const payloadItems = [];
    for (const line of lines) {
      const qty = Number(line.quantity);
      if (!Number.isFinite(qty) || qty <= 0) {
        setFormError('Every item needs a quantity greater than 0.');
        return;
      }

      if (line.productId) {
        const price = Number(line.unitPrice);
        if (!Number.isFinite(price) || price <= 0) {
          setFormError('Please enter a selling price greater than 0.');
          return;
        }
        payloadItems.push({
          productId: line.productId,
          quantity: qty,
          unitPrice: price,
        });
      } else {
        const customName = line.customName.trim();
        const price = Number(line.unitPrice);
        if (customName.length < 2) {
          setFormError('Select a product from inventory or type an item name.');
          return;
        }
        if (!Number.isFinite(price) || price <= 0) {
          setFormError(`Enter a valid price for ${customName}.`);
          return;
        }
        payloadItems.push({
          name: customName,
          unit: line.customUnit.trim() || 'pcs',
          quantity: qty,
          unitPrice: price,
        });
      }
    }

    const parsedDiscount = Number(discount === '' ? 0 : discount);
    if (!Number.isFinite(parsedDiscount) || parsedDiscount < 0) {
      setFormError('Discount cannot be negative.');
      return;
    }

    if (paymentMethod === 'credit' && customerName.trim().length < 2) {
      setFormError('Please enter a customer name for an Udhaar / credit sale.');
      return;
    }

    const matchedCustomer = customers.find(
      (c) => c.name.trim().toLowerCase() === customerName.trim().toLowerCase()
    );

    setSaving(true);
    try {
      if (editingSaleId) {
        const res = await updateSaleApi(accessToken, editingSaleId, {
          items: payloadItems,
          discount: parsedDiscount,
          paymentMethod,
          customerId: matchedCustomer?.id,
          customerName: customerName.trim() || undefined,
          notes: notes.trim() || undefined,
        });
        setModalOpen(false);
        setEditingSaleId(null);
        toast({
          variant: 'success',
          title: t.ledger.sales.updatedToast,
          description: res.message,
        });
        await loadData();
      } else {
        const res = await createSaleApi(accessToken, {
          items: payloadItems,
          discount: parsedDiscount,
          paymentMethod,
          customerId: matchedCustomer?.id,
          customerName: customerName.trim() || undefined,
          notes: notes.trim() || undefined,
          source: 'manual',
        });

        setModalOpen(false);
        onTransactionSaved({
          title: `${formatCurrency(res.sale.total_amount, currency)} · ${t.ledger.sales.addedToast}`,
          subtitle: formatPaymentMethod(res.sale.payment_method, language),
        });
        toast({
          variant: 'success',
          title: t.ledger.sales.addedToast,
          description: res.message,
        });
        await loadData();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.somethingWentWrong;
      setFormError(msg);
      toast({ variant: 'error', title: t.common.somethingWentWrong, description: msg });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSale = async () => {
    if (!accessToken || !deletingSale) return;
    setDeleting(true);
    try {
      const res = await deleteSaleApi(accessToken, deletingSale.id);
      setDeletingSale(null);
      toast({
        variant: 'success',
        title: t.ledger.sales.deletedToast,
        description: res.message,
      });
      await loadData();
    } catch (err) {
      toast({
        variant: 'error',
        title: t.common.somethingWentWrong,
        description: err instanceof Error ? err.message : t.common.tryAgain,
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleUndoLast = async () => {
    if (!accessToken) return;
    setUndoing(true);
    try {
      const res = await undoLastTransactionApi(accessToken);
      setUndoOpen(false);
      toast({
        variant: 'success',
        title: t.ledger.undoSuccessToast,
        description: res.message,
      });
      await loadData();
    } catch (err) {
      toast({
        variant: 'error',
        title: t.common.somethingWentWrong,
        description: err instanceof Error ? err.message : t.common.tryAgain,
      });
    } finally {
      setUndoing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-[#101828] dark:text-[#F8FAFC]">
            {t.ledger.sales.title}
          </h2>
          <p className="mt-1 text-[15px] text-[#64748B] dark:text-[#94A3B8]">
            {t.ledger.sales.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="ghost"
            size="md"
            leftIcon={<Undo2 className="h-4 w-4" />}
            onClick={() => setUndoOpen(true)}
          >
            {t.ledger.undoLastLabel}
          </Button>
          <Button
            variant="outline"
            size="md"
            leftIcon={<Mic className="h-4 w-4" />}
            onClick={onOpenVoice}
          >
            {t.common.speak}
          </Button>
          <Button
            variant="primary"
            size="md"
            leftIcon={<Plus className="h-4.5 w-4.5" />}
            onClick={openModal}
          >
            {t.ledger.sales.addButton}
          </Button>
        </div>
      </div>

      {/* Backend-computed Today Summary */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Card padding="md">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-semibold text-[#64748B] dark:text-[#94A3B8]">
                {t.ledger.sales.todayTotal}
              </span>
              <span className="flex h-10 w-10 items-center justify-center rounded-[14px] bg-[#10B981]/12 text-[#047857] dark:text-[#34D399]">
                <IndianRupee className="h-5 w-5" aria-hidden="true" />
              </span>
            </div>
            <p className="mt-3 text-[28px] font-extrabold tracking-tight tabular-nums text-[#101828] dark:text-[#F8FAFC]">
              {formatCurrency(todaySalesTotal, currency)}
            </p>
            <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
              {t.ledger.sales.totalCount}: {todaySalesCount}
              {todayCreditSalesTotal > 0
                ? ` · ${t.common.paymentMethods.cash}/${t.common.paymentMethods.upi} ${formatCurrency(todayCashReceived, currency)} · ${t.common.paymentMethods.credit} ${formatCurrency(todayCreditSalesTotal, currency)}`
                : ''}
            </p>
          </Card>

          <Card padding="md">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-semibold text-[#64748B] dark:text-[#94A3B8]">
                {t.dashboard.stats.grossProfit}
              </span>
              <span className="flex h-10 w-10 items-center justify-center rounded-[14px] bg-[#F1F5F9] dark:bg-[#1D2939] text-[#101828] dark:text-[#10B981]">
                <TrendingUp className="h-5 w-5" aria-hidden="true" />
              </span>
            </div>
            <p className="mt-3 text-[28px] font-extrabold tracking-tight tabular-nums text-[#047857] dark:text-[#34D399]">
              {formatCurrency(estimatedGrossProfit, currency)}
            </p>
            <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
              {t.dashboard.stats.grossProfitSub} ({formatCurrency(todayCogs, currency)})
            </p>
          </Card>
        </div>
      )}

      {/* Load Error */}
      {loadError ? (
        <Card padding="md" className="border-red-300 dark:border-red-500/40 bg-red-50/70 dark:bg-red-950/25">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-sm text-red-700 dark:text-red-300">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
              <span>{loadError}</span>
            </div>
            <Button variant="outline" size="sm" onClick={() => void loadData()}>
              {t.common.retry}
            </Button>
          </div>
        </Card>
      ) : null}

      {/* Sales List */}
      {loading ? (
        <Card padding="lg">
          <div className="divide-y divide-[#E2E8F0] dark:divide-[#263449]">
            <SkeletonRow />
            <SkeletonRow />
            <SkeletonRow />
          </div>
        </Card>
      ) : sales.length === 0 ? (
        <Card padding="lg" className="py-12 sm:py-16">
          <div className="mx-auto flex max-w-md flex-col items-center text-center">
            <span className="text-4xl leading-none" role="img" aria-label={t.ledger.sales.title}>
              🛒
            </span>
            <h3 className="mt-4 text-xl font-bold text-[#101828] dark:text-[#F8FAFC]">
              {t.ledger.sales.emptyTitle}
            </h3>
            <p className="mt-2 text-[15px] leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
              {t.ledger.sales.emptyBody}
            </p>
            <div className="mt-6">
              <Button
                variant="primary"
                leftIcon={<Plus className="h-4 w-4" />}
                onClick={openModal}
              >
                {t.ledger.sales.addButton}
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="divide-y divide-[#E2E8F0] dark:divide-[#263449]">
            {sales.map((sale) => {
              const itemsText = sale.items
                .map((item) => `${item.quantity} ${item.unit} ${item.name}`)
                .join(', ');
              const waUrl = buildWhatsAppBillUrl({
                shopName: shop?.name ?? t.meta.brandName,
                shopAddress: shop?.address,
                currency,
                sale,
              });

              return (
                <div
                  key={sale.id}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                >
                  <div className="min-w-0">
                    <p className="text-[15px] font-bold text-[#101828] dark:text-[#F8FAFC] truncate">
                      {itemsText || t.ledger.sales.title}
                    </p>
                    <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                      <span>{formatDateTime(sale.sale_date, language)}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{formatPaymentMethod(sale.payment_method, language)}</span>
                      {sale.customer_name ? (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="font-semibold text-[#101828] dark:text-slate-200">
                            {sale.customer_name}
                          </span>
                        </>
                      ) : null}
                      {sale.discount > 0 ? (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span>{t.common.discount} {formatCurrency(sale.discount, currency)}</span>
                        </>
                      ) : null}
                      {sale.notes ? (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span>{sale.notes}</span>
                        </>
                      ) : null}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end shrink-0">
                    <p className="text-lg font-extrabold tabular-nums text-[#047857] dark:text-[#34D399]">
                      +{formatCurrency(sale.total_amount, currency)}
                    </p>
                    <div className="flex items-center gap-1">
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={t.ledger.shareReceipt}
                        title={t.ledger.shareReceipt}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#059669] hover:bg-[#10B981]/10 dark:text-[#34D399]"
                      >
                        <MessageCircle className="h-4 w-4" />
                      </a>
                      <button
                        type="button"
                        onClick={() => openEditModal(sale)}
                        aria-label={t.common.edit}
                        title={t.common.edit}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#64748B] hover:bg-slate-100 hover:text-[#101828] dark:text-slate-400 dark:hover:bg-[#1D2939] dark:hover:text-white"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingSale(sale)}
                        aria-label={t.common.delete}
                        title={t.common.delete}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Manual Sale Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingSaleId(null);
        }}
        title={editingSaleId ? t.ledger.sales.editModalTitle : t.ledger.sales.modalTitle}
        description={t.ledger.sales.subtitle}
        maxWidthClass="sm:max-w-2xl"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setModalOpen(false);
                setEditingSaleId(null);
              }}
            >
              {t.common.cancel}
            </Button>
            <Button
              variant="primary"
              loading={saving}
              onClick={(e) => void handleSubmit(e)}
            >
              {editingSaleId ? t.common.save : t.common.confirm}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSubmit} className="space-y-5 py-1" noValidate>
          <div className="space-y-3">
            {lines.map((line, index) => {
              const selectedProduct = products.find((p) => p.id === line.productId);
              return (
                <div
                  key={line.key}
                  className="rounded-[16px] border border-[#E2E8F0] dark:border-[#263449] bg-[#F8FAFC] dark:bg-[#101828] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#64748B] dark:text-[#94A3B8]">
                      {t.common.item} {index + 1}
                    </span>
                    {lines.length > 1 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setLines((prev) => prev.filter((item) => item.key !== line.key))
                        }
                        aria-label={`${t.common.delete} ${index + 1}`}
                        className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{t.common.delete}</span>
                      </button>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">
                      {t.ledger.fields.selectProduct}
                    </label>
                    <select
                      value={line.productId}
                      onChange={(e) => handleProductSelect(line.key, e.target.value)}
                      className="min-h-[48px] rounded-[14px] border border-[#CBD5E1] dark:border-[#29384D] bg-white dark:bg-[#162033] px-3.5 text-[15px] text-[#101828] dark:text-[#F8FAFC] focus:border-[#10B981] focus:outline-none focus:ring-2 focus:ring-[#10B981]/20"
                    >
                      <option value="">{t.ledger.fields.customItem}</option>
                      {products.map((prod) => (
                        <option key={prod.id} value={prod.id}>
                          {prod.name} — {prod.available_stock} {prod.unit} ({formatCurrency(prod.selling_price, currency)})
                        </option>
                      ))}
                    </select>
                  </div>

                  {!line.productId ? (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="sm:col-span-2">
                        <Input
                          label={t.ledger.fields.itemName}
                          placeholder={t.ledger.fields.itemNamePlaceholder}
                          value={line.customName}
                          onChange={(e) =>
                            updateLine(line.key, { customName: e.target.value })
                          }
                        />
                      </div>
                      <Input
                        label={t.common.unit}
                        placeholder="kg / pcs"
                        value={line.customUnit}
                        onChange={(e) =>
                          updateLine(line.key, { customUnit: e.target.value })
                        }
                      />
                    </div>
                  ) : null}

                  <div className="grid grid-cols-2 gap-3">
                    <Input
                      label={`${t.common.quantity}${selectedProduct ? ` (${selectedProduct.unit})` : ''}`}
                      type="number"
                      inputMode="decimal"
                      min={0.001}
                      step="0.001"
                      value={line.quantity}
                      onChange={(e) => updateLine(line.key, { quantity: e.target.value })}
                      helperText={
                        selectedProduct
                          ? `${t.common.stock}: ${selectedProduct.available_stock} ${selectedProduct.unit}`
                          : undefined
                      }
                      className="tabular-nums"
                    />
                    <Input
                      label={t.ledger.fields.unitPrice}
                      type="number"
                      inputMode="decimal"
                      min={0.01}
                      step="0.01"
                      placeholder="0"
                      value={line.unitPrice}
                      onChange={(e) => updateLine(line.key, { unitPrice: e.target.value })}
                      className="tabular-nums"
                    />
                  </div>
                </div>
              );
            })}

            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => setLines((prev) => [...prev, createEmptyLine()])}
            >
              {t.voice.addAnotherItem}
            </Button>
          </div>

          {/* Payment Method */}
          <div className="space-y-2">
            <span className="block text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">
              {t.common.paymentMethod}
            </span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {PAYMENT_OPTION_IDS.map((optId) => (
                <button
                  key={optId}
                  type="button"
                  onClick={() => setPaymentMethod(optId)}
                  className={`min-h-[44px] rounded-[14px] border text-sm font-semibold transition-colors ${
                    paymentMethod === optId
                      ? 'border-[#10B981] bg-[#10B981]/12 text-[#047857] dark:text-[#34D399]'
                      : 'border-[#E2E8F0] dark:border-[#263449] bg-white dark:bg-[#101828] text-[#475569] dark:text-[#CBD5E1]'
                  }`}
                >
                  {formatPaymentMethod(optId, language)}
                </button>
              ))}
            </div>
          </div>

          <datalist id="sales-khata-customers">
            {customers.map((c) => (
              <option key={c.id} value={c.name} />
            ))}
          </datalist>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label={`${t.ledger.fields.customerName} (${paymentMethod === 'credit' ? t.common.required : t.common.optional})`}
              list="sales-khata-customers"
              placeholder={t.ledger.fields.customerPlaceholder}
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
            />
            <Input
              label={`${t.common.discount} (${t.common.optional})`}
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
              className="tabular-nums"
            />
          </div>

          <Input
            label={`${t.common.notes} (${t.common.optional})`}
            placeholder={t.common.notes}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />

          {formError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[14px] border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-700 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          ) : null}
        </form>
      </Modal>

      {/* Delete Sale Confirmation Modal */}
      <Modal
        open={Boolean(deletingSale)}
        onClose={() => setDeletingSale(null)}
        title={t.common.confirmDeleteTitle}
        description={t.ledger.deleteConfirmBody}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeletingSale(null)} disabled={deleting}>
              {t.common.cancel}
            </Button>
            <Button
              variant="danger"
              loading={deleting}
              leftIcon={<Trash2 className="h-4 w-4" />}
              onClick={() => void handleDeleteSale()}
            >
              {t.common.yesDelete}
            </Button>
          </>
        }
      >
        {deletingSale ? (
          <p className="text-sm text-[#475569] dark:text-slate-300">
            <strong className="text-[#101828] dark:text-white">
              {formatCurrency(deletingSale.total_amount, currency)}
            </strong>{' '}
            ({formatPaymentMethod(deletingSale.payment_method, language)})
          </p>
        ) : null}
      </Modal>

      {/* Undo Last Entry Confirmation Modal */}
      <Modal
        open={undoOpen}
        onClose={() => setUndoOpen(false)}
        title={t.common.confirmUndoTitle}
        description={t.ledger.deleteConfirmBody}
        footer={
          <>
            <Button variant="ghost" onClick={() => setUndoOpen(false)} disabled={undoing}>
              {t.common.cancel}
            </Button>
            <Button
              variant="danger"
              loading={undoing}
              leftIcon={<Undo2 className="h-4 w-4" />}
              onClick={() => void handleUndoLast()}
            >
              {t.common.yesUndo}
            </Button>
          </>
        }
      >
        <p className="text-sm text-[#475569] dark:text-slate-300">
          {t.ledger.deleteConfirmBody}
        </p>
      </Modal>
    </div>
  );
}
