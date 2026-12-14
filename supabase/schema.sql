CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS public.store_profile (
  id                    TEXT PRIMARY KEY DEFAULT 'default',
  store_name            TEXT NOT NULL,
  tagline               TEXT NOT NULL DEFAULT '',
  logo_url              TEXT,
  address               TEXT NOT NULL DEFAULT '',
  phone                 TEXT NOT NULL DEFAULT '',
  email                 TEXT NOT NULL DEFAULT '',
  bank_info             TEXT NOT NULL DEFAULT '',
  signer_name           TEXT NOT NULL DEFAULT '',
  signer_title          TEXT NOT NULL DEFAULT '',
  initial_capital       NUMERIC(16, 2) NOT NULL DEFAULT 0,
  initial_capital_date  DATE NOT NULL DEFAULT CURRENT_DATE,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.app_users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name     TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'Admin',
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.units (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.departments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.pics (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL UNIQUE,
  role        TEXT NOT NULL DEFAULT '',
  phone       TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.payment_methods (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                 TEXT NOT NULL UNIQUE,
  type                 TEXT NOT NULL CHECK (type IN ('cash', 'bank', 'ewallet', 'credit')),
  account_info         TEXT,
  opening_balance      NUMERIC(16, 2) NOT NULL DEFAULT 0,
  opening_balance_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.customers (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name               TEXT NOT NULL UNIQUE,
  address            TEXT NOT NULL DEFAULT '',
  phone              TEXT,
  default_department TEXT NOT NULL DEFAULT '',
  departments        TEXT[] NOT NULL DEFAULT '{}',
  notes              TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.suppliers (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name           TEXT NOT NULL UNIQUE,
  address        TEXT NOT NULL DEFAULT '',
  phone          TEXT,
  contact_person TEXT,
  notes          TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.products (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code                TEXT NOT NULL UNIQUE,
  name                TEXT NOT NULL,
  category            TEXT NOT NULL,
  unit                TEXT NOT NULL,
  catalog_price       NUMERIC(16, 2) NOT NULL DEFAULT 0 CHECK (catalog_price >= 0),
  reference_buy_price NUMERIC(16, 2) NOT NULL DEFAULT 0 CHECK (reference_buy_price >= 0),
  min_stock           NUMERIC(14, 4) NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
  image_url           TEXT,
  notes               TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS products_normalized_name_uidx
  ON public.products (UPPER(TRIM(REGEXP_REPLACE(name, '\s+', ' ', 'g'))));

CREATE INDEX IF NOT EXISTS products_category_idx ON public.products (category);

CREATE SEQUENCE IF NOT EXISTS public.sales_invoice_seq START 1;

CREATE TABLE IF NOT EXISTS public.sales_orders (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_seq      INTEGER NOT NULL DEFAULT nextval('public.sales_invoice_seq'),
  invoice_number   TEXT NOT NULL UNIQUE,
  no_po            TEXT NOT NULL,
  no_pr            TEXT NOT NULL UNIQUE,
  order_date       DATE NOT NULL,
  customer_id      UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  customer_name    TEXT NOT NULL,
  customer_address TEXT,
  department       TEXT NOT NULL,
  pic              TEXT NOT NULL,
  total_amount     NUMERIC(16, 2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  notes            TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS sales_orders_date_idx ON public.sales_orders (order_date DESC);
CREATE INDEX IF NOT EXISTS sales_orders_customer_idx ON public.sales_orders (customer_name);

CREATE TABLE IF NOT EXISTS public.sales_order_items (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id      UUID NOT NULL REFERENCES public.sales_orders(id) ON DELETE CASCADE,
  product_id    UUID REFERENCES public.products(id) ON DELETE SET NULL,
  product_name  TEXT NOT NULL,
  category      TEXT NOT NULL,
  unit          TEXT NOT NULL,
  qty           NUMERIC(14, 4) NOT NULL CHECK (qty > 0),
  catalog_price NUMERIC(16, 2) NOT NULL CHECK (catalog_price >= 0),
  subtotal      NUMERIC(16, 2) NOT NULL CHECK (subtotal >= 0)
);

CREATE INDEX IF NOT EXISTS sales_order_items_order_idx ON public.sales_order_items (order_id);
CREATE INDEX IF NOT EXISTS sales_order_items_product_idx ON public.sales_order_items (product_id);

CREATE TABLE IF NOT EXISTS public.customer_payments (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number TEXT NOT NULL UNIQUE,
  order_id       UUID NOT NULL REFERENCES public.sales_orders(id) ON DELETE CASCADE,
  no_pr          TEXT NOT NULL,
  no_po          TEXT NOT NULL,
  customer_name  TEXT NOT NULL,
  payment_date   DATE NOT NULL,
  amount         NUMERIC(16, 2) NOT NULL CHECK (amount > 0),
  payment_method TEXT NOT NULL,
  pic            TEXT NOT NULL,
  reference_no   TEXT,
  notes          TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS customer_payments_order_idx ON public.customer_payments (order_id);
CREATE INDEX IF NOT EXISTS customer_payments_date_idx ON public.customer_payments (payment_date DESC);

CREATE TABLE IF NOT EXISTS public.stock_purchases (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number   TEXT NOT NULL UNIQUE,
  purchase_date    DATE NOT NULL,
  due_date         DATE,
  supplier_id      UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  supplier_name    TEXT NOT NULL,
  supplier_address TEXT,
  payment_method   TEXT NOT NULL,
  is_credit        BOOLEAN NOT NULL DEFAULT FALSE,
  pic              TEXT NOT NULL,
  total_amount     NUMERIC(16, 2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  notes            TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS stock_purchases_date_idx ON public.stock_purchases (purchase_date DESC);

CREATE TABLE IF NOT EXISTS public.stock_purchase_items (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_id  UUID NOT NULL REFERENCES public.stock_purchases(id) ON DELETE CASCADE,
  product_id   UUID REFERENCES public.products(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  category     TEXT NOT NULL,
  unit         TEXT NOT NULL,
  qty          NUMERIC(14, 4) NOT NULL CHECK (qty > 0),
  buy_price    NUMERIC(16, 2) NOT NULL CHECK (buy_price >= 0),
  subtotal     NUMERIC(16, 2) NOT NULL CHECK (subtotal >= 0)
);

CREATE INDEX IF NOT EXISTS stock_purchase_items_purchase_idx ON public.stock_purchase_items (purchase_id);
CREATE INDEX IF NOT EXISTS stock_purchase_items_product_idx ON public.stock_purchase_items (product_id);

CREATE TABLE IF NOT EXISTS public.supplier_payments (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  voucher_number TEXT NOT NULL UNIQUE,
  purchase_id    UUID NOT NULL REFERENCES public.stock_purchases(id) ON DELETE CASCADE,
  invoice_number TEXT NOT NULL,
  supplier_name  TEXT NOT NULL,
  payment_date   DATE NOT NULL,
  amount         NUMERIC(16, 2) NOT NULL CHECK (amount > 0),
  payment_method TEXT NOT NULL,
  pic            TEXT NOT NULL,
  reference_no   TEXT,
  notes          TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS supplier_payments_purchase_idx ON public.supplier_payments (purchase_id);
CREATE INDEX IF NOT EXISTS supplier_payments_date_idx ON public.supplier_payments (payment_date DESC);

CREATE TABLE IF NOT EXISTS public.store_expenses (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  voucher_number TEXT NOT NULL UNIQUE,
  expense_date   DATE NOT NULL,
  expense_group  TEXT NOT NULL CHECK (expense_group IN ('operasional', 'investasi', 'pendanaan')),
  category       TEXT NOT NULL,
  description    TEXT NOT NULL,
  amount         NUMERIC(16, 2) NOT NULL CHECK (amount > 0),
  direction      TEXT NOT NULL DEFAULT 'out' CHECK (direction IN ('out', 'in')),
  payment_method TEXT NOT NULL,
  pic            TEXT NOT NULL,
  notes          TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS store_expenses_date_idx ON public.store_expenses (expense_date DESC);

CREATE TABLE IF NOT EXISTS public.stock_opnames (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  opname_number TEXT NOT NULL UNIQUE,
  opname_date   DATE NOT NULL,
  pic           TEXT NOT NULL,
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.stock_opname_items (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  opname_id    UUID NOT NULL REFERENCES public.stock_opnames(id) ON DELETE CASCADE,
  product_id   UUID REFERENCES public.products(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  category     TEXT NOT NULL,
  unit         TEXT NOT NULL,
  system_qty   NUMERIC(14, 4) NOT NULL,
  physical_qty NUMERIC(14, 4) NOT NULL,
  diff_qty     NUMERIC(14, 4) NOT NULL,
  notes        TEXT
);

CREATE INDEX IF NOT EXISTS stock_opname_items_opname_idx ON public.stock_opname_items (opname_id);

CREATE OR REPLACE VIEW public.v_customer_pr_followup AS
SELECT
  o.id AS order_id,
  o.invoice_number,
  o.no_pr,
  o.no_po,
  o.order_date,
  o.customer_name,
  o.department,
  o.pic,
  o.total_amount,
  COALESCE(SUM(p.amount), 0) AS paid_amount,
  GREATEST(o.total_amount - COALESCE(SUM(p.amount), 0), 0) AS remaining_amount,
  CASE
    WHEN COALESCE(SUM(p.amount), 0) >= o.total_amount AND o.total_amount > 0 THEN 'LUNAS'
    WHEN COALESCE(SUM(p.amount), 0) > 0 THEN 'SEBAGIAN'
    ELSE 'BELUM_BAYAR'
  END AS payment_status
FROM public.sales_orders o
LEFT JOIN public.customer_payments p ON p.order_id = o.id
GROUP BY o.id;

CREATE OR REPLACE VIEW public.v_supplier_debt_followup AS
SELECT
  pu.id AS purchase_id,
  pu.invoice_number,
  pu.purchase_date,
  pu.due_date,
  pu.supplier_name,
  pu.pic,
  pu.total_amount,
  COALESCE(SUM(sp.amount), 0) AS paid_amount,
  GREATEST(pu.total_amount - COALESCE(SUM(sp.amount), 0), 0) AS remaining_debt,
  CASE
    WHEN COALESCE(SUM(sp.amount), 0) >= pu.total_amount AND pu.total_amount > 0 THEN 'LUNAS'
    WHEN COALESCE(SUM(sp.amount), 0) > 0 THEN 'SEBAGIAN'
    ELSE 'BELUM_BAYAR'
  END AS payment_status
FROM public.stock_purchases pu
LEFT JOIN public.supplier_payments sp ON sp.purchase_id = pu.id
GROUP BY pu.id;

INSERT INTO storage.buckets (id, name, public)
VALUES ('segarledger-uploads', 'segarledger-uploads', TRUE)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.store_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_purchase_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_opnames ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_opname_items ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'store_profile', 'app_users', 'units', 'departments', 'pics',
    'payment_methods', 'customers', 'suppliers', 'products',
    'sales_orders', 'sales_order_items', 'customer_payments',
    'stock_purchases', 'stock_purchase_items', 'supplier_payments',
    'store_expenses', 'stock_opnames', 'stock_opname_items'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "allow_authenticated_all" ON public.%I;', tbl);
    EXECUTE format(
      'CREATE POLICY "allow_authenticated_all" ON public.%I FOR ALL TO authenticated, service_role USING (true) WITH CHECK (true);',
      tbl
    );
  END LOOP;
END $$;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role, authenticated;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role, authenticated;

INSERT INTO public.store_profile (
  id, store_name, tagline, address, phone, email, bank_info, signer_name, signer_title
) VALUES (
  'default', '', '', '', '', '', '', '', ''
) ON CONFLICT (id) DO NOTHING;
