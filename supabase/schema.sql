-- ==============================================================================
-- Dukaan AI — Full Supabase PostgreSQL Schema & Row Level Security (RLS)
-- Run this entire script in: Supabase Dashboard -> SQL Editor -> New query
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ------------------------------------------------------------------------------
-- 1. Shared updated_at trigger function
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. Profiles table (1:1 with auth.users)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  full_name TEXT NOT NULL DEFAULT '',
  phone TEXT,
  preferred_language TEXT NOT NULL DEFAULT 'en'
    CHECK (preferred_language IN ('en', 'hi', 'mr')),
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Automatically create a profile row whenever a new user signs up in Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- ------------------------------------------------------------------------------
-- 3. Shops table (each user owns their own shop)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.shops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  business_category TEXT NOT NULL,
  preferred_language TEXT NOT NULL DEFAULT 'en'
    CHECK (preferred_language IN ('en', 'hi', 'mr')),
  currency TEXT NOT NULL DEFAULT 'INR'
    CHECK (currency IN ('INR', 'USD', 'AED', 'GBP')),
  address TEXT,
  gstin TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shops_owner_id ON public.shops(owner_id);

DROP TRIGGER IF EXISTS trg_shops_updated_at ON public.shops;
CREATE TRIGGER trg_shops_updated_at
  BEFORE UPDATE ON public.shops
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Helper function used by RLS policies to enforce per-shop ownership cleanly
CREATE OR REPLACE FUNCTION public.user_owns_shop(target_shop_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.shops s
    WHERE s.id = target_shop_id
      AND s.owner_id = auth.uid()
  );
$$;

-- ------------------------------------------------------------------------------
-- 4. Customers table
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  credit_balance NUMERIC(12, 2) NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customers_shop_id ON public.customers(shop_id);
CREATE INDEX IF NOT EXISTS idx_customers_shop_name ON public.customers(shop_id, name);

DROP TRIGGER IF EXISTS trg_customers_updated_at ON public.customers;
CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 5. Products table
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  aliases TEXT[] NOT NULL DEFAULT '{}',
  purchase_price NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (purchase_price >= 0),
  selling_price NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (selling_price >= 0),
  available_stock NUMERIC(12, 3) NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'pcs',
  low_stock_threshold NUMERIC(12, 3) NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_shop_id ON public.products(shop_id);
CREATE INDEX IF NOT EXISTS idx_products_shop_category ON public.products(shop_id, category);
CREATE INDEX IF NOT EXISTS idx_products_aliases_gin ON public.products USING GIN (aliases);

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 6. Sales table
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  invoice_number TEXT,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  discount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  tax_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
  payment_method TEXT NOT NULL DEFAULT 'cash'
    CHECK (payment_method IN ('cash', 'upi', 'card', 'credit', 'mixed')),
  payment_status TEXT NOT NULL DEFAULT 'paid'
    CHECK (payment_status IN ('paid', 'partial', 'unpaid')),
  notes TEXT,
  source TEXT NOT NULL DEFAULT 'manual'
    CHECK (source IN ('voice', 'manual', 'billing')),
  sale_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sales_shop_date ON public.sales(shop_id, sale_date DESC);
CREATE INDEX IF NOT EXISTS idx_sales_customer_id ON public.sales(customer_id);

DROP TRIGGER IF EXISTS trg_sales_updated_at ON public.sales;
CREATE TRIGGER trg_sales_updated_at
  BEFORE UPDATE ON public.sales
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 7. Purchases table
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  supplier_name TEXT NOT NULL,
  supplier_phone TEXT,
  invoice_number TEXT,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
  payment_method TEXT NOT NULL DEFAULT 'cash'
    CHECK (payment_method IN ('cash', 'upi', 'bank_transfer', 'credit')),
  payment_status TEXT NOT NULL DEFAULT 'paid'
    CHECK (payment_status IN ('paid', 'partial', 'unpaid')),
  notes TEXT,
  purchase_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_purchases_shop_date ON public.purchases(shop_id, purchase_date DESC);

DROP TRIGGER IF EXISTS trg_purchases_updated_at ON public.purchases;
CREATE TRIGGER trg_purchases_updated_at
  BEFORE UPDATE ON public.purchases
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 8. Expenses table
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  payment_method TEXT NOT NULL DEFAULT 'cash'
    CHECK (payment_method IN ('cash', 'upi', 'card', 'bank_transfer')),
  expense_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_expenses_shop_date ON public.expenses(shop_id, expense_date DESC);

