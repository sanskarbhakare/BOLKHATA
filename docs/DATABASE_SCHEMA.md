# Dukaan AI — Database Schema Overview

The complete, idempotent PostgreSQL schema and Row Level Security (RLS) policy script lives in [`supabase/schema.sql`](../supabase/schema.sql).

## 1. Entity Relationship Diagram

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : "1:1 via trigger"
  PROFILES ||--o{ SHOPS : "owns (owner_id)"
  SHOPS ||--o{ CUSTOMERS : "has"
  SHOPS ||--o{ PRODUCTS : "stocks"
  SHOPS ||--o{ SALES : "records"
  SHOPS ||--o{ PURCHASES : "records"
  SHOPS ||--o{ EXPENSES : "records"
  SHOPS ||--o{ TRANSACTIONS : "logs"
  CUSTOMERS ||--o{ SALES : "optional customer_id"
  CUSTOMERS ||--o{ TRANSACTIONS : "optional customer_id"

  PROFILES {
    uuid id PK "FK -> auth.users(id)"
    text email
    text full_name
    text phone
    text preferred_language "en | hi | mr"
    boolean onboarding_completed
  }

  SHOPS {
    uuid id PK
    uuid owner_id FK "-> profiles(id)"
    text name
    text owner_name
    text business_category
    text preferred_language "en | hi | mr"
    text currency "INR | USD | AED | GBP"
    text address
    text gstin
  }

  CUSTOMERS {
    uuid id PK
    uuid shop_id FK "-> shops(id)"
    text name
    text phone
    text address
    numeric credit_balance
    text notes
  }

  PRODUCTS {
    uuid id PK
    uuid shop_id FK "-> shops(id)"
    text name
    text category
    text[] aliases "GIN indexed"
    numeric purchase_price ">= 0"
    numeric selling_price ">= 0"
    numeric available_stock
    text unit
    numeric low_stock_threshold ">= 0"
    boolean is_active
  }

  SALES {
    uuid id PK
    uuid shop_id FK "-> shops(id)"
    uuid customer_id FK "nullable -> customers(id)"
    text invoice_number
    jsonb items "SaleLineItem[]"
    numeric subtotal
    numeric discount
    numeric tax_amount
    numeric total_amount
    text payment_method "cash | upi | card | credit | mixed"
    text payment_status "paid | partial | unpaid"
    text source "voice | manual | billing"
    timestamptz sale_date
  }

  PURCHASES {
    uuid id PK
    uuid shop_id FK "-> shops(id)"
    text supplier_name
    text supplier_phone
    text invoice_number
    jsonb items "PurchaseLineItem[]"
    numeric total_amount
    text payment_method "cash | upi | bank_transfer | credit"
    text payment_status "paid | partial | unpaid"
    timestamptz purchase_date
  }

  EXPENSES {
    uuid id PK
    uuid shop_id FK "-> shops(id)"
    text category
    text description
    numeric amount "> 0"
    text payment_method "cash | upi | card | bank_transfer"
    timestamptz expense_date
  }

  TRANSACTIONS {
    uuid id PK
    uuid shop_id FK "-> shops(id)"
    uuid customer_id FK "nullable -> customers(id)"
    text type "sale | purchase | expense | credit_payment | adjustment"
    text direction "in | out"
    numeric amount "> 0"
    text payment_method "cash | upi | card | bank_transfer | credit"
    uuid reference_id "nullable -> sale/purchase/expense id"
    text description
    text source "voice | typed | manual"
    text original_transcript "nullable"
    timestamptz voice_started_at "nullable"
    integer voice_duration_ms "nullable >= 0"
    text language "en | hi | mr"
    timestamptz occurred_at
  }
```

## 2. Table Details

| Table | Purpose | Key Indexes |
| --- | --- | --- |
| `public.profiles` | 1:1 user profile created automatically on Supabase Auth signup via `on_auth_user_created` trigger. | PK on `id` |
| `public.shops` | Shop metadata (name, owner, category, preferred language, currency, optional address/GSTIN). | `idx_shops_owner_id (owner_id)` |
| `public.customers` | Khata / Udhaar customer ledger with live `credit_balance`. | `idx_customers_shop_id`, `idx_customers_shop_name (shop_id, name)` |
| `public.products` | Inventory catalog with alternate local names (`aliases TEXT[]`), buy/sell prices, stock, unit, and low-stock threshold. | `idx_products_shop_id`, `idx_products_shop_category`, `idx_products_aliases_gin` (GIN) |
| `public.sales` | Itemized sales & smart bills (`items JSONB` snapshots unit cost at sale time for accurate COGS/gross profit). | `idx_sales_shop_date (shop_id, sale_date DESC)`, `idx_sales_customer_id` |
| `public.purchases` | Supplier restocking records (`items JSONB`) that increment product stock. | `idx_purchases_shop_date (shop_id, purchase_date DESC)` |
| `public.expenses` | Operating expenses (rent, electricity, wages, transport, etc.). | `idx_expenses_shop_date (shop_id, expense_date DESC)` |
| `public.transactions` | Unified financial & audit ledger storing `source`, `original_transcript`, and voice speed timing (`voice_started_at`, `voice_duration_ms`). | `idx_transactions_shop_date`, `idx_transactions_shop_type`, `idx_transactions_shop_source` |

## 3. Triggers & Helper Functions

- `public.set_updated_at()`: Automatically updates `updated_at = NOW()` on `profiles`, `shops`, `customers`, `products`, `sales`, `purchases`, and `expenses`.
- `public.handle_new_user()`: `SECURITY DEFINER` trigger on `auth.users` that inserts a matching row into `public.profiles`.
- `public.user_owns_shop(target_shop_id UUID)`: `STABLE SECURITY DEFINER` helper checking `EXISTS (SELECT 1 FROM public.shops WHERE id = target_shop_id AND owner_id = auth.uid())`.

## 4. Row Level Security (RLS) Summary

RLS is enabled on **all 8 tables**. All policies apply exclusively to the `authenticated` role:

- **`profiles`**: `SELECT`, `INSERT`, `UPDATE` restricted to `id = auth.uid()`.
- **`shops`**: `SELECT`, `INSERT`, `UPDATE`, `DELETE` restricted to `owner_id = auth.uid()`.
- **`customers`, `products`, `purchases`, `expenses`**: `SELECT`, `INSERT`, `UPDATE`, `DELETE` restricted to `public.user_owns_shop(shop_id)`.
- **`sales`, `transactions`**: `SELECT`, `DELETE` restricted to `public.user_owns_shop(shop_id)`; `INSERT` and `UPDATE` additionally enforce that if `customer_id IS NOT NULL`, that customer belongs to the same `shop_id` (preventing cross-shop customer references).

## 5. Idempotent Migrations Included in `supabase/schema.sql`

Sections 11 and 12 of `supabase/schema.sql` use `ADD COLUMN IF NOT EXISTS` and `CREATE INDEX IF NOT EXISTS` so existing databases can safely re-run the script to add:
- Audit log columns: `transactions.source`, `transactions.original_transcript`
- Voice speed timing columns: `transactions.voice_started_at`, `transactions.voice_duration_ms`
