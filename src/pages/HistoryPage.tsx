import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  BookUser,
  History,
  Keyboard,
  Mic,
  PenLine,
  Receipt,
  RefreshCw,
  Search,
  ShoppingBag,
  TrendingUp,
  Undo2,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { Button, Card, Input, Modal, Skeleton, useToast } from '../design-system';
import { useTranslation } from '../i18n';
import {
  fetchProducts,
  fetchTransactionHistoryApi,
  undoLastTransactionApi,
  undoTransactionByIdApi,
  updateExpenseApi,
  updatePurchaseApi,
  updateSaleApi,
  type AuditHistoryItem,
  type AuditSource,
  type ProductItem,
  type TransactionHistoryResponse,
} from '../services/api';
import { formatCurrency, formatDateTime, formatPaymentMethod } from '../utils/format';

export interface HistoryPageProps {
  onTransactionChanged: () => void;
}

const EXPENSE_CATEGORIES = [
  'Electricity',
  'Rent',
  'Staff Salary',
  'Transport & Delivery',
  'Tea & Snacks',
  'Packaging',
  'Maintenance',
  'Miscellaneous',
];

interface EditFormState {
  // Common
  paymentMethod: string;
  notes: string;
  // Sale / Purchase
  productId: string;
  itemName: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  customerName: string;
  supplierName: string;
  // Expense
  category: string;
  description: string;
  amount: string;
}

function buildEditFormState(item: AuditHistoryItem): EditFormState {
  if (item.editableSale) {
    const first = item.editableSale.items?.[0];
    return {
      paymentMethod: item.editableSale.payment_method || 'cash',
      notes: item.editableSale.notes ?? '',
      productId: first?.product_id ?? '',
      itemName: first?.name ?? item.description,
      quantity: String(first?.quantity ?? 1),
      unit: first?.unit ?? 'pcs',
      unitPrice: String(first?.unit_price ?? item.editableSale.total_amount),
      customerName: item.editableSale.customer_name ?? '',
      supplierName: '',
      category: '',
      description: '',
      amount: String(item.editableSale.total_amount),
    };
  }
  if (item.editablePurchase) {
    const first = item.editablePurchase.items?.[0];
    return {
      paymentMethod: item.editablePurchase.payment_method || 'cash',
      notes: item.editablePurchase.notes ?? '',
      productId: first?.product_id ?? '',
      itemName: first?.name ?? item.description,
      quantity: String(first?.quantity ?? 1),
      unit: first?.unit ?? 'pcs',
      unitPrice: String(first?.unit_cost ?? item.editablePurchase.total_amount),
      customerName: '',
      supplierName: item.editablePurchase.supplier_name ?? 'Local Supplier',
      category: '',
      description: '',
      amount: String(item.editablePurchase.total_amount),
    };
  }
  return {
    paymentMethod: item.editableExpense?.payment_method || 'cash',
    notes: '',
    productId: '',
    itemName: '',
    quantity: '1',
    unit: 'entry',
    unitPrice: '0',
    customerName: '',
    supplierName: '',
    category: item.editableExpense?.category ?? 'Miscellaneous',
    description: item.editableExpense?.description ?? item.description,
    amount: String(item.editableExpense?.amount ?? item.amount),
  };
}

