import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Boxes,
  Mic,
  Pencil,
  Plus,
  ShoppingBag,
  Trash2,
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
  createPurchaseApi,
  deletePurchaseApi,
  fetchProducts,
  fetchPurchases,
  undoLastTransactionApi,
  updatePurchaseApi,
  type ProductItem,
  type PurchaseRecord,
} from '../services/api';
import {
  formatCurrency,
  formatDateTime,
  formatPaymentMethod,
} from '../utils/format';

export interface PurchasesPageProps {
  onOpenVoice: () => void;
  onTransactionSaved: (summary: { title: string; subtitle: string }) => void;
}

interface PurchaseDraftLine {
  key: string;
  productId: string;
  customName: string;
  customUnit: string;
  quantity: string;
  unitCost: string;
}

const PAYMENT_OPTION_IDS = ['cash', 'upi', 'bank_transfer', 'credit'] as const;

function createEmptyLine(): PurchaseDraftLine {
  return {
    key: `pline_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    productId: '',
    customName: '',
    customUnit: 'pcs',
    quantity: '1',
    unitCost: '',
  };
}

export function PurchasesPage({ onOpenVoice, onTransactionSaved }: PurchasesPageProps) {
  const { accessToken, shop } = useAuth();
  const { toast } = useToast();
  const { t, language } = useTranslation();
  const currency = shop?.currency ?? 'INR';

  const [purchases, setPurchases] = useState<PurchaseRecord[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [todayPurchasesTotal, setTodayPurchasesTotal] = useState(0);
  const [todayPurchasesCount, setTodayPurchasesCount] = useState(0);
  const [totalInventoryValue, setTotalInventoryValue] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPurchaseId, setEditingPurchaseId] = useState<string | null>(null);
  const [supplierName, setSupplierName] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [lines, setLines] = useState<PurchaseDraftLine[]>([createEmptyLine()]);
  const [paymentMethod, setPaymentMethod] = useState<
    'cash' | 'upi' | 'bank_transfer' | 'credit'
  >('cash');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Delete & Undo state
  const [deletingPurchase, setDeletingPurchase] = useState<PurchaseRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [undoOpen, setUndoOpen] = useState(false);
  const [undoing, setUndoing] = useState(false);

  const loadData = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setLoadError('');
    try {
      const [purchasesRes, productsRes] = await Promise.all([
        fetchPurchases(accessToken),
        fetchProducts(accessToken),
      ]);
      setPurchases(purchasesRes.purchases);
      setTodayPurchasesTotal(purchasesRes.todayPurchasesTotal);
      setTodayPurchasesCount(purchasesRes.todayPurchasesCount);
      setTotalInventoryValue(purchasesRes.totalInventoryValue);
      setProducts(productsRes.products);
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
    setEditingPurchaseId(null);
    setSupplierName('');
    setInvoiceNumber('');
    setLines([createEmptyLine()]);
    setPaymentMethod('cash');
    setNotes('');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (purchase: PurchaseRecord) => {
    setEditingPurchaseId(purchase.id);
    setSupplierName(purchase.supplier_name);
    setInvoiceNumber(purchase.invoice_number ?? '');
    setLines(
      purchase.items.length > 0
        ? purchase.items.map((item, idx) => ({
            key: `pedit_${purchase.id}_${idx}`,
            productId: item.product_id ?? '',
            customName: item.product_id ? '' : item.name,
            customUnit: item.unit || 'pcs',
            quantity: String(item.quantity),
            unitCost: String(item.unit_cost),
          }))
        : [createEmptyLine()]
    );
    setPaymentMethod(
      purchase.payment_method === 'upi' ||
        purchase.payment_method === 'bank_transfer' ||
        purchase.payment_method === 'credit'
        ? purchase.payment_method
        : 'cash'
    );
    setNotes(purchase.notes ?? '');
    setFormError('');
    setModalOpen(true);
  };

  const updateLine = (key: string, patch: Partial<PurchaseDraftLine>) => {
    setLines((prev) =>
      prev.map((line) => (line.key === key ? { ...line, ...patch } : line))
    );
  };

  const handleProductSelect = (key: string, productId: string) => {
    const found = products.find((p) => p.id === productId);
    updateLine(key, {
      productId,
      unitCost: found ? String(found.purchase_price) : '',
    });
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!accessToken) return;
    setFormError('');

    if (supplierName.trim().length < 2) {
      setFormError('Please enter the supplier or wholesaler name.');
      return;
    }

    const payloadItems = [];
    for (const line of lines) {
      const qty = Number(line.quantity);
      const cost = Number(line.unitCost);
      if (!Number.isFinite(qty) || qty <= 0) {
        setFormError('Every purchased item needs a quantity greater than 0.');
        return;
      }
      if (!Number.isFinite(cost) || cost <= 0) {
        setFormError('Every item needs a purchase price greater than 0.');
        return;
      }

      if (line.productId) {
        payloadItems.push({
          productId: line.productId,
          quantity: qty,
          unitCost: cost,
        });
      } else {
        const customName = line.customName.trim();
        if (customName.length < 2) {
          setFormError('Pick a product from inventory or type an item name.');
          return;
        }
        payloadItems.push({
          name: customName,
          unit: line.customUnit.trim() || 'pcs',
          quantity: qty,
          unitCost: cost,
        });
      }
    }

    setSaving(true);
    try {
      if (editingPurchaseId) {
        const res = await updatePurchaseApi(accessToken, editingPurchaseId, {
          supplierName: supplierName.trim(),
          invoiceNumber: invoiceNumber.trim() || undefined,
          items: payloadItems,
          paymentMethod,
          notes: notes.trim() || undefined,
        });
        setModalOpen(false);
        setEditingPurchaseId(null);
        toast({
          variant: 'success',
          title: t.ledger.purchases.updatedToast,
          description: res.message,
        });
        await loadData();
      } else {
        const res = await createPurchaseApi(accessToken, {
          supplierName: supplierName.trim(),
          invoiceNumber: invoiceNumber.trim() || undefined,
          items: payloadItems,
          paymentMethod,
          notes: notes.trim() || undefined,
        });

        setModalOpen(false);
        onTransactionSaved({
          title: `${formatCurrency(res.purchase.total_amount, currency)} · ${t.ledger.purchases.addedToast}`,
          subtitle: res.purchase.supplier_name,
        });
        toast({
          variant: 'success',
          title: t.ledger.purchases.addedToast,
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

  const handleDeletePurchase = async () => {
    if (!accessToken || !deletingPurchase) return;
    setDeleting(true);
    try {
      const res = await deletePurchaseApi(accessToken, deletingPurchase.id);
      setDeletingPurchase(null);
      toast({
        variant: 'success',
        title: t.ledger.purchases.deletedToast,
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
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-[#101828] dark:text-[#F8FAFC]">
            {t.ledger.purchases.title}
          </h2>
          <p className="mt-1 text-[15px] text-[#64748B] dark:text-[#94A3B8]">
            {t.ledger.purchases.subtitle}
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
            {t.ledger.purchases.addButton}
          </Button>
        </div>
      </div>

      {/* Backend Summary */}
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
                {t.ledger.purchases.todayTotal}
              </span>
              <span className="flex h-10 w-10 items-center justify-center rounded-[14px] bg-[#F1F5F9] dark:bg-[#1D2939] text-[#101828] dark:text-[#10B981]">
                <ShoppingBag className="h-5 w-5" aria-hidden="true" />
              </span>
            </div>
            <p className="mt-3 text-[28px] font-extrabold tracking-tight tabular-nums text-[#101828] dark:text-[#F8FAFC]">
              {formatCurrency(todayPurchasesTotal, currency)}
            </p>
            <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
              {t.ledger.purchases.totalCount}: {todayPurchasesCount}
            </p>
          </Card>

          <Card padding="md">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-semibold text-[#64748B] dark:text-[#94A3B8]">
                {t.dashboard.stats.inventoryValue}
              </span>
              <span className="flex h-10 w-10 items-center justify-center rounded-[14px] bg-[#10B981]/12 text-[#047857] dark:text-[#34D399]">
                <Boxes className="h-5 w-5" aria-hidden="true" />
              </span>
            </div>
            <p className="mt-3 text-[28px] font-extrabold tracking-tight tabular-nums text-[#101828] dark:text-[#F8FAFC]">
              {formatCurrency(totalInventoryValue, currency)}
            </p>
            <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
              {t.dashboard.stats.inventoryValueSub}
            </p>
          </Card>
        </div>
      )}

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

      {loading ? (
        <Card padding="lg">
          <div className="divide-y divide-[#E2E8F0] dark:divide-[#263449]">
            <SkeletonRow />
            <SkeletonRow />
            <SkeletonRow />
          </div>
        </Card>
      ) : purchases.length === 0 ? (
        <Card padding="lg" className="py-12 sm:py-16">
          <div className="mx-auto flex max-w-md flex-col items-center text-center">
            <span className="text-4xl leading-none" role="img" aria-label={t.ledger.purchases.title}>
              📦
            </span>
            <h3 className="mt-4 text-xl font-bold text-[#101828] dark:text-[#F8FAFC]">
              {t.ledger.purchases.emptyTitle}
            </h3>
            <p className="mt-2 text-[15px] leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
              {t.ledger.purchases.emptyBody}
            </p>
            <div className="mt-6">
              <Button
                variant="primary"
                leftIcon={<Plus className="h-4 w-4" />}
                onClick={openModal}
              >
                {t.ledger.purchases.addButton}
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="divide-y divide-[#E2E8F0] dark:divide-[#263449]">
            {purchases.map((purchase) => {
              const itemsText = purchase.items
                .map((item) => `${item.quantity} ${item.unit} ${item.name}`)
                .join(', ');

              return (
                <div
                  key={purchase.id}
                  className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                >
                  <div className="min-w-0">
                    <p className="text-[15px] font-bold text-[#101828] dark:text-[#F8FAFC] truncate">
                      {purchase.supplier_name}
                      {purchase.invoice_number ? ` · #${purchase.invoice_number}` : ''}
                    </p>
                    <p className="mt-0.5 text-sm text-[#475569] dark:text-[#CBD5E1] truncate">
                      {itemsText}
                    </p>
                    <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                      <span>{formatDateTime(purchase.purchase_date, language)}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{formatPaymentMethod(purchase.payment_method, language)}</span>
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end shrink-0">
                    <p className="text-lg font-extrabold tabular-nums text-[#101828] dark:text-[#F8FAFC]">
                      {formatCurrency(purchase.total_amount, currency)}
                    </p>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(purchase)}
                        aria-label={t.common.edit}
                        title={t.common.edit}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#64748B] hover:bg-slate-100 hover:text-[#101828] dark:text-slate-400 dark:hover:bg-[#1D2939] dark:hover:text-white"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingPurchase(purchase)}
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

      {/* Manual Purchase Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingPurchaseId(null);
        }}
        title={editingPurchaseId ? t.ledger.purchases.editModalTitle : t.ledger.purchases.modalTitle}
        description={t.ledger.purchases.subtitle}
        maxWidthClass="sm:max-w-2xl"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setModalOpen(false);
                setEditingPurchaseId(null);
              }}
            >
              {t.common.cancel}
            </Button>
            <Button
              variant="primary"
              loading={saving}
              onClick={(e) => void handleSubmit(e)}
            >
              {editingPurchaseId ? t.common.save : t.common.confirm}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSubmit} className="space-y-5 py-1" noValidate>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Input
                label={t.ledger.fields.supplierName}
                placeholder={t.ledger.fields.supplierPlaceholder}
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                required
              />
            </div>
            <Input
              label={`${t.billing.invoiceNumber} (${t.common.optional})`}
              placeholder="INV-104"
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
            />
          </div>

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
                          {prod.name} — {t.common.stock}: {prod.available_stock} {prod.unit}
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
                        placeholder="kg / box"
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
                      className="tabular-nums"
                    />
                    <Input
                      label={t.inventory.fields.purchasePrice}
                      type="number"
                      inputMode="decimal"
                      min={0.01}
                      step="0.01"
                      placeholder="0"
                      value={line.unitCost}
                      onChange={(e) => updateLine(line.key, { unitCost: e.target.value })}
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

      {/* Delete Purchase Confirmation Modal */}
      <Modal
        open={Boolean(deletingPurchase)}
        onClose={() => setDeletingPurchase(null)}
        title={t.common.confirmDeleteTitle}
        description={t.ledger.deleteConfirmBody}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeletingPurchase(null)} disabled={deleting}>
              {t.common.cancel}
            </Button>
            <Button
              variant="danger"
              loading={deleting}
              leftIcon={<Trash2 className="h-4 w-4" />}
              onClick={() => void handleDeletePurchase()}
            >
              {t.common.yesDelete}
            </Button>
          </>
        }
      >
        {deletingPurchase ? (
          <p className="text-sm text-[#475569] dark:text-slate-300">
            <strong className="text-[#101828] dark:text-white">
              {deletingPurchase.supplier_name}
            </strong>{' '}
            ({formatCurrency(deletingPurchase.total_amount, currency)})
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
