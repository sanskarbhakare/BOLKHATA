import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, Mic, Pencil, Plus, Trash2, Undo2, Wallet } from 'lucide-react';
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
  createExpenseApi,
  deleteExpenseApi,
  fetchExpenses,
  undoLastTransactionApi,
  updateExpenseApi,
  type ExpenseRecord,
} from '../services/api';
import {
  formatCurrency,
  formatDateTime,
  formatPaymentMethod,
} from '../utils/format';

export interface ExpensesPageProps {
  onOpenVoice: () => void;
  onTransactionSaved: (summary: { title: string; subtitle: string }) => void;
}

const EXPENSE_CATEGORIES = [
  'Rent',
  'Electricity',
  'Staff Wages',
  'Transport',
  'Packaging',
  'Chai & Snacks',
  'Maintenance',
  'Other',
];

const PAYMENT_OPTION_IDS = ['cash', 'upi', 'card', 'bank_transfer'] as const;

export function ExpensesPage({ onOpenVoice, onTransactionSaved }: ExpensesPageProps) {
  const { accessToken, shop } = useAuth();
  const { toast } = useToast();
  const { t, language } = useTranslation();
  const currency = shop?.currency ?? 'INR';

  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [todayExpensesTotal, setTodayExpensesTotal] = useState(0);
  const [todayExpensesCount, setTodayExpensesCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [category, setCategory] = useState('Electricity');
  const [customCategory, setCustomCategory] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<
    'cash' | 'upi' | 'card' | 'bank_transfer'
  >('cash');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Delete & Undo state
  const [deletingExpense, setDeletingExpense] = useState<ExpenseRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [undoOpen, setUndoOpen] = useState(false);
  const [undoing, setUndoing] = useState(false);

  const loadData = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setLoadError('');
    try {
      const res = await fetchExpenses(accessToken);
      setExpenses(res.expenses);
      setTodayExpensesTotal(res.todayExpensesTotal);
      setTodayExpensesCount(res.todayExpensesCount);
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
    setEditingExpenseId(null);
    setCategory('Electricity');
    setCustomCategory('');
    setDescription('');
    setAmount('');
    setPaymentMethod('cash');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (expense: ExpenseRecord) => {
    setEditingExpenseId(expense.id);
    if (EXPENSE_CATEGORIES.includes(expense.category)) {
      setCategory(expense.category);
      setCustomCategory('');
    } else {
      setCategory('Other');
      setCustomCategory(expense.category);
    }
    setDescription(expense.description);
    setAmount(String(expense.amount));
    setPaymentMethod(
      expense.payment_method === 'upi' ||
        expense.payment_method === 'card' ||
        expense.payment_method === 'bank_transfer'
        ? expense.payment_method
        : 'cash'
    );
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!accessToken) return;
    setFormError('');

    const resolvedCategory =
      category === 'Other' ? customCategory.trim() : category;
    if (resolvedCategory.length < 2) {
      setFormError('Please pick or type an expense category.');
      return;
    }

    if (description.trim().length < 2) {
      setFormError('Please add a short note describing this expense.');
      return;
    }

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFormError('Please enter a valid amount greater than 0.');
      return;
    }

    setSaving(true);
    try {
      if (editingExpenseId) {
        const res = await updateExpenseApi(accessToken, editingExpenseId, {
          category: resolvedCategory,
          description: description.trim(),
          amount: numericAmount,
          paymentMethod,
        });
        setModalOpen(false);
        setEditingExpenseId(null);
        toast({
          variant: 'success',
          title: t.ledger.expenses.updatedToast,
          description: res.message,
        });
        await loadData();
      } else {
        const res = await createExpenseApi(accessToken, {
          category: resolvedCategory,
          description: description.trim(),
          amount: numericAmount,
          paymentMethod,
        });

        setModalOpen(false);
        onTransactionSaved({
          title: `${formatCurrency(res.expense.amount, currency)} · ${t.ledger.expenses.addedToast}`,
          subtitle: `${res.expense.category} · ${res.expense.description}`,
        });
        toast({
          variant: 'success',
          title: t.ledger.expenses.addedToast,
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

  const handleDeleteExpense = async () => {
    if (!accessToken || !deletingExpense) return;
    setDeleting(true);
    try {
      const res = await deleteExpenseApi(accessToken, deletingExpense.id);
      setDeletingExpense(null);
      toast({
        variant: 'success',
        title: t.ledger.expenses.deletedToast,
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
            {t.ledger.expenses.title}
          </h2>
          <p className="mt-1 text-[15px] text-[#64748B] dark:text-[#94A3B8]">
            {t.ledger.expenses.subtitle}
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
            {t.ledger.expenses.addButton}
          </Button>
        </div>
      </div>

      {loading ? (
        <SkeletonCard className="max-w-md" />
      ) : (
        <Card padding="md" className="max-w-md">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-semibold text-[#64748B] dark:text-[#94A3B8]">
              {t.ledger.expenses.todayTotal}
            </span>
            <span className="flex h-10 w-10 items-center justify-center rounded-[14px] bg-[#F1F5F9] dark:bg-[#1D2939] text-[#101828] dark:text-[#10B981]">
              <Wallet className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 text-[28px] font-extrabold tracking-tight tabular-nums text-[#101828] dark:text-[#F8FAFC]">
            {formatCurrency(todayExpensesTotal, currency)}
          </p>
          <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
            {t.ledger.expenses.totalCount}: {todayExpensesCount}
          </p>
        </Card>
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
      ) : expenses.length === 0 ? (
        <Card padding="lg" className="py-12 sm:py-16">
          <div className="mx-auto flex max-w-md flex-col items-center text-center">
            <span className="text-4xl leading-none" role="img" aria-label={t.ledger.expenses.title}>
              💸
            </span>
            <h3 className="mt-4 text-xl font-bold text-[#101828] dark:text-[#F8FAFC]">
              {t.ledger.expenses.emptyTitle}
            </h3>
            <p className="mt-2 text-[15px] leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
              {t.ledger.expenses.emptyBody}
            </p>
            <div className="mt-6">
              <Button
                variant="primary"
                leftIcon={<Plus className="h-4 w-4" />}
                onClick={openModal}
              >
                {t.ledger.expenses.addButton}
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="divide-y divide-[#E2E8F0] dark:divide-[#263449]">
            {expenses.map((expense) => (
              <div
                key={expense.id}
                className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
              >
                <div className="min-w-0">
                  <p className="text-[15px] font-bold text-[#101828] dark:text-[#F8FAFC] truncate">
                    {expense.description}
                  </p>
                  <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                    <span>{expense.category}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{formatDateTime(expense.expense_date, language)}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{formatPaymentMethod(expense.payment_method, language)}</span>
                  </p>
                </div>

                <div className="flex items-center justify-between gap-3 sm:justify-end shrink-0">
                  <p className="text-lg font-extrabold tabular-nums text-[#101828] dark:text-[#F8FAFC]">
                    -{formatCurrency(expense.amount, currency)}
                  </p>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(expense)}
                      aria-label={t.common.edit}
                      title={t.common.edit}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#64748B] hover:bg-slate-100 hover:text-[#101828] dark:text-slate-400 dark:hover:bg-[#1D2939] dark:hover:text-white"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingExpense(expense)}
                      aria-label={t.common.delete}
                      title={t.common.delete}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Manual Expense Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingExpenseId(null);
        }}
        title={editingExpenseId ? t.ledger.expenses.editModalTitle : t.ledger.expenses.modalTitle}
        description={t.ledger.expenses.subtitle}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setModalOpen(false);
                setEditingExpenseId(null);
              }}
            >
              {t.common.cancel}
            </Button>
            <Button
              variant="primary"
              loading={saving}
              onClick={(e) => void handleSubmit(e)}
            >
              {t.common.save}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4 py-1" noValidate>
          <div className="space-y-2">
            <span className="block text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">
              {t.ledger.fields.expenseCategory}
            </span>
            <div className="flex flex-wrap gap-2">
              {EXPENSE_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`min-h-[40px] rounded-[12px] border px-3.5 text-sm font-semibold whitespace-nowrap transition-colors ${
                    category === cat
                      ? 'border-[#10B981] bg-[#10B981]/12 text-[#047857] dark:text-[#34D399]'
                      : 'border-[#E2E8F0] dark:border-[#263449] bg-white dark:bg-[#101828] text-[#475569] dark:text-[#CBD5E1]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {category === 'Other' ? (
            <Input
              label={t.ledger.fields.expenseCategory}
              placeholder={t.ledger.fields.expenseDescPlaceholder}
              value={customCategory}
              onChange={(e) => setCustomCategory(e.target.value)}
            />
          ) : null}

          <Input
            label={t.ledger.fields.expenseDescription}
            placeholder={t.ledger.fields.expenseDescPlaceholder}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
          />

          <Input
            label={t.common.amount}
            type="number"
            inputMode="decimal"
            min={0.01}
            step="0.01"
            placeholder="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="tabular-nums font-semibold"
            required
          />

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

      {/* Delete Expense Confirmation Modal */}
      <Modal
        open={Boolean(deletingExpense)}
        onClose={() => setDeletingExpense(null)}
        title={t.common.confirmDeleteTitle}
        description={t.ledger.deleteConfirmBody}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeletingExpense(null)} disabled={deleting}>
              {t.common.cancel}
            </Button>
            <Button
              variant="danger"
              loading={deleting}
              leftIcon={<Trash2 className="h-4 w-4" />}
              onClick={() => void handleDeleteExpense()}
            >
              {t.common.yesDelete}
            </Button>
          </>
        }
      >
        {deletingExpense ? (
          <p className="text-sm text-[#475569] dark:text-slate-300">
            <strong className="text-[#101828] dark:text-white">
              {deletingExpense.description}
            </strong>{' '}
            ({formatCurrency(deletingExpense.amount, currency)})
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
