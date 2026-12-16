import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  MessageCircle,
  Minus,
  Plus,
  Printer,
  ReceiptIndianRupee,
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
  useToast,
} from '../design-system';
import { useAuth } from '../auth/AuthContext';
import { getDateLocale, useTranslation } from '../i18n';
import {
  createSaleApi,
  fetchKhataApi,
  fetchProducts,
  fetchSales,
  type CustomerRecord,
  type ProductItem,
  type SaleRecord,
} from '../services/api';
import {
  buildWhatsAppBillUrl,
  exportInvoiceToPdf,
  formatMoney,
} from '../utils/exportUtils';
import { formatPaymentMethod } from '../utils/format';

interface SmartBillingPageProps {
  onTransactionSaved?: () => void;
  onInventoryChanged?: () => void;
}

interface BillLineDraft {
  key: string;
  productId?: string;
  name: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  availableStock?: number;
}

export function SmartBillingPage({
  onTransactionSaved,
  onInventoryChanged,
}: SmartBillingPageProps) {
  const { accessToken, shop } = useAuth();
  const { toast } = useToast();
  const { t, language } = useTranslation();
  const currency = shop?.currency ?? 'INR';
  const dateLocale = getDateLocale(language);

  const [products, setProducts] = useState<ProductItem[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [recentBills, setRecentBills] = useState<SaleRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Catalog search & custom item
  const [search, setSearch] = useState('');
  const [customItemName, setCustomItemName] = useState('');
  const [customItemPrice, setCustomItemPrice] = useState('');
  const [customItemUnit, setCustomItemUnit] = useState('pcs');

  // Active bill state
  const [lines, setLines] = useState<BillLineDraft[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [discountType, setDiscountType] = useState<'amount' | 'percent'>('amount');
  const [discountValue, setDiscountValue] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi' | 'card' | 'credit'>('cash');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Printable invoice modal
  const [activeInvoice, setActiveInvoice] = useState<SaleRecord | null>(null);

  const loadData = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const [prodRes, khataRes, salesRes] = await Promise.all([
        fetchProducts(accessToken),
        fetchKhataApi(accessToken),
        fetchSales(accessToken),
      ]);
      setProducts(prodRes.products);
      setCustomers(khataRes.customers);
      setRecentBills(salesRes.sales.slice(0, 12));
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
    void loadData();
  }, [loadData]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.aliases.some((a) => a.toLowerCase().includes(q))
    );
  }, [products, search]);

  const addProductToBill = (product: ProductItem) => {
    if (product.available_stock <= 0) {
      toast({
        variant: 'warning',
        title: `${product.name} is out of stock`,
        description: 'Restock it in Purchases or Inventory before billing.',
      });
      return;
    }

    setLines((prev) => {
      const idx = prev.findIndex((line) => line.productId === product.id);
      if (idx >= 0) {
        const nextQty = Math.round((prev[idx].quantity + 1) * 1000) / 1000;
        if (nextQty > product.available_stock) {
          toast({
            variant: 'warning',
            title: 'Stock limit reached',
            description: `Only ${product.available_stock} ${product.unit} available for ${product.name}.`,
          });
          return prev;
        }
        return prev.map((line, i) => (i === idx ? { ...line, quantity: nextQty } : line));
      }
      return [
        ...prev,
        {
          key: `prod-${product.id}`,
          productId: product.id,
          name: product.name,
          unit: product.unit,
          quantity: 1,
          unitPrice: product.selling_price,
          availableStock: product.available_stock,
        },
      ];
    });
  };

  const addCustomLine = () => {
    const name = customItemName.trim();
    const price = Number(customItemPrice);
    if (name.length < 2) {
      toast({ variant: 'error', title: 'Enter an item name', description: 'At least 2 characters.' });
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      toast({ variant: 'error', title: 'Enter a valid price', description: 'Price must be greater than 0.' });
      return;
    }
    setLines((prev) => [
      ...prev,
      {
        key: `custom-${Date.now()}`,
        name,
        unit: customItemUnit.trim() || 'pcs',
        quantity: 1,
        unitPrice: Math.round(price * 100) / 100,
      },
    ]);
    setCustomItemName('');
    setCustomItemPrice('');
  };

  const updateLineQuantity = (key: string, nextQty: number) => {
    if (!Number.isFinite(nextQty) || nextQty <= 0) {
      setLines((prev) => prev.filter((l) => l.key !== key));
      return;
    }
    setLines((prev) =>
      prev.map((l) => {
        if (l.key !== key) return l;
        if (l.availableStock !== undefined && nextQty > l.availableStock) {
          toast({
            variant: 'warning',
            title: 'Not enough stock',
            description: `Only ${l.availableStock} ${l.unit} available for ${l.name}.`,
          });
          return l;
        }
        return { ...l, quantity: Math.round(nextQty * 1000) / 1000 };
      })
    );
  };

  const updateLinePrice = (key: string, nextPrice: number) => {
    if (!Number.isFinite(nextPrice) || nextPrice < 0) return;
    setLines((prev) =>
      prev.map((l) => (l.key === key ? { ...l, unitPrice: Math.round(nextPrice * 100) / 100 } : l))
    );
  };

  // Live preview numbers (backend performs authoritative calculation on save)
  const previewSubtotal = useMemo(() => {
    return (
      Math.round(
        lines.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0) * 100
      ) / 100
    );
  }, [lines]);

  const previewDiscount = useMemo(() => {
    const val = Number(discountValue);
    if (!Number.isFinite(val) || val <= 0) return 0;
    if (discountType === 'percent') {
      const clamped = Math.min(100, val);
      return Math.round(((previewSubtotal * clamped) / 100) * 100) / 100;
    }
    return Math.min(previewSubtotal, Math.round(val * 100) / 100);
  }, [discountType, discountValue, previewSubtotal]);

  const previewTotal = Math.max(0, Math.round((previewSubtotal - previewDiscount) * 100) / 100);

  const handleSelectCustomerName = (value: string) => {
    setCustomerName(value);
    const matched = customers.find(
      (c) => c.name.trim().toLowerCase() === value.trim().toLowerCase()
    );
    if (matched?.phone && !customerPhone) {
      setCustomerPhone(matched.phone);
    }
  };

  const handleSaveBill = async () => {
    if (!accessToken) return;
    if (lines.length === 0) {
      toast({
        variant: 'error',
        title: 'Add items to the bill',
        description: 'Pick products from inventory or add a custom item first.',
      });
      return;
    }
    if (paymentMethod === 'credit' && customerName.trim().length < 2) {
      toast({
        variant: 'error',
        title: 'Customer name required for Udhaar',
        description: 'Enter the customer name so this credit bill is tracked in Khata.',
      });
      return;
    }

    const numericDiscount = Number(discountValue);
    const cleanDiscountValue = Number.isFinite(numericDiscount) && numericDiscount > 0 ? numericDiscount : 0;

    setSaving(true);
    try {
      const res = await createSaleApi(accessToken, {
        items: lines.map((l) =>
          l.productId
            ? { productId: l.productId, quantity: l.quantity, unitPrice: l.unitPrice }
            : { name: l.name, unit: l.unit, quantity: l.quantity, unitPrice: l.unitPrice }
        ),
        discountType,
        discountValue: cleanDiscountValue,
        customerName: customerName.trim() || undefined,
        customerPhone: customerPhone.trim() || undefined,
        paymentMethod,
        notes: notes.trim() || undefined,
        source: 'billing',
      });

      toast({
        variant: 'success',
        title: t.billing.savedToast,
        description: res.message,
      });

      setActiveInvoice(res.sale);
      setLines([]);
      setCustomerName('');
      setCustomerPhone('');
      setDiscountValue('');
      setNotes('');
      setPaymentMethod('cash');

      await loadData();
      onTransactionSaved?.();
      onInventoryChanged?.();
    } catch (err) {
      toast({
        variant: 'error',
        title: t.common.somethingWentWrong,
        description: err instanceof Error ? err.message : t.common.tryAgain,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-[#101828] dark:text-[#F8FAFC]">
            {t.billing.title}
          </h2>
          <p className="mt-1 text-[15px] text-[#64748B] dark:text-[#94A3B8]">
            {t.billing.subtitle}
          </p>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-3">
            <SkeletonCard />
            <SkeletonCard />
          </div>
          <div className="lg:col-span-5">
            <SkeletonCard />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* Left: Inventory Picker + Quick Custom Item */}
          <div className="lg:col-span-7 space-y-4">
            <Card padding="md" className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h3 className="text-base font-bold text-[#101828] dark:text-[#F8FAFC]">
                  {t.billing.addProductsTitle}
                </h3>
                <div className="sm:w-64">
                  <Input
                    placeholder={t.billing.searchProductsPlaceholder}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    leftAddon={<Search className="h-4 w-4" />}
                  />
                </div>
              </div>

              {filteredProducts.length === 0 ? (
                <div className="rounded-[16px] border border-dashed border-[#CBD5E1] dark:border-[#334155] p-6 text-center text-sm text-[#64748B] dark:text-[#94A3B8]">
                  {products.length === 0
                    ? t.inventory.emptyBody
                    : t.common.noResults}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 max-h-[380px] overflow-y-auto pr-1">
                  {filteredProducts.map((p) => {
                    const outOfStock = p.available_stock <= 0;
                    const inBill = lines.find((l) => l.productId === p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={outOfStock}
                        onClick={() => addProductToBill(p)}
                        className={`flex items-center justify-between gap-3 rounded-[16px] border p-3.5 text-left transition-all min-h-[68px] ${
                          outOfStock
                            ? 'cursor-not-allowed border-[#E2E8F0] dark:border-[#263449] bg-[#F8FAFC] dark:bg-[#0F172A] opacity-55'
                            : inBill
                              ? 'border-[#10B981] bg-[#10B981]/8 dark:bg-[#10B981]/12'
                              : 'border-[#E2E8F0] dark:border-[#263449] bg-white dark:bg-[#101828] hover:border-[#10B981]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[#101828] dark:text-[#F8FAFC]">
                            {p.name}
                          </p>
                          <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                            {outOfStock
                              ? t.common.outOfStock
                              : `${p.available_stock} ${p.unit} ${t.dashboard.lowStockWatchlist.leftLabel}`}
                            {inBill ? ` · ×${inBill.quantity}` : ''}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-sm font-extrabold tabular-nums text-[#101828] dark:text-[#F8FAFC]">
                            {formatMoney(p.selling_price, currency)}
                          </p>
                          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                            / {p.unit}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Quick Custom Item */}
              <div className="pt-4 border-t border-[#E2E8F0] dark:border-[#263449]">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8] mb-2.5">
                  {t.billing.addCustomItem}
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                  <div className="sm:col-span-5">
                    <Input
                      placeholder={t.billing.customItemName}
                      value={customItemName}
                      onChange={(e) => setCustomItemName(e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <Input
                      type="number"
                      min="0"
                      step="0.5"
                      placeholder={t.common.price}
                      value={customItemPrice}
                      onChange={(e) => setCustomItemPrice(e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Input
                      placeholder={t.common.unit}
                      value={customItemUnit}
                      onChange={(e) => setCustomItemUnit(e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Button
                      type="button"
                      variant="secondary"
                      fullWidth
                      onClick={addCustomLine}
                      leftIcon={<Plus className="h-4 w-4" />}
                    >
                      {t.common.add}
                    </Button>
                  </div>
                </div>
              </div>
            </Card>

            {/* Recent Bills */}
            <Card padding="md" className="space-y-3">
              <h3 className="text-base font-bold text-[#101828] dark:text-[#F8FAFC]">
                {t.billing.recentBillsTitle}
              </h3>
              {recentBills.length === 0 ? (
                <EmptyState
                  emoji="🧾"
                  title={t.billing.noRecentBills}
                  description={t.billing.subtitle}
                />
              ) : (
                <div className="divide-y divide-[#E2E8F0] dark:divide-[#263449]">
                  {recentBills.map((bill) => (
                    <div
                      key={bill.id}
                      className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#101828] dark:text-[#F8FAFC]">
                          {bill.invoice_number ?? `#${bill.id.slice(0, 6).toUpperCase()}`}
                          {bill.customer_name ? ` · ${bill.customer_name}` : ''}
                        </p>
                        <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                          {bill.items.length} {t.common.item} ·{' '}
                          {formatPaymentMethod(bill.payment_method, language)}{' '}
                          · {new Date(bill.sale_date).toLocaleDateString(dateLocale, { day: 'numeric', month: 'short' })}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-sm font-extrabold tabular-nums text-[#101828] dark:text-[#F8FAFC] mr-1">
                          {formatMoney(bill.total_amount, currency)}
                        </span>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setActiveInvoice(bill)}
                          leftIcon={<Printer className="h-3.5 w-3.5" />}
                        >
                          {t.common.print}
                        </Button>
                        <a
                          href={buildWhatsAppBillUrl({
                            shopName: shop?.name ?? t.meta.brandName,
                            shopAddress: shop?.address,
                            sale: bill,
                            currency,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[12px] bg-[#10B981]/12 px-3 text-xs font-semibold text-[#047857] dark:text-[#34D399] hover:bg-[#10B981]/20 transition-colors"
                        >
                          <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          WhatsApp
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* Right: Active Bill Summary & Checkout */}
          <div className="lg:col-span-5">
            <Card padding="lg" className="space-y-5 lg:sticky lg:top-6">
              <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0] dark:border-[#263449]">
                <div className="flex items-center gap-2">
                  <ReceiptIndianRupee className="h-5 w-5 text-[#10B981]" aria-hidden="true" />
                  <h3 className="text-lg font-bold text-[#101828] dark:text-[#F8FAFC]">
                    {t.billing.billSummaryTitle}
                  </h3>
                </div>
                {lines.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setLines([])}
                    className="text-xs font-semibold text-[#64748B] hover:text-rose-600 dark:hover:text-rose-400"
                  >
                    {t.common.cancel}
                  </button>
                )}
              </div>

              {/* Customer Name + Phone */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="bill-customer"
                    className="block text-xs font-semibold text-[#475569] dark:text-[#CBD5E1] mb-1"
                  >
                    {t.common.customer} ({paymentMethod === 'credit' ? t.common.required : t.common.optional})
                  </label>
                  <input
                    id="bill-customer"
                    list="billing-customers-list"
                    value={customerName}
                    onChange={(e) => handleSelectCustomerName(e.target.value)}
                    placeholder={t.ledger.fields.customerPlaceholder}
                    className="min-h-[44px] w-full rounded-[14px] border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#101828] px-3 text-sm text-[#101828] dark:text-[#F8FAFC] focus:border-[#10B981] focus:outline-none"
                  />
                  <datalist id="billing-customers-list">
                    {customers.map((c) => (
                      <option key={c.id} value={c.name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label
                    htmlFor="bill-phone"
                    className="block text-xs font-semibold text-[#475569] dark:text-[#CBD5E1] mb-1"
                  >
                    {t.khata.phoneLabel}
                  </label>
                  <input
                    id="bill-phone"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder={t.khata.phonePlaceholder}
                    className="min-h-[44px] w-full rounded-[14px] border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#101828] px-3 text-sm text-[#101828] dark:text-[#F8FAFC] focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              </div>

              {/* Line Items */}
              {lines.length === 0 ? (
                <div className="rounded-[16px] border border-dashed border-[#CBD5E1] dark:border-[#334155] p-6 text-center text-sm text-[#64748B] dark:text-[#94A3B8]">
                  {t.billing.emptyCartBody}
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[280px] overflow-y-auto pr-1">
                  {lines.map((line) => (
                    <div
                      key={line.key}
                      className="rounded-[14px] border border-[#E2E8F0] dark:border-[#263449] bg-[#F8FAFC] dark:bg-[#101828] p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#101828] dark:text-[#F8FAFC] truncate">
                            {line.name}
                          </p>
                          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                            {formatMoney(line.unitPrice, currency)} / {line.unit}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => updateLineQuantity(line.key, 0)}
                          aria-label={`${t.common.delete} ${line.name}`}
                          className="p-1.5 text-[#64748B] hover:text-rose-600 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => updateLineQuantity(line.key, line.quantity - 1)}
                            className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#162033] text-[#101828] dark:text-white"
                            aria-label="-"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <input
                            type="number"
                            step="0.25"
                            min="0.01"
                            value={line.quantity}
                            onChange={(e) => updateLineQuantity(line.key, Number(e.target.value))}
                            className="h-9 w-16 rounded-[10px] border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#162033] text-center text-sm font-bold tabular-nums text-[#101828] dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={() => updateLineQuantity(line.key, line.quantity + 1)}
                            className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#162033] text-[#101828] dark:text-white"
                            aria-label="+"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            value={line.unitPrice}
                            onChange={(e) => updateLinePrice(line.key, Number(e.target.value))}
                            aria-label={t.common.price}
                            className="h-9 w-20 rounded-[10px] border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#162033] px-2 text-right text-xs font-semibold tabular-nums text-[#101828] dark:text-white"
                          />
                          <span className="min-w-[68px] text-right text-sm font-extrabold tabular-nums text-[#101828] dark:text-[#F8FAFC]">
                            {formatMoney(line.quantity * line.unitPrice, currency)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Discount */}
              <div className="space-y-2 pt-2 border-t border-[#E2E8F0] dark:border-[#263449]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#475569] dark:text-[#CBD5E1]">
                    {t.common.discount}
                  </span>
                  <div className="inline-flex rounded-[10px] border border-[#E2E8F0] dark:border-[#263449] p-0.5 bg-[#F8FAFC] dark:bg-[#101828]">
                    <button
                      type="button"
                      onClick={() => setDiscountType('amount')}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-[8px] ${
                        discountType === 'amount'
                          ? 'bg-[#101828] text-white dark:bg-[#10B981] dark:text-[#062018]'
                          : 'text-[#64748B]'
                      }`}
                    >
                      {t.billing.discountFlat}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiscountType('percent')}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-[8px] ${
                        discountType === 'percent'
                          ? 'bg-[#101828] text-white dark:bg-[#10B981] dark:text-[#062018]'
                          : 'text-[#64748B]'
                      }`}
                    >
                      {t.billing.discountPercent}
                    </button>
                  </div>
                </div>
                <Input
                  type="number"
                  min="0"
                  max={discountType === 'percent' ? '100' : undefined}
                  step="0.5"
                  placeholder={discountType === 'percent' ? '5%' : '₹20'}
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                />
              </div>

              {/* Payment Mode */}
              <div>
                <p className="text-xs font-semibold text-[#475569] dark:text-[#CBD5E1] mb-2">
                  {t.common.paymentMethod}
                </p>
                <div className="grid grid-cols-4 gap-2">
                  {(['cash', 'upi', 'card', 'credit'] as const).map((modeId) => (
                    <button
                      key={modeId}
                      type="button"
                      onClick={() => setPaymentMethod(modeId)}
                      className={`min-h-[42px] rounded-[12px] border text-xs sm:text-sm font-semibold transition-colors ${
                        paymentMethod === modeId
                          ? modeId === 'credit'
                            ? 'border-amber-500 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                            : 'border-[#10B981] bg-[#10B981]/12 text-[#047857] dark:text-[#34D399]'
                          : 'border-[#E2E8F0] dark:border-[#263449] bg-white dark:bg-[#101828] text-[#475569] dark:text-[#CBD5E1]'
                      }`}
                    >
                      {formatPaymentMethod(modeId, language)}
                    </button>
                  ))}
                </div>
                {paymentMethod === 'credit' && (
                  <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                    <UserPlus className="h-3.5 w-3.5 shrink-0" />
                    {t.billing.creditNote}
                  </p>
                )}
              </div>

              <Input
                placeholder={`${t.common.notes} (${t.common.optional})`}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />

              {/* Totals Summary */}
              <div className="rounded-[16px] bg-[#F8FAFC] dark:bg-[#101828] border border-[#E2E8F0] dark:border-[#263449] p-4 space-y-2 text-sm">
                <div className="flex justify-between text-[#64748B] dark:text-[#94A3B8]">
                  <span>{t.common.subtotal}</span>
                  <span className="tabular-nums font-semibold">
                    {formatMoney(previewSubtotal, currency)}
                  </span>
                </div>
                {previewDiscount > 0 && (
                  <div className="flex justify-between text-[#059669] dark:text-[#34D399]">
                    <span>
                      {t.common.discount} {discountType === 'percent' ? `(${discountValue}%)` : ''}
                    </span>
                    <span className="tabular-nums font-semibold">
                      -{formatMoney(previewDiscount, currency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between pt-2 border-t border-[#E2E8F0] dark:border-[#263449] text-base font-extrabold text-[#101828] dark:text-[#F8FAFC]">
                  <span>{t.common.total}</span>
                  <span className="tabular-nums">{formatMoney(previewTotal, currency)}</span>
                </div>
              </div>

              <Button
                variant="primary"
                size="lg"
                fullWidth
                loading={saving}
                disabled={lines.length === 0}
                leftIcon={<CheckCircle2 className="h-5 w-5" />}
                onClick={handleSaveBill}
              >
                {saving ? t.billing.savingBill : t.billing.saveAndPrint}
              </Button>
            </Card>
          </div>
        </div>
      )}

      {/* Printable Invoice Modal */}
      <Modal
        open={Boolean(activeInvoice)}
        onClose={() => setActiveInvoice(null)}
        title={t.billing.invoiceTitle}
        description={t.billing.subtitle}
        maxWidthClass="max-w-lg"
        footer={
          activeInvoice && (
            <div className="flex flex-wrap items-center justify-end gap-2 w-full">
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Printer className="h-4 w-4" />}
                onClick={() => window.print()}
              >
                {t.billing.printInvoice}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Download className="h-4 w-4" />}
                onClick={() => exportInvoiceToPdf({ shop, sale: activeInvoice })}
              >
                PDF
              </Button>
              <a
                href={buildWhatsAppBillUrl({
                  shopName: shop?.name ?? t.meta.brandName,
                  shopAddress: shop?.address,
                  sale: activeInvoice,
                  currency,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-[14px] bg-[#10B981] px-4 text-sm font-bold text-[#062018] hover:bg-[#059669] hover:text-white transition-colors"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                {t.billing.shareWhatsApp}
              </a>
            </div>
          )
        }
      >
        {activeInvoice && (
          <div className="printable-invoice rounded-[16px] border border-[#E2E8F0] dark:border-[#263449] bg-white dark:bg-[#101828] p-5 space-y-4 text-[#1E293B] dark:text-[#E2E8F0]">
            <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] dark:border-[#263449] pb-3">
              <div>
                <h4 className="text-lg font-extrabold text-[#101828] dark:text-[#F8FAFC]">
                  {shop?.name ?? t.meta.brandName}
                </h4>
                {shop?.address && (
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                    {shop.address}
                  </p>
                )}
                {shop?.gstin && (
                  <p className="text-xs font-mono text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                    GSTIN: {shop.gstin}
                  </p>
                )}
              </div>
              <div className="text-right text-xs text-[#64748B] dark:text-[#94A3B8]">
                <p className="font-bold text-[#101828] dark:text-[#F8FAFC]">
                  {activeInvoice.invoice_number ?? activeInvoice.id.slice(0, 8).toUpperCase()}
                </p>
                <p className="mt-0.5">
                  {new Date(activeInvoice.sale_date).toLocaleString(dateLocale, {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </p>
              </div>
            </div>

            {activeInvoice.customer_name && (
              <div className="text-sm">
                <span className="text-[#64748B] dark:text-[#94A3B8]">{t.billing.billTo}: </span>
                <span className="font-bold text-[#101828] dark:text-[#F8FAFC]">
                  {activeInvoice.customer_name}
                </span>
              </div>
            )}

            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-[#263449] text-left text-xs text-[#64748B] dark:text-[#94A3B8]">
                  <th className="pb-2 font-semibold">{t.common.item}</th>
                  <th className="pb-2 font-semibold text-right">{t.common.quantity}</th>
                  <th className="pb-2 font-semibold text-right">{t.common.price}</th>
                  <th className="pb-2 font-semibold text-right">{t.common.amount}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] dark:divide-[#1E293B]">
                {activeInvoice.items.map((item, idx) => (
                  <tr key={`${item.name}-${idx}`}>
                    <td className="py-2 font-medium text-[#101828] dark:text-[#F8FAFC]">
                      {item.name}
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      {item.quantity} {item.unit}
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      {formatMoney(item.unit_price, currency)}
                    </td>
                    <td className="py-2 text-right font-semibold tabular-nums text-[#101828] dark:text-[#F8FAFC]">
                      {formatMoney(item.line_total, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="border-t border-[#E2E8F0] dark:border-[#263449] pt-3 space-y-1.5 text-sm">
              <div className="flex justify-between text-[#64748B] dark:text-[#94A3B8]">
                <span>{t.common.subtotal}</span>
                <span className="tabular-nums">{formatMoney(activeInvoice.subtotal, currency)}</span>
              </div>
              {activeInvoice.discount > 0 && (
                <div className="flex justify-between text-[#059669] dark:text-[#34D399]">
                  <span>{t.common.discount}</span>
                  <span className="tabular-nums">
                    -{formatMoney(activeInvoice.discount, currency)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-base font-extrabold text-[#101828] dark:text-[#F8FAFC] pt-1">
                <span>{t.common.total}</span>
                <span className="tabular-nums">
                  {formatMoney(activeInvoice.total_amount, currency)}
                </span>
              </div>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] pt-1">
                {t.common.paymentMethod}:{' '}
                <strong className="text-[#101828] dark:text-[#F8FAFC]">
                  {formatPaymentMethod(activeInvoice.payment_method, language)}
                </strong>
              </p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
