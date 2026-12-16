import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpDown,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  Button,
  Card,
  Input,
  Modal,
  SkeletonCard,
  useToast,
} from '../design-system';
import { useAuth } from '../auth/AuthContext';
import { interpolate, useTranslation } from '../i18n';
import {
  adjustProductStockApi,
  createProductApi,
  deleteProductApi,
  fetchProducts,
  updateProductApi,
  type ProductItem,
} from '../services/api';
import { formatCurrency } from '../utils/format';

export interface InventoryPageProps {
  onInventoryChanged: () => void;
}

const SUGGESTED_UNITS = ['pcs', 'kg', 'g', 'litre', 'ml', 'packet', 'box', 'dozen'];
const SUGGESTED_CATEGORIES = [
  'Groceries',
  'Grains & Pulses',
  'Oil & Ghee',
  'Dairy & Bakery',
  'Snacks & Beverages',
  'Personal Care',
  'Household',
];

interface ProductFormState {
  name: string;
  category: string;
  aliasesText: string;
  purchasePrice: string;
  sellingPrice: string;
  availableStock: string;
  unit: string;
  lowStockThreshold: string;
}

const EMPTY_FORM: ProductFormState = {
  name: '',
  category: 'Groceries',
  aliasesText: '',
  purchasePrice: '',
  sellingPrice: '',
  availableStock: '0',
  unit: 'pcs',
  lowStockThreshold: '5',
};

