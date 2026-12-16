import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, Check, Receipt, ShoppingBag, TrendingUp } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { Button, Input, Modal, useToast } from '../../design-system';
import {
  createExpenseApi,
  createPurchaseApi,
  createSaleApi,
  type ProductItem,
  type VoiceTransactionType,
} from '../../services/api';
import { formatCurrency } from '../../utils/format';

export interface ManualTransactionModalProps {
  open: boolean;
  onClose: () => void;
  products: ProductItem[];
  initialTab?: VoiceTransactionType;
  fallbackNotice?: string | null;
  onSaved: (summary: { title: string; subtitle: string }) => void;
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

export function ManualTransactionModal({
  open,
  onClose,
  products,
  initialTab = 'sale',
  fallbackNotice,
  onSaved,
}: ManualTransactionModalProps) {
  const { accessToken, shop } = useAuth();
  const { toast } = useToast();
  const currency = shop?.currency ?? 'INR';

  const [tab, setTab] = useState<VoiceTransactionType>(initialTab);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Shared item fields (sale & purchase)
  const [selectedProductId, setSelectedProductId] = useState('');
  const [customItemName, setCustomItemName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('');
  const [supplierName, setSupplierName] = useState('Local Supplier');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [notes, setNotes] = useState('');

  // Expense fields
  const [expenseCategory, setExpenseCategory] = useState('Electricity');
  const [expenseDescription, setExpenseDescription] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setFormError(null);
      setPaymentMethod('cash');
    }
  }, [open, initialTab]);

  const selectedProduct = products.find((p) => p.id === selectedProductId) ?? null;

  const handleProductChange = (pid: string) => {
    setSelectedProductId(pid);
    const prod = products.find((p) => p.id === pid);
    if (prod) {
      setCustomItemName(prod.name);
      const suggestedPrice = tab === 'sale' ? prod.selling_price : prod.purchase_price;
      if (suggestedPrice > 0) {
        setUnitPrice(String(suggestedPrice));
      }
    }
  };

  const handleTabSwitch = (nextTab: VoiceTransactionType) => {
    setTab(nextTab);
    setFormError(null);
    setPaymentMethod('cash');
    if (selectedProduct) {
      const suggested =
        nextTab === 'sale'
          ? selectedProduct.selling_price
          : nextTab === 'purchase'
            ? selectedProduct.purchase_price
            : 0;
      if (suggested > 0) setUnitPrice(String(suggested));
    }
  };

  const resetFields = () => {
    setSelectedProductId('');
    setCustomItemName('');
    setQuantity('1');
    setUnitPrice('');
    setSupplierName('Local Supplier');
    setPaymentMethod('cash');
    setNotes('');
    setExpenseCategory('Electricity');
    setExpenseDescription('');
    setExpenseAmount('');
    setFormError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setFormError(null);
    setSubmitting(true);

    try {
      if (tab === 'sale') {
        const qty = Number(quantity);
        const rate = Number(unitPrice);
        if (!Number.isFinite(qty) || qty <= 0) {
          throw new Error('Please enter a valid quantity greater than 0.');
        }
        if (!Number.isFinite(rate) || rate <= 0) {
          throw new Error('Please enter a valid selling price greater than 0.');
        }

        const itemPayload = selectedProduct
          ? { productId: selectedProduct.id, quantity: qty, unitPrice: rate }
          : {
              name: customItemName.trim(),
              unit: 'pcs',
              quantity: qty,
              unitPrice: rate,
            };

        if (!selectedProduct && customItemName.trim().length < 2) {
          throw new Error('Pick a product from inventory or type an item name.');
        }

        const res = await createSaleApi(accessToken, {
          items: [itemPayload],
          paymentMethod: paymentMethod as 'cash' | 'upi' | 'card' | 'credit' | 'mixed',
          notes: notes.trim() || undefined,
          source: 'manual',
        });

        toast({
          variant: 'success',
          title: 'Sale recorded',
          description: `${formatCurrency(res.sale.total_amount, currency)} added to today's sales.`,
        });
        onSaved({
          title: 'Sale saved!',
          subtitle: `${formatCurrency(res.sale.total_amount, currency)} recorded`,
        });
        resetFields();
        onClose();
      } else if (tab === 'purchase') {
        const qty = Number(quantity);
        const rate = Number(unitPrice);
        if (supplierName.trim().length < 2) {
          throw new Error('Please enter the supplier or wholesaler name.');
        }
        if (!Number.isFinite(qty) || qty <= 0) {
          throw new Error('Please enter a valid quantity greater than 0.');
        }
        if (!Number.isFinite(rate) || rate <= 0) {
          throw new Error('Please enter a valid purchase cost greater than 0.');
        }

        const itemPayload = selectedProduct
          ? { productId: selectedProduct.id, quantity: qty, unitCost: rate }
          : {
              name: customItemName.trim(),
              unit: 'pcs',
              quantity: qty,
              unitCost: rate,
            };

        if (!selectedProduct && customItemName.trim().length < 2) {
          throw new Error('Pick a product from inventory or type an item name.');
        }

        const res = await createPurchaseApi(accessToken, {
          supplierName: supplierName.trim(),
          items: [itemPayload],
          paymentMethod: paymentMethod as 'cash' | 'upi' | 'bank_transfer' | 'credit',
          notes: notes.trim() || undefined,
        });

        toast({
          variant: 'success',
          title: 'Purchase logged',
          description: `${formatCurrency(res.purchase.total_amount, currency)} restocked cleanly.`,
        });
        onSaved({
          title: 'Purchase saved!',
          subtitle: `${formatCurrency(res.purchase.total_amount, currency)} added to stock`,
        });
        resetFields();
        onClose();
      } else {
        const amt = Number(expenseAmount);
        if (!Number.isFinite(amt) || amt <= 0) {
          throw new Error('Please enter a valid expense amount greater than 0.');
        }
        if (expenseDescription.trim().length < 2) {
          throw new Error('Please add a short description for this expense.');
        }

        const res = await createExpenseApi(accessToken, {
          category: expenseCategory,
          description: expenseDescription.trim(),
          amount: amt,
          paymentMethod: paymentMethod as 'cash' | 'upi' | 'card' | 'bank_transfer',
        });

        toast({
          variant: 'success',
          title: 'Expense saved',
          description: `${formatCurrency(res.expense.amount, currency)} logged under ${res.expense.category}.`,
        });
        onSaved({
          title: 'Expense saved!',
          subtitle: `${formatCurrency(res.expense.amount, currency)} · ${res.expense.category}`,
        });
        resetFields();
        onClose();
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save entry.');
    } finally {
      setSubmitting(false);
    }
  };

  const calculatedTotal =
    tab === 'expense'
      ? Number(expenseAmount) || 0
      : (Number(quantity) || 0) * (Number(unitPrice) || 0);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Manual transaction entry"
      description="Record a sale, purchase, or shop expense directly whenever voice is unavailable."
      maxWidthClass="sm:max-w-xl"
    >
      <div className="space-y-4">
        {fallbackNotice && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-50 px-3.5 py-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <p className="leading-snug">{fallbackNotice}</p>
          </div>
        )}

        {/* Type selector */}
        <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[#F8FAFC] p-1.5 dark:bg-[#101828]">
          {(
            [
              { id: 'sale', label: 'Sale', icon: TrendingUp },
              { id: 'purchase', label: 'Purchase', icon: ShoppingBag },
              { id: 'expense', label: 'Expense', icon: Receipt },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleTabSwitch(id)}
                className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-sm font-semibold transition-all ${
                  active
                    ? 'bg-[#101828] text-white shadow-sm dark:bg-[#10B981] dark:text-[#101828]'
                    : 'text-[#64748B] hover:text-[#101828] dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {tab !== 'expense' ? (
            <>
              {tab === 'purchase' && (
                <Input
                  label="Supplier or wholesaler"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="e.g., Mahalaxmi Wholesale"
                  required
                />
              )}

              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-[#1E293B] dark:text-slate-200">
                  Link inventory product (optional)
                </label>
                <select
                  value={selectedProductId}
                  onChange={(e) => handleProductChange(e.target.value)}
                  className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-[#1E293B] outline-none transition-colors focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/20 dark:border-slate-700 dark:bg-[#101828] dark:text-slate-100"
                >
                  <option value="">Custom item (not linked to stock)</option>
                  {products.map((prod) => (
                    <option key={prod.id} value={prod.id}>
                      {prod.name} — {prod.available_stock} {prod.unit} in stock (
                      {formatCurrency(
                        tab === 'sale' ? prod.selling_price : prod.purchase_price,
                        currency
                      )}
                      /{prod.unit})
                    </option>
                  ))}
                </select>
              </div>

              {!selectedProduct && (
                <Input
                  label="Item name"
                  value={customItemName}
                  onChange={(e) => setCustomItemName(e.target.value)}
                  placeholder={tab === 'sale' ? 'e.g., General Sale or Sugar' : 'e.g., Shop Stock'}
                  required
                />
              )}

              <div className="grid grid-cols-2 gap-3">
                <Input
                  label={`Quantity${selectedProduct ? ` (${selectedProduct.unit})` : ''}`}
                  type="number"
                  step="any"
                  min="0.01"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  required
                />
                <Input
                  label={tab === 'sale' ? 'Selling price per unit' : 'Purchase cost per unit'}
                  type="number"
                  step="any"
                  min="0.01"
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                  placeholder="0"
                  required
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-sm font-semibold text-[#1E293B] dark:text-slate-200">
                    Payment method
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-[#1E293B] outline-none transition-colors focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/20 dark:border-slate-700 dark:bg-[#101828] dark:text-slate-100"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    {tab === 'sale' ? (
                      <>
                        <option value="card">Card</option>
                        <option value="credit">Udhaar / Credit</option>
                      </>
                    ) : (
                      <>
                        <option value="bank_transfer">Bank Transfer</option>
                        <option value="credit">Supplier Credit</option>
                      </>
                    )}
                  </select>
                </div>

                <Input
                  label="Note (optional)"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Customer or bill note"
                />
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-sm font-semibold text-[#1E293B] dark:text-slate-200">
                    Category
                  </label>
                  <select
                    value={expenseCategory}
                    onChange={(e) => setExpenseCategory(e.target.value)}
                    className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-[#1E293B] outline-none transition-colors focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/20 dark:border-slate-700 dark:bg-[#101828] dark:text-slate-100"
                  >
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <Input
                  label="Amount"
                  type="number"
                  step="any"
                  min="0.01"
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(e.target.value)}
                  placeholder="e.g., 350"
                  required
                />
              </div>

              <Input
                label="Description"
                value={expenseDescription}
                onChange={(e) => setExpenseDescription(e.target.value)}
                placeholder="e.g., Shop electricity bill or tea for staff"
                required
              />

              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-[#1E293B] dark:text-slate-200">
                  Payment method
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-[#1E293B] outline-none transition-colors focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/20 dark:border-slate-700 dark:bg-[#101828] dark:text-slate-100"
                >
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="card">Card</option>
                  <option value="bank_transfer">Bank Transfer</option>
                </select>
              </div>
            </>
          )}

          {formError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-200">
              {formError}
            </div>
          )}

          <div className="flex flex-col-reverse gap-2.5 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
            <div>
              <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">
                Total amount
              </p>
              <p className="text-xl font-extrabold tabular-nums text-[#101828] dark:text-white">
                {formatCurrency(Math.max(0, calculatedTotal), currency)}
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <Button type="button" variant="ghost" onClick={onClose} disabled={submitting}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                loading={submitting}
                leftIcon={<Check className="h-4 w-4" />}
              >
                Save {tab}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </Modal>
  );
}