export function HistoryPage({ onTransactionChanged }: HistoryPageProps) {
  const navigate = useNavigate();
  const { accessToken, shop } = useAuth();
  const { language, t } = useTranslation();
  const { toast } = useToast();
  const currency = shop?.currency ?? 'INR';

  const [historyData, setHistoryData] = useState<TransactionHistoryResponse | null>(null);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [sourceFilter, setSourceFilter] = useState<AuditSource | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Undo modal (specific transaction or last transaction)
  const [undoTarget, setUndoTarget] = useState<AuditHistoryItem | null>(null);
  const [undoLastOpen, setUndoLastOpen] = useState(false);
  const [undoing, setUndoing] = useState(false);

  // Edit modal
  const [editTarget, setEditTarget] = useState<AuditHistoryItem | null>(null);
  const [editForm, setEditForm] = useState<EditFormState | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const loadHistory = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const [histRes, prodRes] = await Promise.all([
        fetchTransactionHistoryApi(accessToken, { limit: 100 }),
        fetchProducts(accessToken).catch(() => null),
      ]);
      setHistoryData(histRes);
      if (prodRes) {
        setProducts(prodRes.products);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setLoading(false);
    }
  }, [accessToken, t.common.somethingWentWrong]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const filteredItems = useMemo(() => {
    const items = historyData?.items ?? [];
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (sourceFilter !== 'all' && item.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        item.description.toLowerCase().includes(q) ||
        (item.original_transcript?.toLowerCase().includes(q) ?? false) ||
        (item.customer_name?.toLowerCase().includes(q) ?? false) ||
        item.type.toLowerCase().includes(q)
      );
    });
  }, [historyData, sourceFilter, searchQuery]);

  const handleConfirmUndoItem = async () => {
    if (!accessToken || !undoTarget) return;
    setUndoing(true);
    try {
      const res = await undoTransactionByIdApi(accessToken, undoTarget.id);
      setUndoTarget(null);
      toast({
        variant: 'success',
        title: t.history.undoSuccessToast,
        description: res.message,
      });
      onTransactionChanged();
      await loadHistory();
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

  const handleConfirmUndoLast = async () => {
    if (!accessToken) return;
    setUndoing(true);
    try {
      const res = await undoLastTransactionApi(accessToken);
      setUndoLastOpen(false);
      toast({
        variant: 'success',
        title: t.history.undoSuccessToast,
        description: res.message,
      });
      onTransactionChanged();
      await loadHistory();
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

  const openEditModal = (item: AuditHistoryItem) => {
    setEditTarget(item);
    setEditForm(buildEditFormState(item));
  };

  const handleEditProductChange = (productId: string) => {
    if (!editForm || !editTarget) return;
    const prod = products.find((p) => p.id === productId);
    if (!prod) {
      setEditForm({ ...editForm, productId: '' });
      return;
    }
    const price = editTarget.editableSale ? prod.selling_price : prod.purchase_price;
    setEditForm({
      ...editForm,
      productId: prod.id,
      itemName: prod.name,
      unit: prod.unit,
      unitPrice: String(price),
    });
  };

  const handleSaveEdit = async () => {
    if (!accessToken || !editTarget || !editForm) return;
    setSavingEdit(true);
    try {
      if (editTarget.editableSale) {
        const qty = Number(editForm.quantity);
        const unitPrice = Number(editForm.unitPrice);
        if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(unitPrice) || unitPrice <= 0) {
          throw new Error(t.voice.trust.reasons.missing_amount);
        }
        const remainingItems = (editTarget.editableSale.items ?? []).slice(1).map((li) => ({
          productId: li.product_id ?? undefined,
          name: li.name,
          unit: li.unit,
          quantity: li.quantity,
          unitPrice: li.unit_price,
        }));
        const res = await updateSaleApi(accessToken, editTarget.editableSale.id, {
          items: [
            {
              productId: editForm.productId || undefined,
              name: editForm.itemName.trim(),
              unit: editForm.unit.trim() || 'pcs',
              quantity: qty,
              unitPrice,
            },
            ...remainingItems,
          ],
          paymentMethod: editForm.paymentMethod as 'cash' | 'upi' | 'card' | 'credit' | 'mixed',
          customerName: editForm.customerName.trim() || undefined,
          notes: editForm.notes.trim() || undefined,
        });
        toast({
          variant: 'success',
          title: t.history.editSuccessToast,
          description: res.message,
        });
      } else if (editTarget.editablePurchase) {
        const qty = Number(editForm.quantity);
        const unitCost = Number(editForm.unitPrice);
        if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(unitCost) || unitCost <= 0) {
          throw new Error(t.voice.trust.reasons.missing_amount);
        }
        const remainingItems = (editTarget.editablePurchase.items ?? []).slice(1).map((li) => ({
          productId: li.product_id ?? undefined,
          name: li.name,
          unit: li.unit,
          quantity: li.quantity,
          unitCost: li.unit_cost,
        }));
        const res = await updatePurchaseApi(accessToken, editTarget.editablePurchase.id, {
          supplierName: editForm.supplierName.trim() || 'Local Supplier',
          items: [
            {
              productId: editForm.productId || undefined,
              name: editForm.itemName.trim(),
              unit: editForm.unit.trim() || 'pcs',
              quantity: qty,
              unitCost,
            },
            ...remainingItems,
          ],
          paymentMethod: editForm.paymentMethod as 'cash' | 'upi' | 'bank_transfer' | 'credit',
          notes: editForm.notes.trim() || undefined,
        });
        toast({
          variant: 'success',
          title: t.history.editSuccessToast,
          description: res.message,
        });
      } else if (editTarget.editableExpense) {
        const amount = Number(editForm.amount);
        if (!Number.isFinite(amount) || amount <= 0) {
          throw new Error(t.voice.trust.reasons.missing_amount);
        }
        const res = await updateExpenseApi(accessToken, editTarget.editableExpense.id, {
          category: editForm.category || 'Miscellaneous',
          description: editForm.description.trim(),
          amount,
          paymentMethod: editForm.paymentMethod as 'cash' | 'upi' | 'card' | 'bank_transfer',
        });
        toast({
          variant: 'success',
          title: t.history.editSuccessToast,
          description: res.message,
        });
      }

      setEditTarget(null);
      setEditForm(null);
      onTransactionChanged();
      await loadHistory();
    } catch (err) {
      toast({
        variant: 'error',
        title: t.common.somethingWentWrong,
        description: err instanceof Error ? err.message : t.common.tryAgain,
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const counts = historyData?.counts ?? { all: 0, voice: 0, typed: 0, manual: 0 };

  const sourceFilters: { id: AuditSource | 'all'; label: string; count: number }[] = [
    { id: 'all', label: t.history.filters.all, count: counts.all },
    { id: 'voice', label: t.history.filters.voice, count: counts.voice },
    { id: 'typed', label: t.history.filters.typed, count: counts.typed },
    { id: 'manual', label: t.history.filters.manual, count: counts.manual },
  ];

  const getTypeIcon = (type: AuditHistoryItem['type']) => {
    switch (type) {
      case 'sale':
        return TrendingUp;
      case 'purchase':
        return ShoppingBag;
      case 'expense':
        return Receipt;
      case 'credit_payment':
        return BookUser;
      default:
        return History;
    }
  };

  const getSourceIcon = (source: AuditSource) => {
    if (source === 'voice') return Mic;
    if (source === 'typed') return Keyboard;
    return PenLine;
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight text-[#101828] sm:text-3xl dark:text-white">
            {t.history.title}
          </h2>
          <p className="mt-1 text-sm text-[#64748B] dark:text-slate-400">
            {t.history.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => void loadHistory()}
            disabled={loading}
          >
            {t.common.refresh}
          </Button>
          {counts.all > 0 && (
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Undo2 className="h-4 w-4" />}
              onClick={() => setUndoLastOpen(true)}
            >
              {t.common.undoLast}
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Mic className="h-4 w-4" />}
            onClick={() => navigate('/voice')}
          >
            {t.history.goToVoiceCta}
          </Button>
        </div>
      </div>

      {/* Filter bar: source tabs + search */}
      <Card padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {sourceFilters.map((f) => {
            const active = sourceFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setSourceFilter(f.id)}
                className={`min-h-[42px] rounded-xl px-3.5 text-sm font-semibold transition-all ${
                  active
                    ? 'bg-[#101828] text-white shadow-sm dark:bg-[#10B981] dark:text-[#101828]'
                    : 'border border-slate-200 bg-white text-[#1E293B] hover:border-slate-300 dark:border-slate-700 dark:bg-[#162033] dark:text-slate-200'
                }`}
              >
                <span>{f.label}</span>
                <span className="ml-1.5 tabular-nums opacity-75">({f.count})</span>
              </button>
            );
          })}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.history.searchPlaceholder}
            className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-[#F8FAFC] pl-10 pr-4 text-sm text-[#101828] placeholder:text-[#94A3B8] outline-none transition-colors focus:border-[#10B981] focus:bg-white focus:ring-2 focus:ring-[#10B981]/20 dark:border-slate-700 dark:bg-[#101828] dark:text-white dark:focus:bg-[#101828]"
          />
        </div>
      </Card>

      {/* Error state */}
      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-rose-500/30 bg-rose-50 p-4 text-sm text-rose-900 dark:bg-rose-950/40 dark:text-rose-100"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{error}</span>
          </div>
          <Button variant="secondary" size="sm" onClick={() => void loadHistory()}>
            {t.common.retry}
          </Button>
        </div>
      )}

      {/* Loading skeleton */}
      {loading && (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((idx) => (
            <Card key={idx} padding="md">
              <div className="flex items-center justify-between gap-4">
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-5 w-48" />
                  <Skeleton className="h-4 w-64" />
                </div>
                <Skeleton className="h-6 w-24" />
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Empty states */}
      {!loading && !error && filteredItems.length === 0 && (
        <Card padding="lg" className="py-12 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F8FAFC] text-[#10B981] dark:bg-[#101828]">
            <History className="h-7 w-7" />
          </span>
          <h3 className="mt-4 text-lg font-bold text-[#101828] dark:text-white">
            {counts.all === 0 ? t.history.emptyTitle : t.history.emptyFilteredTitle}
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[#64748B] dark:text-slate-400">
            {counts.all === 0 ? t.history.emptyBody : t.history.emptyFilteredBody}
          </p>
          {counts.all === 0 && (
            <div className="mt-5 flex justify-center">
              <Button
                variant="primary"
                leftIcon={<Mic className="h-4 w-4" />}
                onClick={() => navigate('/voice')}
              >
                {t.history.goToVoiceCta}
              </Button>
            </div>
          )}
        </Card>
      )}

      {/* Audit log entries */}
      {!loading && !error && filteredItems.length > 0 && (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const TypeIcon = getTypeIcon(item.type);
            const SourceIcon = getSourceIcon(item.source);
            const isInflow = item.direction === 'in';

            return (
              <Card key={item.id} padding="md" className="space-y-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        isInflow
                          ? 'bg-[#10B981]/12 text-[#059669] dark:text-[#34D399]'
                          : 'bg-slate-100 text-[#101828] dark:bg-[#101828] dark:text-slate-200'
                      }`}
                    >
                      <TypeIcon className="h-5 w-5" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold leading-snug text-[#101828] dark:text-white">
                        {item.description}
                      </p>

                      {/* Clean unboxed metadata separated by middle dots */}
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#64748B] dark:text-slate-400">
                        <span className="inline-flex items-center gap-1 font-semibold text-[#1E293B] dark:text-slate-200">
                          <SourceIcon className="h-3.5 w-3.5 text-[#10B981]" />
                          {t.history.sources[item.source]}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatDateTime(item.occurred_at, language)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatPaymentMethod(item.payment_method, language)}</span>
                        {item.customer_name && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-[#1E293B] dark:text-slate-200">
                              {item.customer_name}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right side: amount + actions */}
                  <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                    <p
                      className={`text-lg font-extrabold tabular-nums ${
                        isInflow
                          ? 'text-[#059669] dark:text-[#34D399]'
                          : 'text-[#101828] dark:text-white'
                      }`}
                    >
                      {isInflow ? '+' : '-'}
                      {formatCurrency(item.amount, currency)}
                    </p>

                    <div className="flex items-center gap-2">
                      {item.canEdit && (
                        <Button
                          variant="outline"
                          size="sm"
                          leftIcon={<PenLine className="h-3.5 w-3.5" />}
                          onClick={() => openEditModal(item)}
                        >
                          {t.history.editAction}
                        </Button>
                      )}
                      {item.canUndo && (
                        <Button
                          variant="ghost"
                          size="sm"
                          leftIcon={<Undo2 className="h-3.5 w-3.5" />}
                          onClick={() => setUndoTarget(item)}
                          className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-950/40"
                        >
                          {t.history.undoAction}
                        </Button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Original spoken/typed transcript */}
                {item.original_transcript && (
                  <div className="rounded-xl bg-[#F8FAFC] px-3.5 py-2.5 text-xs leading-relaxed text-[#475569] dark:bg-[#101828] dark:text-slate-300">
                    <span className="font-semibold text-[#101828] dark:text-white">
                      {t.history.transcriptLabel}:{' '}
                    </span>
                    <span>“{item.original_transcript}”</span>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Undo Specific Entry Modal */}
      <Modal
        open={undoTarget !== null}
        onClose={() => !undoing && setUndoTarget(null)}
        title={t.history.confirmUndoTitle}
        description={undoTarget?.description}
        footer={
          <>
            <Button variant="ghost" onClick={() => setUndoTarget(null)} disabled={undoing}>
              {t.common.cancel}
            </Button>
            <Button
              variant="danger"
              loading={undoing}
              leftIcon={<Undo2 className="h-4 w-4" />}
              onClick={() => void handleConfirmUndoItem()}
            >
              {t.common.yesUndo}
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm text-[#475569] dark:text-slate-300">
          <p className="leading-relaxed">{t.history.confirmUndoBody}</p>
          {undoTarget && (
            <div className="rounded-xl bg-[#F8FAFC] p-3 text-xs dark:bg-[#101828]">
              <p className="font-bold text-[#101828] dark:text-white">
                {undoTarget.description} · {formatCurrency(undoTarget.amount, currency)}
              </p>
              {undoTarget.original_transcript && (
                <p className="mt-1 text-[#64748B] dark:text-slate-400">
                  “{undoTarget.original_transcript}”
                </p>
              )}
            </div>
          )}
        </div>
      </Modal>

      {/* Undo Last Entry Modal */}
      <Modal
        open={undoLastOpen}
        onClose={() => !undoing && setUndoLastOpen(false)}
        title={t.common.confirmUndoTitle}
        description={t.history.confirmUndoBody}
        footer={
          <>
            <Button variant="ghost" onClick={() => setUndoLastOpen(false)} disabled={undoing}>
              {t.common.cancel}
            </Button>
            <Button
              variant="danger"
              loading={undoing}
              leftIcon={<Undo2 className="h-4 w-4" />}
              onClick={() => void handleConfirmUndoLast()}
            >
              {t.common.yesUndo}
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-[#475569] dark:text-slate-300">
          {t.history.confirmUndoBody}
        </p>
      </Modal>

      {/* Edit Transaction Modal */}
      <Modal
        open={editTarget !== null && editForm !== null}
        onClose={() => !savingEdit && setEditTarget(null)}
        title={t.history.editModalTitle}
        description={editTarget?.original_transcript ? `“${editTarget.original_transcript}”` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditTarget(null)} disabled={savingEdit}>
              {t.common.cancel}
            </Button>
            <Button
              variant="primary"
              loading={savingEdit}
              onClick={() => void handleSaveEdit()}
            >
              {t.common.save}
            </Button>
          </>
        }
      >
        {editTarget && editForm && (
          <div className="space-y-4">
            {(editTarget.editableSale || editTarget.editablePurchase) && (
              <>
                {editTarget.editablePurchase && (
                  <Input
                    label={t.ledger.fields.supplierName}
                    value={editForm.supplierName}
                    onChange={(e) => setEditForm({ ...editForm, supplierName: e.target.value })}
                  />
                )}

                {products.length > 0 && (
                  <div className="space-y-1.5">
                    <label className="block text-sm font-semibold text-[#1E293B] dark:text-slate-200">
                      {t.ledger.fields.selectProduct}
                    </label>
                    <select
                      value={editForm.productId}
                      onChange={(e) => handleEditProductChange(e.target.value)}
                      className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-[#1E293B] outline-none focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/20 dark:border-slate-700 dark:bg-[#101828] dark:text-slate-100"
                    >
                      <option value="">{t.ledger.fields.customItem}</option>
                      {products.map((prod) => (
                        <option key={prod.id} value={prod.id}>
                          {prod.name} — {prod.available_stock} {prod.unit}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <Input
                  label={t.ledger.fields.itemName}
                  value={editForm.itemName}
                  onChange={(e) => setEditForm({ ...editForm, itemName: e.target.value })}
                />

                <div className="grid grid-cols-2 gap-3">
                  <Input
                    label={`${t.common.quantity} (${editForm.unit || 'pcs'})`}
                    type="number"
                    step="any"
                    min="0.01"
                    value={editForm.quantity}
                    onChange={(e) => setEditForm({ ...editForm, quantity: e.target.value })}
                  />
                  <Input
                    label={`${t.ledger.fields.unitPrice} (${currency})`}
                    type="number"
                    step="any"
                    min="0.01"
                    value={editForm.unitPrice}
                    onChange={(e) => setEditForm({ ...editForm, unitPrice: e.target.value })}
                  />
                </div>

                {editTarget.editableSale && (
                  <Input
                    label={`${t.ledger.fields.customerName} (${t.common.optional})`}
                    value={editForm.customerName}
                    onChange={(e) => setEditForm({ ...editForm, customerName: e.target.value })}
                  />
                )}

                <div className="space-y-1.5">
                  <label className="block text-sm font-semibold text-[#1E293B] dark:text-slate-200">
                    {t.common.paymentMethod}
                  </label>
                  <select
                    value={editForm.paymentMethod}
                    onChange={(e) => setEditForm({ ...editForm, paymentMethod: e.target.value })}
                    className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-[#1E293B] outline-none focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/20 dark:border-slate-700 dark:bg-[#101828] dark:text-slate-100"
                  >
                    <option value="cash">{t.common.paymentMethods.cash}</option>
                    <option value="upi">{t.common.paymentMethods.upi}</option>
                    {editTarget.editableSale ? (
                      <>
                        <option value="card">{t.common.paymentMethods.card}</option>
                        <option value="credit">{t.common.paymentMethods.credit}</option>
                      </>
                    ) : (
                      <>
                        <option value="bank_transfer">
                          {t.common.paymentMethods.bank_transfer}
                        </option>
                        <option value="credit">{t.common.paymentMethods.credit}</option>
                      </>
                    )}
                  </select>
                </div>

                <Input
                  label={`${t.common.notes} (${t.common.optional})`}
                  value={editForm.notes}
                  onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                />
              </>
            )}

            {editTarget.editableExpense && (
              <>
                <div className="space-y-1.5">
                  <label className="block text-sm font-semibold text-[#1E293B] dark:text-slate-200">
                    {t.ledger.fields.expenseCategory}
                  </label>
                  <select
                    value={editForm.category}
                    onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
                    className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-[#1E293B] outline-none focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/20 dark:border-slate-700 dark:bg-[#101828] dark:text-slate-100"
                  >
                    {!EXPENSE_CATEGORIES.includes(editForm.category) && editForm.category && (
                      <option value={editForm.category}>{editForm.category}</option>
                    )}
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <Input
                  label={t.ledger.fields.expenseDescription}
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                />

                <Input
                  label={`${t.common.amount} (${currency})`}
                  type="number"
                  step="any"
                  min="0.01"
                  value={editForm.amount}
                  onChange={(e) => setEditForm({ ...editForm, amount: e.target.value })}
                />

                <div className="space-y-1.5">
                  <label className="block text-sm font-semibold text-[#1E293B] dark:text-slate-200">
                    {t.common.paymentMethod}
                  </label>
                  <select
                    value={editForm.paymentMethod}
                    onChange={(e) => setEditForm({ ...editForm, paymentMethod: e.target.value })}
                    className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-[#1E293B] outline-none focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/20 dark:border-slate-700 dark:bg-[#101828] dark:text-slate-100"
                  >
                    <option value="cash">{t.common.paymentMethods.cash}</option>
                    <option value="upi">{t.common.paymentMethods.upi}</option>
                    <option value="card">{t.common.paymentMethods.card}</option>
                    <option value="bank_transfer">{t.common.paymentMethods.bank_transfer}</option>
                  </select>
                </div>
              </>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