export function InventoryPage({ onInventoryChanged }: InventoryPageProps) {
  const { accessToken, shop } = useAuth();
  const { t } = useTranslation();
  const { toast } = useToast();
  const currency = shop?.currency ?? 'INR';

  const [products, setProducts] = useState<ProductItem[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [lowStockCount, setLowStockCount] = useState(0);
  const [totalInventoryValue, setTotalInventoryValue] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Filters
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  // Add/Edit modal state
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductItem | null>(null);
  const [formState, setFormState] = useState<ProductFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [savingForm, setSavingForm] = useState(false);

  // Stock update modal state
  const [stockTarget, setStockTarget] = useState<ProductItem | null>(null);
  const [stockMode, setStockMode] = useState<'add' | 'subtract' | 'set'>('add');
  const [stockQty, setStockQty] = useState('');
  const [stockError, setStockError] = useState('');
  const [savingStock, setSavingStock] = useState(false);

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<ProductItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadProducts = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setLoadError('');
    try {
      const data = await fetchProducts(accessToken, {
        search: search.trim() || undefined,
        category: activeCategory === 'all' ? undefined : activeCategory,
        lowStockOnly,
      });
      setProducts(data.products);
      setCategories(data.categories);
      setTotalCount(data.totalCount);
      setLowStockCount(data.lowStockCount);
      setTotalInventoryValue(data.totalInventoryValue);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Could not load your inventory right now.'
      );
    } finally {
      setLoading(false);
    }
  }, [accessToken, search, activeCategory, lowStockOnly]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadProducts();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadProducts]);

  const openAddModal = () => {
    setEditingProduct(null);
    setFormState(EMPTY_FORM);
    setFormError('');
    setFormModalOpen(true);
  };

  const openEditModal = (product: ProductItem) => {
    setEditingProduct(product);
    setFormState({
      name: product.name,
      category: product.category,
      aliasesText: product.aliases.join(', '),
      purchasePrice: String(product.purchase_price),
      sellingPrice: String(product.selling_price),
      availableStock: String(product.available_stock),
      unit: product.unit,
      lowStockThreshold: String(product.low_stock_threshold),
    });
    setFormError('');
    setFormModalOpen(true);
  };

  const handleSaveProduct = async (event: FormEvent) => {
    event.preventDefault();
    if (!accessToken) return;
    setFormError('');

    const name = formState.name.trim();
    if (name.length < 2) {
      setFormError('Please enter a product name (at least 2 characters).');
      return;
    }

    const purchasePrice = Number(formState.purchasePrice === '' ? 0 : formState.purchasePrice);
    const sellingPrice = Number(formState.sellingPrice === '' ? 0 : formState.sellingPrice);
    const availableStock = Number(formState.availableStock === '' ? 0 : formState.availableStock);
    const lowStockThreshold = Number(
      formState.lowStockThreshold === '' ? 5 : formState.lowStockThreshold
    );

    if (!Number.isFinite(purchasePrice) || purchasePrice < 0) {
      setFormError('Purchase price must be 0 or greater.');
      return;
    }
    if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
      setFormError('Selling price must be 0 or greater.');
      return;
    }
    if (!Number.isFinite(availableStock) || availableStock < 0) {
      setFormError('Available stock cannot be negative.');
      return;
    }
    if (!Number.isFinite(lowStockThreshold) || lowStockThreshold < 0) {
      setFormError('Low-stock threshold cannot be negative.');
      return;
    }

    const aliases = formState.aliasesText
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    const payload = {
      name,
      category: formState.category.trim() || 'General',
      aliases,
      purchasePrice,
      sellingPrice,
      availableStock,
      unit: formState.unit.trim() || 'pcs',
      lowStockThreshold,
    };

    setSavingForm(true);
    try {
      if (editingProduct) {
        const res = await updateProductApi(accessToken, editingProduct.id, payload);
        toast({
          variant: 'success',
          title: t.inventory.updatedToast,
          description: res.message,
        });
      } else {
        const res = await createProductApi(accessToken, payload);
        toast({
          variant: 'success',
          title: t.inventory.addedToast,
          description: res.message,
        });
      }
      setFormModalOpen(false);
      onInventoryChanged();
      await loadProducts();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.somethingWentWrong;
      setFormError(msg);
      toast({ variant: 'error', title: t.common.somethingWentWrong, description: msg });
    } finally {
      setSavingForm(false);
    }
  };

  const openStockModal = (product: ProductItem) => {
    setStockTarget(product);
    setStockMode('add');
    setStockQty('');
    setStockError('');
  };

  const handleUpdateStock = async (event: FormEvent) => {
    event.preventDefault();
    if (!accessToken || !stockTarget) return;
    setStockError('');

    const qty = Number(stockQty);
    if (!Number.isFinite(qty) || (stockMode === 'set' ? qty < 0 : qty <= 0)) {
      setStockError(t.common.tryAgain);
      return;
    }

    setSavingStock(true);
    try {
      const res = await adjustProductStockApi(accessToken, stockTarget.id, {
        mode: stockMode,
        quantity: qty,
      });
      toast({
        variant: 'success',
        title: t.inventory.stockUpdatedToast,
        description: res.message,
      });
      setStockTarget(null);
      onInventoryChanged();
      await loadProducts();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.somethingWentWrong;
      setStockError(msg);
      toast({ variant: 'error', title: t.common.somethingWentWrong, description: msg });
    } finally {
      setSavingStock(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!accessToken || !deleteTarget) return;
    setDeleting(true);
    try {
      const res = await deleteProductApi(accessToken, deleteTarget.id);
      toast({
        variant: 'success',
        title: t.inventory.deletedToast,
        description: res.message,
      });
      setDeleteTarget(null);
      onInventoryChanged();
      await loadProducts();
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

  const hasActiveFilter = Boolean(search.trim()) || activeCategory !== 'all' || lowStockOnly;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-[#101828] dark:text-[#F8FAFC]">
            {t.inventory.title}
          </h2>
          <p className="mt-1 text-sm text-[#64748B] dark:text-[#94A3B8] tabular-nums">
            <span>{totalCount} {t.inventory.stats.totalItems}</span>
            <span aria-hidden="true"> · </span>
            <span>{t.inventory.stats.stockValue}: {formatCurrency(totalInventoryValue, currency)}</span>
            <span aria-hidden="true"> · </span>
            <span
              className={
                lowStockCount > 0
                  ? 'font-semibold text-amber-700 dark:text-amber-400'
                  : ''
              }
            >
              {lowStockCount} {t.common.lowStock}
            </span>
          </p>
        </div>

        <Button
          variant="primary"
          size="md"
          leftIcon={<Plus className="h-4.5 w-4.5" />}
          onClick={openAddModal}
        >
          {t.inventory.addProduct}
        </Button>
      </div>

      {/* Search + Category Filter Chips */}
      <Card padding="md" radius="md" className="space-y-4">
        <Input
          aria-label={t.inventory.searchPlaceholder}
          placeholder={t.inventory.searchPlaceholder}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leftAddon={<Search className="h-4.5 w-4.5" />}
          rightAddon={
            search ? (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label={t.common.close}
                className="flex h-9 w-9 -mr-1.5 items-center justify-center rounded-xl text-[#64748B] hover:text-[#101828] dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            ) : undefined
          }
        />

        <div
          role="group"
          aria-label={t.inventory.fields.category}
          className="flex items-center gap-2 overflow-x-auto pb-1"
        >
          <button
            type="button"
            onClick={() => {
              setActiveCategory('all');
              setLowStockOnly(false);
            }}
            className={`min-h-[40px] shrink-0 rounded-[12px] px-3.5 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981] ${
              activeCategory === 'all' && !lowStockOnly
                ? 'bg-[#101828] text-white dark:bg-[#10B981] dark:text-[#062018]'
                : 'bg-[#F1F5F9] dark:bg-[#101828] text-[#475569] dark:text-[#CBD5E1] hover:text-[#101828] dark:hover:text-white'
            }`}
          >
            {t.inventory.allCategories} ({totalCount})
          </button>

          <button
            type="button"
            onClick={() => setLowStockOnly((prev) => !prev)}
            className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-[12px] px-3.5 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981] ${
              lowStockOnly
                ? 'bg-amber-600 text-white'
                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-500/30 hover:bg-amber-100/80 dark:hover:bg-amber-950/60'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.inventory.lowStockOnly} ({lowStockCount})</span>
          </button>

          {categories.map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(active ? 'all' : cat)}
                className={`min-h-[40px] shrink-0 rounded-[12px] px-3.5 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981] ${
                  active
                    ? 'bg-[#101828] text-white dark:bg-[#10B981] dark:text-[#062018]'
                    : 'bg-[#F1F5F9] dark:bg-[#101828] text-[#475569] dark:text-[#CBD5E1] hover:text-[#101828] dark:hover:text-white'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </Card>

      {/* Error State */}
      {loadError ? (
        <Card padding="md" className="border-red-300 dark:border-red-500/40 bg-red-50/70 dark:bg-red-950/25">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-sm text-red-700 dark:text-red-300">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{loadError}</span>
            </div>
            <Button variant="outline" size="sm" onClick={() => void loadProducts()}>
              {t.common.retry}
            </Button>
          </div>
        </Card>
      ) : null}

      {/* Product Grid / Empty / Loading */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : products.length === 0 ? (
        <Card padding="lg" className="py-12 sm:py-16">
          <div className="mx-auto flex max-w-md flex-col items-center text-center">
            <span className="text-4xl leading-none" role="img" aria-label={t.inventory.title}>
              🏪
            </span>
            <h3 className="mt-4 text-xl font-bold text-[#101828] dark:text-[#F8FAFC]">
              {hasActiveFilter ? t.inventory.emptyFilteredTitle : t.inventory.emptyTitle}
            </h3>
            <p className="mt-2 text-[15px] leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
              {hasActiveFilter ? t.inventory.emptyFilteredBody : t.inventory.emptyBody}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              {hasActiveFilter ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearch('');
                    setActiveCategory('all');
                    setLowStockOnly(false);
                  }}
                >
                  {t.inventory.allCategories}
                </Button>
              ) : null}
              <Button
                variant="primary"
                leftIcon={<Plus className="h-4 w-4" />}
                onClick={openAddModal}
              >
                {t.inventory.addProduct}
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {products.map((product) => {
            const outOfStock = product.available_stock <= 0;
            const lowStock = product.is_low_stock;

            return (
              <Card
                key={product.id}
                padding="md"
                radius="md"
                className={[
                  'flex flex-col justify-between gap-4',
                  outOfStock
                    ? 'border-red-300 dark:border-red-500/45 bg-red-50/45 dark:bg-red-950/20'
                    : lowStock
                      ? 'border-amber-300 dark:border-amber-500/45 bg-amber-50/45 dark:bg-amber-950/20'
                      : '',
                ].join(' ')}
              >
                <div className="space-y-3">
                  {/* Top row: Name + low-stock text indicator */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-[#101828] dark:text-[#F8FAFC] truncate">
                        {product.name}
                      </h3>
                      <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8] truncate">
                        <span>{product.category}</span>
                        {product.aliases.length > 0 ? (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>{product.aliases.join(', ')}</span>
                          </>
                        ) : null}
                      </p>
                    </div>

                    {outOfStock ? (
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-red-700 dark:text-red-400 whitespace-nowrap">
                        <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.common.outOfStock}</span>
                      </span>
                    ) : lowStock ? (
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-amber-700 dark:text-amber-400 whitespace-nowrap">
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.common.lowStock}</span>
                      </span>
                    ) : null}
                  </div>

                  {/* Key numbers grid */}
                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#E2E8F0]/80 dark:border-[#263449]">
                    <div>
                      <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                        {t.common.stock}
                      </p>
                      <p
                        className={`mt-0.5 text-base font-extrabold tabular-nums ${
                          outOfStock
                            ? 'text-red-700 dark:text-red-400'
                            : lowStock
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-[#101828] dark:text-[#F8FAFC]'
                        }`}
                      >
                        {product.available_stock} {product.unit}
                      </p>
                      <p className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                        {t.dashboard.lowStockWatchlist.minLabel} {product.low_stock_threshold}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                        {t.inventory.buyLabel}
                      </p>
                      <p className="mt-0.5 text-base font-bold tabular-nums text-[#1E293B] dark:text-[#E2E8F0]">
                        {formatCurrency(product.purchase_price, currency)}
                      </p>
                      <p className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                        {formatCurrency(product.stock_value, currency)}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                        {t.inventory.sellLabel}
                      </p>
                      <p className="mt-0.5 text-base font-bold tabular-nums text-[#047857] dark:text-[#34D399]">
                        {formatCurrency(product.selling_price, currency)}
                      </p>
                      <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                        / {product.unit}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Action Bar */}
                <div className="flex items-center gap-2 pt-3 border-t border-[#E2E8F0]/80 dark:border-[#263449]">
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<ArrowUpDown className="h-3.5 w-3.5" />}
                    onClick={() => openStockModal(product)}
                    className="flex-1"
                  >
                    {t.inventory.updateStock}
                  </Button>

                  <button
                    type="button"
                    onClick={() => openEditModal(product)}
                    aria-label={`${t.common.edit} ${product.name}`}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-[#E2E8F0] dark:border-[#263449] bg-white dark:bg-[#101828] text-[#475569] dark:text-[#CBD5E1] transition-colors hover:text-[#101828] dark:hover:text-white focus-visible:outline-2 focus-visible:outline-[#10B981]"
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(product)}
                    aria-label={`${t.common.delete} ${product.name}`}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-[#E2E8F0] dark:border-[#263449] bg-white dark:bg-[#101828] text-[#64748B] transition-colors hover:border-red-300 hover:text-red-600 dark:text-[#94A3B8] dark:hover:text-red-400 focus-visible:outline-2 focus-visible:outline-red-500"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add / Edit Product Modal */}
      <Modal
        open={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        title={editingProduct ? `${t.inventory.editProduct} · ${editingProduct.name}` : t.inventory.addProduct}
        description={t.inventory.fields.aliasesHelper}
        maxWidthClass="sm:max-w-xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setFormModalOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button
              variant="primary"
              loading={savingForm}
              onClick={(e) => void handleSaveProduct(e)}
            >
              {editingProduct ? t.common.save : t.inventory.addProduct}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSaveProduct} className="space-y-4 py-1" noValidate>
          <Input
            label={t.inventory.fields.name}
            placeholder={t.inventory.fields.namePlaceholder}
            value={formState.name}
            onChange={(e) => setFormState((prev) => ({ ...prev, name: e.target.value }))}
            required
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label={t.inventory.fields.category}
              placeholder={t.inventory.fields.categoryPlaceholder}
              value={formState.category}
              onChange={(e) => setFormState((prev) => ({ ...prev, category: e.target.value }))}
              list="dukaan-category-suggestions"
            />
            <datalist id="dukaan-category-suggestions">
              {Array.from(new Set([...SUGGESTED_CATEGORIES, ...categories])).map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="product-unit-select"
                className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]"
              >
                {t.inventory.fields.unit}
              </label>
              <select
                id="product-unit-select"
                value={formState.unit}
                onChange={(e) => setFormState((prev) => ({ ...prev, unit: e.target.value }))}
                className="min-h-[48px] rounded-[14px] border border-[#CBD5E1] dark:border-[#29384D] bg-white dark:bg-[#101828] px-3.5 text-[15px] text-[#101828] dark:text-[#F8FAFC] focus:border-[#10B981] focus:outline-none focus:ring-2 focus:ring-[#10B981]/20"
              >
                {SUGGESTED_UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <Input
            label={t.inventory.fields.aliases}
            placeholder={t.inventory.fields.aliasesPlaceholder}
            helperText={t.inventory.fields.aliasesHelper}
            value={formState.aliasesText}
            onChange={(e) => setFormState((prev) => ({ ...prev, aliasesText: e.target.value }))}
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label={t.inventory.fields.purchasePrice}
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              placeholder="0"
              value={formState.purchasePrice}
              onChange={(e) =>
                setFormState((prev) => ({ ...prev, purchasePrice: e.target.value }))
              }
              className="tabular-nums"
            />
            <Input
              label={t.inventory.fields.sellingPrice}
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              placeholder="0"
              value={formState.sellingPrice}
              onChange={(e) =>
                setFormState((prev) => ({ ...prev, sellingPrice: e.target.value }))
              }
              className="tabular-nums"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label={t.inventory.fields.availableStock}
              type="number"
              inputMode="decimal"
              min={0}
              step="0.001"
              value={formState.availableStock}
              onChange={(e) =>
                setFormState((prev) => ({ ...prev, availableStock: e.target.value }))
              }
              className="tabular-nums"
            />
            <Input
              label={t.inventory.fields.lowStockThreshold}
              type="number"
              inputMode="decimal"
              min={0}
              step="0.001"
              value={formState.lowStockThreshold}
              onChange={(e) =>
                setFormState((prev) => ({ ...prev, lowStockThreshold: e.target.value }))
              }
              className="tabular-nums"
            />
          </div>

          {formError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[14px] border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-700 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          ) : null}
        </form>
      </Modal>

      {/* Update Stock Modal */}
      <Modal
        open={Boolean(stockTarget)}
        onClose={() => setStockTarget(null)}
        title={stockTarget ? `${t.inventory.updateStock} · ${stockTarget.name}` : t.inventory.updateStock}
        description={
          stockTarget
            ? `${t.inventory.fields.availableStock}: ${stockTarget.available_stock} ${stockTarget.unit}`
            : undefined
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setStockTarget(null)}>
              {t.common.cancel}
            </Button>
            <Button
              variant="primary"
              loading={savingStock}
              onClick={(e) => void handleUpdateStock(e)}
            >
              {t.inventory.updateStock}
            </Button>
          </>
        }
      >
        <form onSubmit={handleUpdateStock} className="space-y-4 py-1" noValidate>
          <div className="grid grid-cols-3 gap-1.5 rounded-[14px] bg-[#F1F5F9] dark:bg-[#101828] p-1">
            {(
              [
                { id: 'add', label: t.inventory.fields.stockAdd },
                { id: 'subtract', label: t.inventory.fields.stockRemove },
                { id: 'set', label: t.inventory.fields.stockSet },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setStockMode(opt.id);
                  setStockError('');
                }}
                className={`min-h-[44px] rounded-[11px] text-sm font-semibold transition-colors ${
                  stockMode === opt.id
                    ? 'bg-white dark:bg-[#1D2939] text-[#101828] dark:text-white shadow-xs'
                    : 'text-[#64748B] dark:text-[#94A3B8]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <Input
            label={`${t.inventory.fields.stockQty} (${stockTarget?.unit ?? 'pcs'})`}
            type="number"
            inputMode="decimal"
            min={0}
            step="0.001"
            placeholder="10"
            value={stockQty}
            onChange={(e) => setStockQty(e.target.value)}
            className="tabular-nums"
            error={stockError || undefined}
            autoFocus
          />
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={t.inventory.deleteProduct}
        description={
          deleteTarget
            ? interpolate(t.inventory.deleteConfirmBody, { name: deleteTarget.name })
            : undefined
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              {t.common.cancel}
            </Button>
            <Button
              variant="danger"
              loading={deleting}
              onClick={() => void handleConfirmDelete()}
            >
              {t.common.yesDelete}
            </Button>
          </>
        }
      >
        <p className="text-sm text-[#64748B] dark:text-[#94A3B8]">
          {deleteTarget
            ? interpolate(t.inventory.deleteConfirmBody, { name: deleteTarget.name })
            : ''}
        </p>
      </Modal>
    </div>
  );
}