DROP TRIGGER IF EXISTS trg_expenses_updated_at ON public.expenses;
CREATE TRIGGER trg_expenses_updated_at
  BEFORE UPDATE ON public.expenses
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 9. Transactions table (unified ledger across sales, purchases, expenses, credit)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  type TEXT NOT NULL
    CHECK (type IN ('sale', 'purchase', 'expense', 'credit_payment', 'adjustment')),
  direction TEXT NOT NULL
    CHECK (direction IN ('in', 'out')),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  payment_method TEXT NOT NULL DEFAULT 'cash'
    CHECK (payment_method IN ('cash', 'upi', 'card', 'bank_transfer', 'credit')),
  reference_id UUID,
  description TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'manual'
    CHECK (source IN ('voice', 'typed', 'manual')),
  original_transcript TEXT,
  voice_started_at TIMESTAMPTZ,
  voice_duration_ms INTEGER
    CHECK (voice_duration_ms IS NULL OR voice_duration_ms >= 0),
  language TEXT NOT NULL DEFAULT 'en'
    CHECK (language IN ('en', 'hi', 'mr')),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transactions_shop_date ON public.transactions(shop_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_shop_type ON public.transactions(shop_id, type);
CREATE INDEX IF NOT EXISTS idx_transactions_shop_source ON public.transactions(shop_id, source);

-- ==============================================================================
-- 10. Row Level Security (RLS) Policies — Strict Per-User / Per-Shop Isolation
-- ==============================================================================

ALTER TABLE public.profiles     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shops        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchases    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;

-- Profiles: users can only read/create/update their own profile
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid());

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- Shops: users can only read/write shops they own
DROP POLICY IF EXISTS "shops_select_own" ON public.shops;
CREATE POLICY "shops_select_own"
  ON public.shops FOR SELECT
  TO authenticated
  USING (owner_id = auth.uid());

DROP POLICY IF EXISTS "shops_insert_own" ON public.shops;
CREATE POLICY "shops_insert_own"
  ON public.shops FOR INSERT
  TO authenticated
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "shops_update_own" ON public.shops;
CREATE POLICY "shops_update_own"
  ON public.shops FOR UPDATE
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "shops_delete_own" ON public.shops;
CREATE POLICY "shops_delete_own"
  ON public.shops FOR DELETE
  TO authenticated
  USING (owner_id = auth.uid());

-- Customers: strictly scoped to shops owned by auth.uid()
DROP POLICY IF EXISTS "customers_select_own_shop" ON public.customers;
CREATE POLICY "customers_select_own_shop"
  ON public.customers FOR SELECT
  TO authenticated
  USING (public.user_owns_shop(shop_id));

DROP POLICY IF EXISTS "customers_insert_own_shop" ON public.customers;
CREATE POLICY "customers_insert_own_shop"
  ON public.customers FOR INSERT
  TO authenticated
  WITH CHECK (public.user_owns_shop(shop_id));

DROP POLICY IF EXISTS "customers_update_own_shop" ON public.customers;
CREATE POLICY "customers_update_own_shop"
  ON public.customers FOR UPDATE
  TO authenticated
  USING (public.user_owns_shop(shop_id))
  WITH CHECK (public.user_owns_shop(shop_id));

DROP POLICY IF EXISTS "customers_delete_own_shop" ON public.customers;
CREATE POLICY "customers_delete_own_shop"
  ON public.customers FOR DELETE
  TO authenticated
  USING (public.user_owns_shop(shop_id));

-- Products: strictly scoped to shops owned by auth.uid()
DROP POLICY IF EXISTS "products_select_own_shop" ON public.products;
CREATE POLICY "products_select_own_shop"
  ON public.products FOR SELECT
  TO authenticated
  USING (public.user_owns_shop(shop_id));

DROP POLICY IF EXISTS "products_insert_own_shop" ON public.products;
CREATE POLICY "products_insert_own_shop"
  ON public.products FOR INSERT
  TO authenticated
  WITH CHECK (public.user_owns_shop(shop_id));

DROP POLICY IF EXISTS "products_update_own_shop" ON public.products;
CREATE POLICY "products_update_own_shop"
  ON public.products FOR UPDATE
  TO authenticated
  USING (public.user_owns_shop(shop_id))
  WITH CHECK (public.user_owns_shop(shop_id));

DROP POLICY IF EXISTS "products_delete_own_shop" ON public.products;
CREATE POLICY "products_delete_own_shop"
  ON public.products FOR DELETE
  TO authenticated
  USING (public.user_owns_shop(shop_id));

-- Sales: scoped to owned shop + prevents linking another shop's customer_id
DROP POLICY IF EXISTS "sales_select_own_shop" ON public.sales;
CREATE POLICY "sales_select_own_shop"
  ON public.sales FOR SELECT
  TO authenticated
  USING (public.user_owns_shop(shop_id));

DROP POLICY IF EXISTS "sales_insert_own_shop" ON public.sales;
CREATE POLICY "sales_insert_own_shop"
  ON public.sales FOR INSERT
  TO authenticated
  WITH CHECK (
    public.user_owns_shop(shop_id)
    AND (
      customer_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.customers c
        WHERE c.id = customer_id AND c.shop_id = sales.shop_id
      )
    )
  );

DROP POLICY IF EXISTS "sales_update_own_shop" ON public.sales;
CREATE POLICY "sales_update_own_shop"
  ON public.sales FOR UPDATE
  TO authenticated
  USING (public.user_owns_shop(shop_id))
  WITH CHECK (
    public.user_owns_shop(shop_id)
    AND (
      customer_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.customers c
        WHERE c.id = customer_id AND c.shop_id = sales.shop_id
      )
    )
  );

DROP POLICY IF EXISTS "sales_delete_own_shop" ON public.sales;
CREATE POLICY "sales_delete_own_shop"
  ON public.sales FOR DELETE
  TO authenticated
  USING (public.user_owns_shop(shop_id));

-- Purchases: strictly scoped to shops owned by auth.uid()
DROP POLICY IF EXISTS "purchases_select_own_shop" ON public.purchases;
CREATE POLICY "purchases_select_own_shop"
  ON public.purchases FOR SELECT
  TO authenticated
  USING (public.user_owns_shop(shop_id));

DROP POLICY IF EXISTS "purchases_insert_own_shop" ON public.purchases;
CREATE POLICY "purchases_insert_own_shop"
  ON public.purchases FOR INSERT
  TO authenticated
  WITH CHECK (public.user_owns_shop(shop_id));

DROP POLICY IF EXISTS "purchases_update_own_shop" ON public.purchases;
CREATE POLICY "purchases_update_own_shop"
  ON public.purchases FOR UPDATE
  TO authenticated
  USING (public.user_owns_shop(shop_id))
  WITH CHECK (public.user_owns_shop(shop_id));

DROP POLICY IF EXISTS "purchases_delete_own_shop" ON public.purchases;
CREATE POLICY "purchases_delete_own_shop"
  ON public.purchases FOR DELETE
  TO authenticated
  USING (public.user_owns_shop(shop_id));

-- Expenses: strictly scoped to shops owned by auth.uid()
DROP POLICY IF EXISTS "expenses_select_own_shop" ON public.expenses;
CREATE POLICY "expenses_select_own_shop"
  ON public.expenses FOR SELECT
  TO authenticated
  USING (public.user_owns_shop(shop_id));

DROP POLICY IF EXISTS "expenses_insert_own_shop" ON public.expenses;
CREATE POLICY "expenses_insert_own_shop"
  ON public.expenses FOR INSERT
  TO authenticated
  WITH CHECK (public.user_owns_shop(shop_id));

DROP POLICY IF EXISTS "expenses_update_own_shop" ON public.expenses;
CREATE POLICY "expenses_update_own_shop"
  ON public.expenses FOR UPDATE
  TO authenticated
  USING (public.user_owns_shop(shop_id))
  WITH CHECK (public.user_owns_shop(shop_id));

DROP POLICY IF EXISTS "expenses_delete_own_shop" ON public.expenses;
CREATE POLICY "expenses_delete_own_shop"
  ON public.expenses FOR DELETE
  TO authenticated
  USING (public.user_owns_shop(shop_id));

-- Transactions: scoped to owned shop + prevents linking another shop's customer_id
DROP POLICY IF EXISTS "transactions_select_own_shop" ON public.transactions;
CREATE POLICY "transactions_select_own_shop"
  ON public.transactions FOR SELECT
  TO authenticated
  USING (public.user_owns_shop(shop_id));

DROP POLICY IF EXISTS "transactions_insert_own_shop" ON public.transactions;
CREATE POLICY "transactions_insert_own_shop"
  ON public.transactions FOR INSERT
  TO authenticated
  WITH CHECK (
    public.user_owns_shop(shop_id)
    AND (
      customer_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.customers c
        WHERE c.id = customer_id AND c.shop_id = transactions.shop_id
      )
    )
  );

DROP POLICY IF EXISTS "transactions_update_own_shop" ON public.transactions;
CREATE POLICY "transactions_update_own_shop"
  ON public.transactions FOR UPDATE
  TO authenticated
  USING (public.user_owns_shop(shop_id))
  WITH CHECK (
    public.user_owns_shop(shop_id)
    AND (
      customer_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.customers c
        WHERE c.id = customer_id AND c.shop_id = transactions.shop_id
      )
    )
  );

DROP POLICY IF EXISTS "transactions_delete_own_shop" ON public.transactions;
CREATE POLICY "transactions_delete_own_shop"
  ON public.transactions FOR DELETE
  TO authenticated
  USING (public.user_owns_shop(shop_id));

-- ==============================================================================
-- 11. Idempotent Audit Log Migration (safe to re-run on existing databases)
-- ==============================================================================
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'manual'
    CHECK (source IN ('voice', 'typed', 'manual'));

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS original_transcript TEXT;

CREATE INDEX IF NOT EXISTS idx_transactions_shop_source
  ON public.transactions(shop_id, source);

-- ==============================================================================
-- 12. Idempotent Voice Speed Telemetry Migration (mic-press to saved timestamps)
-- ==============================================================================
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS voice_started_at TIMESTAMPTZ;

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS voice_duration_ms INTEGER
    CHECK (voice_duration_ms IS NULL OR voice_duration_ms >= 0);
