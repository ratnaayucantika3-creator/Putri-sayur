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

ALTER TABLE public.app_users
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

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

ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_category_check;

CREATE UNIQUE INDEX IF NOT EXISTS products_normalized_name_uidx
  ON public.products (UPPER(TRIM(REGEXP_REPLACE(name, '\s+', ' ', 'g'))));

CREATE INDEX IF NOT EXISTS products_category_idx ON public.products (category);

CREATE TABLE IF NOT EXISTS public.customer_product_prices (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id   UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  product_id    UUID REFERENCES public.products(id) ON DELETE SET NULL,
  product_name  TEXT NOT NULL,
  category      TEXT NOT NULL DEFAULT '',
  unit          TEXT NOT NULL DEFAULT '',
  sell_price    NUMERIC(16, 2) NOT NULL DEFAULT 0 CHECK (sell_price >= 0),
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (customer_name, product_name)
);

CREATE INDEX IF NOT EXISTS cust_prices_customer_idx ON public.customer_product_prices (customer_name);
CREATE INDEX IF NOT EXISTS cust_prices_product_idx ON public.customer_product_prices (product_id);

CREATE SEQUENCE IF NOT EXISTS public.sales_invoice_seq START 1;

CREATE TABLE IF NOT EXISTS public.sales_orders (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_seq        INTEGER NOT NULL DEFAULT nextval('public.sales_invoice_seq'),
  invoice_number     TEXT NOT NULL UNIQUE,
  no_po              TEXT NOT NULL,
  no_pr              TEXT NOT NULL UNIQUE,
  order_date         DATE NOT NULL,
  customer_id        UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  customer_name      TEXT NOT NULL,
  customer_address   TEXT,
  department         TEXT NOT NULL,
  pic                TEXT NOT NULL,
  total_amount       NUMERIC(16, 2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  notes              TEXT,
  delivery_status    TEXT NOT NULL DEFAULT 'DRAFT',
  delivery_date      DATE,
  surat_jalan_number TEXT,
  batch_label        TEXT,
  parent_order_id    UUID REFERENCES public.sales_orders(id) ON DELETE SET NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.sales_orders
  ADD COLUMN IF NOT EXISTS delivery_status TEXT NOT NULL DEFAULT 'DRAFT',
  ADD COLUMN IF NOT EXISTS delivery_date DATE,
  ADD COLUMN IF NOT EXISTS surat_jalan_number TEXT,
  ADD COLUMN IF NOT EXISTS batch_label TEXT,
  ADD COLUMN IF NOT EXISTS parent_order_id UUID REFERENCES public.sales_orders(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS sales_orders_date_idx ON public.sales_orders (order_date DESC);
CREATE INDEX IF NOT EXISTS sales_orders_customer_idx ON public.sales_orders (customer_name);
CREATE INDEX IF NOT EXISTS sales_orders_invoice_seq_desc_idx ON public.sales_orders (invoice_seq DESC);
CREATE INDEX IF NOT EXISTS sales_orders_delivery_status_idx ON public.sales_orders (delivery_status, delivery_date DESC);

CREATE TABLE IF NOT EXISTS public.sales_order_items (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id           UUID NOT NULL REFERENCES public.sales_orders(id) ON DELETE CASCADE,
  product_id         UUID REFERENCES public.products(id) ON DELETE SET NULL,
  product_name       TEXT NOT NULL,
  category           TEXT NOT NULL,
  unit               TEXT NOT NULL,
  qty                NUMERIC(14, 4) NOT NULL CHECK (qty > 0),
  catalog_price      NUMERIC(16, 2) NOT NULL CHECK (catalog_price >= 0),
  subtotal           NUMERIC(16, 2) NOT NULL CHECK (subtotal >= 0),
  buyer_pic          TEXT,
  fulfillment_status TEXT NOT NULL DEFAULT 'PENDING',
  shortfall_note     TEXT
);

ALTER TABLE public.sales_order_items DROP CONSTRAINT IF EXISTS sales_order_items_category_check;
ALTER TABLE public.sales_order_items
  ADD COLUMN IF NOT EXISTS buyer_pic TEXT,
  ADD COLUMN IF NOT EXISTS fulfillment_status TEXT NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS shortfall_note TEXT;

CREATE INDEX IF NOT EXISTS sales_order_items_order_idx ON public.sales_order_items (order_id);
CREATE INDEX IF NOT EXISTS sales_order_items_product_idx ON public.sales_order_items (product_id);
CREATE INDEX IF NOT EXISTS sales_order_items_buyer_pic_idx ON public.sales_order_items (buyer_pic);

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
CREATE INDEX IF NOT EXISTS customer_payments_no_pr_idx ON public.customer_payments (no_pr);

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
CREATE INDEX IF NOT EXISTS stock_purchases_credit_idx ON public.stock_purchases (is_credit, due_date);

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

ALTER TABLE public.stock_purchase_items DROP CONSTRAINT IF EXISTS stock_purchase_items_category_check;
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
CREATE INDEX IF NOT EXISTS supplier_payments_invoice_idx ON public.supplier_payments (invoice_number);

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
CREATE INDEX IF NOT EXISTS store_expenses_group_date_idx ON public.store_expenses (expense_group, expense_date DESC);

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

ALTER TABLE public.stock_opname_items DROP CONSTRAINT IF EXISTS stock_opname_items_category_check;
CREATE INDEX IF NOT EXISTS stock_opname_items_opname_idx ON public.stock_opname_items (opname_id);

CREATE TABLE IF NOT EXISTS public.db_transaction_logs (
  tx_id           UUID PRIMARY KEY,
  action          TEXT NOT NULL CHECK (action IN ('CREATE', 'UPDATE', 'DELETE', 'PROFILE_UPDATE', 'RESET', 'ROLLBACK')),
  collection      TEXT NOT NULL,
  record_id       TEXT,
  actor           TEXT NOT NULL DEFAULT 'anonymous',
  storage_mode    TEXT NOT NULL DEFAULT 'supabase',
  status          TEXT NOT NULL CHECK (status IN ('COMMITTED', 'ROLLED_BACK', 'FAILED')),
  duration_ms     NUMERIC(12, 2) NOT NULL DEFAULT 0,
  summary         TEXT NOT NULL DEFAULT '',
  before_data     JSONB,
  after_data      JSONB,
  rolled_back_at  TIMESTAMPTZ,
  rollback_tx_id  UUID,
  target_tx_id    UUID,
  error_message   TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS db_tx_logs_created_idx ON public.db_transaction_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS db_tx_logs_collection_idx ON public.db_transaction_logs (collection, status);
CREATE INDEX IF NOT EXISTS db_tx_logs_action_idx ON public.db_transaction_logs (action, created_at DESC);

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

CREATE OR REPLACE FUNCTION public.tx_health_ping()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT TRUE;
$$;

CREATE OR REPLACE FUNCTION public.tx_upsert_sales_order(
  p_order JSONB,
  p_items JSONB DEFAULT '[]'::JSONB,
  p_replace_items BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id UUID := (p_order->>'id')::UUID;
  v_customer_id UUID;
  v_parent_id UUID;
  v_order public.sales_orders%ROWTYPE;
  v_items JSONB;
BEGIN
  SELECT id INTO v_customer_id
  FROM public.customers
  WHERE name = p_order->>'customer_name'
  LIMIT 1;

  IF (p_order->>'parent_order_id') ~* '^[0-9a-f-]{36}$' THEN
    v_parent_id := (p_order->>'parent_order_id')::UUID;
  END IF;

  INSERT INTO public.sales_orders (
    id, invoice_seq, invoice_number, no_po, no_pr, order_date,
    customer_id, customer_name, customer_address, department,
    pic, total_amount, notes,
    delivery_status, delivery_date, surat_jalan_number, batch_label, parent_order_id,
    created_at
  ) VALUES (
    v_id,
    (p_order->>'invoice_seq')::INTEGER,
    p_order->>'invoice_number',
    p_order->>'no_po',
    p_order->>'no_pr',
    (p_order->>'order_date')::DATE,
    v_customer_id,
    p_order->>'customer_name',
    NULLIF(p_order->>'customer_address', ''),
    p_order->>'department',
    p_order->>'pic',
    COALESCE((p_order->>'total_amount')::NUMERIC, 0),
    NULLIF(p_order->>'notes', ''),
    COALESCE(NULLIF(p_order->>'delivery_status', ''), 'DRAFT'),
    NULLIF(p_order->>'delivery_date', '')::DATE,
    NULLIF(p_order->>'surat_jalan_number', ''),
    NULLIF(p_order->>'batch_label', ''),
    v_parent_id,
    COALESCE((p_order->>'created_at')::TIMESTAMPTZ, NOW())
  )
  ON CONFLICT (id) DO UPDATE SET
    invoice_seq = EXCLUDED.invoice_seq,
    invoice_number = EXCLUDED.invoice_number,
    no_po = EXCLUDED.no_po,
    no_pr = EXCLUDED.no_pr,
    order_date = EXCLUDED.order_date,
    customer_id = EXCLUDED.customer_id,
    customer_name = EXCLUDED.customer_name,
    customer_address = EXCLUDED.customer_address,
    department = EXCLUDED.department,
    pic = EXCLUDED.pic,
    total_amount = EXCLUDED.total_amount,
    notes = EXCLUDED.notes,
    delivery_status = EXCLUDED.delivery_status,
    delivery_date = EXCLUDED.delivery_date,
    surat_jalan_number = EXCLUDED.surat_jalan_number,
    batch_label = EXCLUDED.batch_label,
    parent_order_id = EXCLUDED.parent_order_id
  RETURNING * INTO v_order;

  IF p_replace_items THEN
    DELETE FROM public.sales_order_items WHERE order_id = v_id;

    INSERT INTO public.sales_order_items (
      id, order_id, product_id, product_name, category, unit, qty, catalog_price, subtotal,
      buyer_pic, fulfillment_status, shortfall_note
    )
    SELECT
      COALESCE(NULLIF(it->>'id', '')::UUID, gen_random_uuid()),
      v_id,
      CASE WHEN (it->>'product_id') ~* '^[0-9a-f-]{36}$' THEN (it->>'product_id')::UUID ELSE NULL END,
      it->>'product_name',
      it->>'category',
      it->>'unit',
      COALESCE((it->>'qty')::NUMERIC, 0),
      COALESCE((it->>'catalog_price')::NUMERIC, 0),
      COALESCE((it->>'subtotal')::NUMERIC, 0),
      NULLIF(it->>'buyer_pic', ''),
      COALESCE(NULLIF(it->>'fulfillment_status', ''), 'PENDING'),
      NULLIF(it->>'shortfall_note', '')
    FROM jsonb_array_elements(COALESCE(p_items, '[]'::JSONB)) AS it;
  END IF;

  UPDATE public.customer_payments
  SET no_pr = v_order.no_pr,
      no_po = v_order.no_po,
      customer_name = v_order.customer_name
  WHERE order_id = v_id;

  SELECT COALESCE(jsonb_agg(to_jsonb(i)), '[]'::JSONB)
  INTO v_items
  FROM public.sales_order_items i
  WHERE i.order_id = v_id;

  RETURN jsonb_build_object('order', to_jsonb(v_order), 'items', v_items);
END;
$$;

CREATE OR REPLACE FUNCTION public.tx_upsert_stock_purchase(
  p_purchase JSONB,
  p_items JSONB DEFAULT '[]'::JSONB,
  p_replace_items BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id UUID := (p_purchase->>'id')::UUID;
  v_supplier_id UUID;
  v_purchase public.stock_purchases%ROWTYPE;
  v_items JSONB;
BEGIN
  SELECT id INTO v_supplier_id
  FROM public.suppliers
  WHERE name = p_purchase->>'supplier_name'
  LIMIT 1;

  INSERT INTO public.stock_purchases (
    id, invoice_number, purchase_date, due_date, supplier_id,
    supplier_name, supplier_address, payment_method, is_credit,
    pic, total_amount, notes, created_at
  ) VALUES (
    v_id,
    p_purchase->>'invoice_number',
    (p_purchase->>'purchase_date')::DATE,
    NULLIF(p_purchase->>'due_date', '')::DATE,
    v_supplier_id,
    p_purchase->>'supplier_name',
    NULLIF(p_purchase->>'supplier_address', ''),
    p_purchase->>'payment_method',
    COALESCE((p_purchase->>'is_credit')::BOOLEAN, FALSE),
    p_purchase->>'pic',
    COALESCE((p_purchase->>'total_amount')::NUMERIC, 0),
    NULLIF(p_purchase->>'notes', ''),
    COALESCE((p_purchase->>'created_at')::TIMESTAMPTZ, NOW())
  )
  ON CONFLICT (id) DO UPDATE SET
    invoice_number = EXCLUDED.invoice_number,
    purchase_date = EXCLUDED.purchase_date,
    due_date = EXCLUDED.due_date,
    supplier_id = EXCLUDED.supplier_id,
    supplier_name = EXCLUDED.supplier_name,
    supplier_address = EXCLUDED.supplier_address,
    payment_method = EXCLUDED.payment_method,
    is_credit = EXCLUDED.is_credit,
    pic = EXCLUDED.pic,
    total_amount = EXCLUDED.total_amount,
    notes = EXCLUDED.notes
  RETURNING * INTO v_purchase;

  IF p_replace_items THEN
    DELETE FROM public.stock_purchase_items WHERE purchase_id = v_id;

    INSERT INTO public.stock_purchase_items (
      id, purchase_id, product_id, product_name, category, unit, qty, buy_price, subtotal
    )
    SELECT
      COALESCE(NULLIF(it->>'id', '')::UUID, gen_random_uuid()),
      v_id,
      CASE WHEN (it->>'product_id') ~* '^[0-9a-f-]{36}$' THEN (it->>'product_id')::UUID ELSE NULL END,
      it->>'product_name',
      it->>'category',
      it->>'unit',
      COALESCE((it->>'qty')::NUMERIC, 0),
      COALESCE((it->>'buy_price')::NUMERIC, 0),
      COALESCE((it->>'subtotal')::NUMERIC, 0)
    FROM jsonb_array_elements(COALESCE(p_items, '[]'::JSONB)) AS it;
  END IF;

  UPDATE public.supplier_payments
  SET invoice_number = v_purchase.invoice_number,
      supplier_name = v_purchase.supplier_name
  WHERE purchase_id = v_id;

  SELECT COALESCE(jsonb_agg(to_jsonb(i)), '[]'::JSONB)
  INTO v_items
  FROM public.stock_purchase_items i
  WHERE i.purchase_id = v_id;

  RETURN jsonb_build_object('purchase', to_jsonb(v_purchase), 'items', v_items);
END;
$$;

CREATE OR REPLACE FUNCTION public.tx_upsert_stock_opname(
  p_opname JSONB,
  p_items JSONB DEFAULT '[]'::JSONB,
  p_replace_items BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id UUID := (p_opname->>'id')::UUID;
  v_opname public.stock_opnames%ROWTYPE;
  v_items JSONB;
BEGIN
  INSERT INTO public.stock_opnames (
    id, opname_number, opname_date, pic, notes, created_at
  ) VALUES (
    v_id,
    p_opname->>'opname_number',
    (p_opname->>'opname_date')::DATE,
    p_opname->>'pic',
    NULLIF(p_opname->>'notes', ''),
    COALESCE((p_opname->>'created_at')::TIMESTAMPTZ, NOW())
  )
  ON CONFLICT (id) DO UPDATE SET
    opname_number = EXCLUDED.opname_number,
    opname_date = EXCLUDED.opname_date,
    pic = EXCLUDED.pic,
    notes = EXCLUDED.notes
  RETURNING * INTO v_opname;

  IF p_replace_items THEN
    DELETE FROM public.stock_opname_items WHERE opname_id = v_id;

    INSERT INTO public.stock_opname_items (
      id, opname_id, product_id, product_name, category, unit, system_qty, physical_qty, diff_qty, notes
    )
    SELECT
      gen_random_uuid(),
      v_id,
      CASE WHEN (it->>'product_id') ~* '^[0-9a-f-]{36}$' THEN (it->>'product_id')::UUID ELSE NULL END,
      it->>'product_name',
      it->>'category',
      it->>'unit',
      COALESCE((it->>'system_qty')::NUMERIC, 0),
      COALESCE((it->>'physical_qty')::NUMERIC, 0),
      COALESCE((it->>'diff_qty')::NUMERIC, 0),
      NULLIF(it->>'notes', '')
    FROM jsonb_array_elements(COALESCE(p_items, '[]'::JSONB)) AS it;
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(i)), '[]'::JSONB)
  INTO v_items
  FROM public.stock_opname_items i
  WHERE i.opname_id = v_id;

  RETURN jsonb_build_object('opname', to_jsonb(v_opname), 'items', v_items);
END;
$$;

CREATE OR REPLACE FUNCTION public.tx_delete_with_snapshot(
  p_collection TEXT,
  p_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_record JSONB;
  v_items JSONB := '[]'::JSONB;
  v_cascaded JSONB := '[]'::JSONB;
BEGIN
  IF p_collection = 'orders' THEN
    SELECT to_jsonb(o) INTO v_record FROM public.sales_orders o WHERE o.id = p_id;
    IF v_record IS NULL THEN RETURN NULL; END IF;
    SELECT COALESCE(jsonb_agg(to_jsonb(i)), '[]'::JSONB) INTO v_items
      FROM public.sales_order_items i WHERE i.order_id = p_id;
    SELECT COALESCE(jsonb_agg(to_jsonb(p)), '[]'::JSONB) INTO v_cascaded
      FROM public.customer_payments p WHERE p.order_id = p_id;
    DELETE FROM public.sales_orders WHERE id = p_id;
    RETURN jsonb_build_object('record', v_record, 'items', v_items, 'cascadedPayments', v_cascaded);

  ELSIF p_collection = 'purchases' THEN
    SELECT to_jsonb(p) INTO v_record FROM public.stock_purchases p WHERE p.id = p_id;
    IF v_record IS NULL THEN RETURN NULL; END IF;
    SELECT COALESCE(jsonb_agg(to_jsonb(i)), '[]'::JSONB) INTO v_items
      FROM public.stock_purchase_items i WHERE i.purchase_id = p_id;
    SELECT COALESCE(jsonb_agg(to_jsonb(sp)), '[]'::JSONB) INTO v_cascaded
      FROM public.supplier_payments sp WHERE sp.purchase_id = p_id;
    DELETE FROM public.stock_purchases WHERE id = p_id;
    RETURN jsonb_build_object('record', v_record, 'items', v_items, 'cascadedSupplierPayments', v_cascaded);

  ELSIF p_collection = 'opnames' THEN
    SELECT to_jsonb(op) INTO v_record FROM public.stock_opnames op WHERE op.id = p_id;
    IF v_record IS NULL THEN RETURN NULL; END IF;
    SELECT COALESCE(jsonb_agg(to_jsonb(i)), '[]'::JSONB) INTO v_items
      FROM public.stock_opname_items i WHERE i.opname_id = p_id;
    DELETE FROM public.stock_opnames WHERE id = p_id;
    RETURN jsonb_build_object('record', v_record, 'items', v_items);

  ELSE
    CASE p_collection
      WHEN 'units' THEN
        SELECT to_jsonb(t) INTO v_record FROM public.units t WHERE t.id = p_id;
        IF v_record IS NOT NULL THEN DELETE FROM public.units WHERE id = p_id; END IF;
      WHEN 'departments' THEN
        SELECT to_jsonb(t) INTO v_record FROM public.departments t WHERE t.id = p_id;
        IF v_record IS NOT NULL THEN DELETE FROM public.departments WHERE id = p_id; END IF;
      WHEN 'pics' THEN
        SELECT to_jsonb(t) INTO v_record FROM public.pics t WHERE t.id = p_id;
        IF v_record IS NOT NULL THEN DELETE FROM public.pics WHERE id = p_id; END IF;
      WHEN 'paymentMethods' THEN
        SELECT to_jsonb(t) INTO v_record FROM public.payment_methods t WHERE t.id = p_id;
        IF v_record IS NOT NULL THEN DELETE FROM public.payment_methods WHERE id = p_id; END IF;
      WHEN 'customers' THEN
        SELECT to_jsonb(t) INTO v_record FROM public.customers t WHERE t.id = p_id;
        IF v_record IS NOT NULL THEN DELETE FROM public.customers WHERE id = p_id; END IF;
      WHEN 'customerPrices' THEN
        SELECT to_jsonb(t) INTO v_record FROM public.customer_product_prices t WHERE t.id = p_id;
        IF v_record IS NOT NULL THEN DELETE FROM public.customer_product_prices WHERE id = p_id; END IF;
      WHEN 'suppliers' THEN
        SELECT to_jsonb(t) INTO v_record FROM public.suppliers t WHERE t.id = p_id;
        IF v_record IS NOT NULL THEN DELETE FROM public.suppliers WHERE id = p_id; END IF;
      WHEN 'users' THEN
        SELECT to_jsonb(t) INTO v_record FROM public.app_users t WHERE t.id = p_id;
        IF v_record IS NOT NULL THEN DELETE FROM public.app_users WHERE id = p_id; END IF;
      WHEN 'products' THEN
        SELECT to_jsonb(t) INTO v_record FROM public.products t WHERE t.id = p_id;
        IF v_record IS NOT NULL THEN DELETE FROM public.products WHERE id = p_id; END IF;
      WHEN 'payments' THEN
        SELECT to_jsonb(t) INTO v_record FROM public.customer_payments t WHERE t.id = p_id;
        IF v_record IS NOT NULL THEN DELETE FROM public.customer_payments WHERE id = p_id; END IF;
      WHEN 'supplierPayments' THEN
        SELECT to_jsonb(t) INTO v_record FROM public.supplier_payments t WHERE t.id = p_id;
        IF v_record IS NOT NULL THEN DELETE FROM public.supplier_payments WHERE id = p_id; END IF;
      WHEN 'expenses' THEN
        SELECT to_jsonb(t) INTO v_record FROM public.store_expenses t WHERE t.id = p_id;
        IF v_record IS NOT NULL THEN DELETE FROM public.store_expenses WHERE id = p_id; END IF;
      ELSE
        RAISE EXCEPTION 'Unknown collection: %', p_collection;
    END CASE;

    IF v_record IS NULL THEN RETURN NULL; END IF;
    RETURN jsonb_build_object('record', v_record);
  END IF;
END;
$$;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'store_profile', 'app_users', 'units', 'departments', 'pics',
    'payment_methods', 'customers', 'customer_product_prices', 'suppliers',
    'products', 'sales_orders', 'sales_order_items', 'customer_payments',
    'stock_purchases', 'stock_purchase_items', 'supplier_payments',
    'store_expenses', 'stock_opnames', 'stock_opname_items', 'db_transaction_logs'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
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

GRANT EXECUTE ON FUNCTION public.tx_health_ping() TO service_role, authenticated;
GRANT EXECUTE ON FUNCTION public.tx_upsert_sales_order(JSONB, JSONB, BOOLEAN) TO service_role, authenticated;
GRANT EXECUTE ON FUNCTION public.tx_upsert_stock_purchase(JSONB, JSONB, BOOLEAN) TO service_role, authenticated;
GRANT EXECUTE ON FUNCTION public.tx_upsert_stock_opname(JSONB, JSONB, BOOLEAN) TO service_role, authenticated;
GRANT EXECUTE ON FUNCTION public.tx_delete_with_snapshot(TEXT, UUID) TO service_role, authenticated;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'store_profile',
    'app_users',
    'units',
    'departments',
    'pics',
    'payment_methods',
    'customers',
    'customer_product_prices',
    'suppliers',
    'products',
    'sales_orders',
    'sales_order_items',
    'customer_payments',
    'stock_purchases',
    'stock_purchase_items',
    'supplier_payments',
    'store_expenses',
    'stock_opnames',
    'stock_opname_items'
  ]
  LOOP
    IF EXISTS (
      SELECT 1
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = tbl
    ) AND NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
    END IF;
  END LOOP;
END $$;

INSERT INTO public.store_profile (id, store_name, tagline, logo_url, address, phone, email, bank_info, signer_name, signer_title, initial_capital, initial_capital_date) VALUES
  ('default', 'contoh', 'Supplier Sayur & Buah Segar Berkualitas — Grosir & HORECA', '/store-logo-default.svg', 'Jl. Pasar Induk Kramat Jati Blok C No. 18, Jakarta Timur 13540', '021-8088-4512 / 0812-9876-5432', 'billing@segarnusantara.co.id', 'Bank BCA 524-098-1122 a.n. CV. Segar Nusantara Abadi | Bank Mandiri 124-00-0991827-4', 'Raka Pratama', 'Finance & Operations Manager', 25000000, '2026-12-01')
ON CONFLICT (id) DO UPDATE SET store_name = EXCLUDED.store_name, tagline = EXCLUDED.tagline, logo_url = EXCLUDED.logo_url, address = EXCLUDED.address, phone = EXCLUDED.phone, email = EXCLUDED.email, bank_info = EXCLUDED.bank_info, signer_name = EXCLUDED.signer_name, signer_title = EXCLUDED.signer_title, initial_capital = EXCLUDED.initial_capital, initial_capital_date = EXCLUDED.initial_capital_date;

INSERT INTO public.app_users (id, username, password_hash, full_name, role, is_active, created_at) VALUES
  ('01fe8a01-d66b-5ec6-9068-b59835a5cb9b', 'Putri', 'scrypt$7bced4d2968201e089492579a7528cda$cec68e3f78a3e4e528311eae3e5678d5fde689bd5debfa63275f97791e8a56f94033d8be8b3d78836c7d7e64cfd24f149a4a74c1aa53ec5c4475cc1387f05941', 'Putri', 'Master', TRUE, '2026-12-13T21:31:43.502176+00:00'),
  ('93e5e0fe-6bc8-51eb-87a9-bdb955879503', 'admin', 'scrypt$a665fd80de2b2a92bd98256cf30a5984$3bd6d50cfbab5c4d1f66a02ed057fc557883b2f08b3c4f41394a964fe44eeb78d57918bb60e1eecc194a0c31d76fac784527a7894fa902a7af47caac860c3ea0', 'Raka Pratama', 'Admin', TRUE, '2026-12-13T21:31:43.502176+00:00'),
  ('269b5f10-ee4d-5d20-bcd5-a1847b7311e6', 'kasir', 'scrypt$cf510200ccc3db955730605ae42208ac$3b6a79a130d293a66d0044aad954db5412e6a2e9add746897abf9bd0d984a229213c2b927561929dd0254eafb645609cec8ec88d792f0724933f4af74f7ada58', 'Dina Safitri', 'Admin', TRUE, '2026-12-13T21:31:43.502176+00:00')
ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash, full_name = EXCLUDED.full_name, role = EXCLUDED.role, is_active = EXCLUDED.is_active;

INSERT INTO public.units (id, name, description, created_at) VALUES
  ('59ef8b16-156c-5edd-a364-69b0e285d67f', 'Box', 'Kardus / Box karton', '2026-12-13T21:31:43.502176+00:00'),
  ('d85ebe9a-1999-5ecf-aa3a-1cc8e8eaceb1', 'Buah', 'Per buah utuh (Semangka, melon, pepaya, nanas)', '2026-12-13T21:31:43.502176+00:00'),
  ('3b8bb74c-c6cc-52d2-a85d-0af774de351b', 'Bungkus', 'Bungkus kemasan (Kwetiaw, bahan kering)', '2026-12-13T21:31:43.502176+00:00'),
  ('c84a0218-0402-5eb6-9fe0-935c50f91150', 'Butir', 'Per butir (Kelapa muda, telur asin)', '2026-12-13T21:31:43.502176+00:00'),
  ('f624e9f0-ae7d-53b6-acc0-b5c578d85b18', 'Gram', 'Gram (Rempah/bumbu timbang kecil)', '2026-12-13T21:31:43.502176+00:00'),
  ('387b7760-1f3c-5f61-a938-5759b5ff128f', 'Ikat', 'Ikat (Sayuran daun: bayam, kangkung, sawi, daun bawang)', '2026-12-13T21:31:43.502176+00:00'),
  ('3cbb9009-bff2-5da0-a52f-1b02ce0bf920', 'Kaleng', 'Per kaleng (Kacang merah kaleng)', '2026-12-13T21:31:43.502176+00:00'),
  ('a2937d1c-0e35-5a58-9cfb-138858cb8eef', 'Karung', 'Karung besar (Kentang, bawang grosir)', '2026-12-13T21:31:43.502176+00:00'),
  ('9df31580-829a-50d8-9264-e332eb4cb2e9', 'Kg', 'Kilogram (Sayur umbi, cabai, bawang, buah timbang)', '2026-12-13T21:31:43.502176+00:00'),
  ('e3dc217d-b84a-5148-87af-4061ed038609', 'Krat', 'Krat plastik / kayu grosir', '2026-12-13T21:31:43.502176+00:00'),
  ('46129a17-95a1-534e-addb-bc1f9196eeb6', 'Liter', 'Satuan Liter', '2026-12-14T18:19:22.070902+00:00'),
  ('484824dc-91d8-56d6-b6c9-db088c5a0497', 'Pack', 'Kemasan pack / mika (Enoki, stroberi, bumbu, frozen)', '2026-12-13T21:31:43.502176+00:00'),
  ('269ba966-d642-5dcf-99e8-3c862afc1cae', 'Papan', 'Per papan (Tempe, oncom)', '2026-12-13T21:31:43.502176+00:00'),
  ('3cfd1a01-39af-5f0a-9ca5-759fc16187d8', 'Pcs', 'Pieces / Satuan per potong/biji (Tahu, lontong, Sun Kara)', '2026-12-13T21:31:43.502176+00:00'),
  ('f96e4c4d-8c21-5e97-b25a-48257946695f', 'Sisir', 'Per sisir (Pisang)', '2026-12-13T21:31:43.502176+00:00')
ON CONFLICT (name) DO UPDATE SET description = EXCLUDED.description;

INSERT INTO public.departments (id, name, description, created_at) VALUES
  ('e1f5e80a-c2a3-598b-a3f7-bd3d10d90b14', 'Cold Kitchen & Juice Bar', 'Salad bar, buah potong, dan jus segar', '2026-12-13T21:45:44.30033+00:00'),
  ('5ba8c9ae-4df0-5a41-a93f-1454d179d06c', 'F&B / Banquet', 'Event, catering, dan jamuan', '2026-12-13T21:45:44.30033+00:00'),
  ('b9c75674-ba68-5af4-88fb-66737cfe5527', 'General Affairs (GA)', 'Kebutuhan umum & konsumsi rapat', '2026-12-13T21:45:44.30033+00:00'),
  ('d0e1d8a7-78b9-50e4-bd8a-89ad7d018480', 'Kitchen / Dapur Utama', 'Kebutuhan bahan masak dapur utama', '2026-12-13T21:45:44.30033+00:00'),
  ('a6ba85a7-89ea-56aa-a64c-4b679919e968', 'Pantry & Canteen', 'Kantin karyawan dan pantry kantor', '2026-12-13T21:45:44.30033+00:00'),
  ('e27a8603-ce33-50d6-aad3-b90dab7389ed', 'Purchasing / Procurement', 'Pembelian terpusat perusahaan', '2026-12-13T21:45:44.30033+00:00')
ON CONFLICT (name) DO UPDATE SET description = EXCLUDED.description;

INSERT INTO public.pics (id, name, role, phone, created_at) VALUES
  ('f5a2b051-1dce-559c-9916-f6295c566783', 'Ayu Lestari', 'Admin Purchasing & Opname', '0857-3322-1199', '2026-12-13T21:45:44.463432+00:00'),
  ('3164f7f0-9e6f-599c-a077-b86e64e79eaa', 'Budi Santoso', 'Staff Gudang & Belanja', '0813-4455-6677', '2026-12-13T21:45:44.463432+00:00'),
  ('0489ec27-34c8-5319-b91c-2d73fad6283d', 'Dina Safitri', 'Admin Penjualan & Kasir', '0812-1100-2233', '2026-12-13T21:45:44.463432+00:00'),
  ('2d138504-0b9e-5897-8904-cf39cc74a29e', 'Raka Pratama', 'Finance & Operations Manager', '0811-9988-7766', '2026-12-13T21:45:44.463432+00:00')
ON CONFLICT (name) DO UPDATE SET role = EXCLUDED.role, phone = EXCLUDED.phone;

INSERT INTO public.payment_methods (id, name, type, account_info, opening_balance, opening_balance_date, created_at) VALUES
  ('0aa3d16c-f64d-52d5-b0ea-ab05d01734a2', 'Giro / Cek', 'bank', 'Kliring Bank BCA', 0, '2026-12-01', '2026-12-13T21:31:43.502176+00:00'),
  ('9de6bb03-9fb1-5d2d-9f81-06610fc9f3a6', 'QRIS Toko', 'ewallet', 'QRIS Merchant Segar Nusantara', 0, '2026-12-01', '2026-12-13T21:31:43.502176+00:00'),
  ('68616534-c974-530f-854c-7033755006e2', 'Tempo / Utang Supplier', 'credit', 'Pembayaran tempo 7-14 hari', 0, '2026-12-01', '2026-12-13T21:31:43.502176+00:00'),
  ('1d93b2d6-5e74-5fd4-961e-4d3521fb3f6a', 'Transfer Bank BCA', 'bank', 'BCA 524-098-1122 a.n. CV. Segar Nusantara Abadi', 15000000, '2026-12-01', '2026-12-13T21:31:43.502176+00:00'),
  ('7ae99730-53ad-532b-9787-7849b53276b8', 'Transfer Bank Mandiri', 'bank', 'Mandiri 124-00-0991827-4', 5000000, '2026-12-01', '2026-12-13T21:31:43.502176+00:00'),
  ('c57e0c05-a393-5930-9e47-6781c119c537', 'Tunai (Cash)', 'cash', 'Kas Laci Toko', 5000000, '2026-12-01', '2026-12-13T21:31:43.502176+00:00')
ON CONFLICT (name) DO UPDATE SET type = EXCLUDED.type, account_info = EXCLUDED.account_info, opening_balance = EXCLUDED.opening_balance, opening_balance_date = EXCLUDED.opening_balance_date;

INSERT INTO public.customers (id, name, address, phone, default_department, departments, notes, created_at) VALUES
  ('e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '', NULL, '', '{}'::TEXT[], NULL, '2026-12-14T18:19:22.240743+00:00'),
  ('da5dfcbd-d0be-5a35-9d28-c1d568918528', 'FreshJuice & Salad Co.', 'SCBD District 8, Jl. Senopati, Jakarta Selatan', '0813-8821-0092', 'Cold Kitchen & Juice Bar', ARRAY['Cold Kitchen & Juice Bar', 'Central Kitchen']::TEXT[], NULL, '2026-12-13T21:45:44.780884+00:00'),
  ('d3ab06b5-0997-5e5a-92e7-9504c2134c63', 'Hotel Santika Premiere', 'Jl. Aipda KS Tubun No. 7, Slipi, Jakarta Barat', '021-5361777', 'Kitchen / Dapur Utama', ARRAY['Kitchen / Dapur Utama', 'F&B / Banquet', 'Cold Kitchen & Juice Bar', 'Pantry & Canteen', 'baru']::TEXT[], NULL, '2026-12-13T21:45:44.780884+00:00'),
  ('9ea0ff63-cde6-523b-8ea4-4c2f4570fa64', 'PT. Karya Boga Catering', 'Jl. Kemang Raya No. 45, Jakarta Selatan', '021-7982210', 'F&B / Banquet', ARRAY['F&B / Banquet', 'Kitchen / Dapur Utama', 'Purchasing / Procurement']::TEXT[], NULL, '2026-12-13T21:45:44.780884+00:00'),
  ('92ab4c0e-7608-56cd-9b16-6bc767e038d3', 'Resto Dapur Sunda Rasa', 'Jl. Tebet Raya No. 88, Jakarta Selatan', '021-8379112', 'Kitchen / Dapur Utama', ARRAY['Kitchen / Dapur Utama', 'Bar & Minuman']::TEXT[], NULL, '2026-12-13T21:45:44.780884+00:00'),
  ('e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '', NULL, '', '{}'::TEXT[], NULL, '2026-12-14T18:19:22.240743+00:00'),
  ('858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '', NULL, '', '{}'::TEXT[], NULL, '2026-12-14T18:19:22.240743+00:00'),
  ('ce92bf52-18f2-59ae-a79f-472e4028ec12', 'RS. Medika Sejahtera', 'Jl. Boulevard Raya Blok QA-1, Kelapa Gading, Jakarta Utara', '021-4520991', 'Pantry & Canteen', ARRAY['Pantry & Canteen', 'Instalasi Gizi Pasien', 'General Affairs (GA)']::TEXT[], NULL, '2026-12-13T21:45:44.780884+00:00')
ON CONFLICT (name) DO UPDATE SET address = EXCLUDED.address, phone = EXCLUDED.phone, default_department = EXCLUDED.default_department, departments = EXCLUDED.departments, notes = EXCLUDED.notes;

INSERT INTO public.suppliers (id, name, address, phone, contact_person, notes, created_at) VALUES
  ('0af0bed8-fc76-5709-94dd-b29b156df8f6', 'Koperasi Tani Dieng & Brastagi', 'Gudang Distribusi Cikopo No. 12, Purwakarta / Pengiriman Harian JKT', '0856-7711-8899', 'Ibu Sri Wahyuni', 'Spesialis kentang Dieng, wortel Brastagi, brokoli, dan kol', '2026-12-13T21:45:44.935029+00:00'),
  ('0a1da1c8-5f83-50cc-a92b-68da474a1ebf', 'Lapak Sayur Induk Pak Haji Ahmad', 'Pasar Induk Kramat Jati Los B No. 14, Jakarta Timur', '0812-8877-3344', 'H. Ahmad Fauzi', 'Supplier utama sayur lokal, cabai, bawang, wortel', '2026-12-13T21:45:44.935029+00:00'),
  ('1c22eca9-455e-5923-89ef-ef551e8b2dc7', 'UD. Buah Segar Lembang & Impor', 'Jl. Raya Bogor KM 22, Pasar Induk Blok Buah No. 9, Jakarta Timur', '0813-9900-1122', 'Pak Hendra', 'Buah lokal & impor grade A, melayani tempo 7 hari', '2026-12-13T21:45:44.935029+00:00')
ON CONFLICT (name) DO UPDATE SET address = EXCLUDED.address, phone = EXCLUDED.phone, contact_person = EXCLUDED.contact_person, notes = EXCLUDED.notes;

INSERT INTO public.products (id, code, name, category, unit, catalog_price, reference_buy_price, min_stock, image_url, notes, created_at) VALUES
  ('9f531bc3-5fb1-5709-928e-a4d4020d15a8', 'BH-001', 'ALPUKAT MENTEGA', 'Buah', 'Kg', 38000, 27000, 10, 'https://urittqyqgxwxowjjyybh.supabase.co/storage/v1/object/public/segarledger-uploads/uploads/ALPUKAT_MENTEGA_1797215338308.jpg', NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('32a63f81-5ef3-5322-befc-0a347e44e24c', 'BH-002', 'ANGGUR HIJAU MUSCAT', 'Buah', 'Kg', 95000, 74000, 5, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('021c19f4-4c64-51bf-a3b3-87141712865e', 'BH-003', 'ANGGUR MERAH', 'Buah', 'Kg', 58000, 44000, 8, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('89b726d5-7b3d-5991-8fe9-605d293d3e3b', 'BH-004', 'ANGGUR HITAM', 'Buah', 'Kg', 78000, 60000, 6, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('ca6fb188-5edb-5a9f-8b67-28974df36012', 'BH-005', 'APEL FUJI', 'Buah', 'Kg', 44000, 32000, 12, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('bbcf65d6-f349-55d2-97f2-a548fc154fcf', 'BH-006', 'APPLE GREEN GRANNY', 'Buah', 'Kg', 54000, 41000, 8, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('244eedb5-2e18-5a8d-bea0-a7be7c0451ca', 'BH-007', 'APEL HIJAU USA', 'Buah', 'Kg', 56000, 42000, 8, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('68093591-1679-5cfc-81d6-cd12910b0c89', 'BH-008', 'APEL MALANG', 'Buah', 'Kg', 32000, 22000, 10, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('c79d8f78-c56b-58f9-ad8a-ace4deefcf6b', 'BH-009', 'APEL MERAH', 'Buah', 'Kg', 46000, 34000, 10, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('a2cb6169-78b7-5b11-b1e1-fe26a302957c', 'BH-010', 'APPLE RED WASHINGTON', 'Buah', 'Kg', 58000, 44000, 8, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('2957daa9-9c03-5990-b535-9ab0e5140b5a', 'BH-011', 'BELIMBING', 'Buah', 'Kg', 24000, 16500, 8, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('6254deb4-9485-5413-8855-e793ebdedbb2', 'BH-012', 'BENGKUANG', 'Buah', 'Kg', 16000, 10500, 10, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('abfebed0-9222-501c-afc9-64f64fa26985', 'BH-013', 'BUAH NAGA MERAH (DRAGON FRUIT RED)', 'Buah', 'Kg', 26000, 18000, 12, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('528ae45d-3694-58df-a046-196592537354', 'BH-014', 'CENDOL', 'Buah', 'Pack', 14000, 9500, 10, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('d2de4020-ca2f-5ff0-a239-f85a1bca5577', 'BH-015', 'GRAPE BLACK AUTUMN SEEDLESS', 'Buah', 'Kg', 86000, 66000, 5, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('bc3276f5-8e9e-590b-b136-a8e0d452a33c', 'BH-016', 'GRAPE FRUIT GREEN', 'Buah', 'Kg', 52000, 38000, 6, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('b7c9213d-1e5d-5915-8aa5-f121f4b1ef73', 'BH-017', 'JAMBU AIR', 'Buah', 'Kg', 26000, 18000, 8, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('f0d26767-7692-5987-9c5b-2417e6a5066b', 'BH-018', 'JAMBU BIJI', 'Buah', 'Kg', 20000, 13500, 10, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('a7ed2ad0-bf7e-5133-ad92-b8d59980e0b5', 'BH-019', 'JERUK WOKAM', 'Buah', 'Kg', 38000, 28000, 10, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('fdce4c7f-2550-5a1b-a718-4c88802366d4', 'BH-020', 'JERUK MANDARIN', 'Buah', 'Kg', 42000, 31000, 10, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('834d578a-37b2-5b54-a147-7acfb4596500', 'BH-021', 'JERUK MEDAN', 'Buah', 'Kg', 30000, 21000, 12, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('74c09607-3328-56b2-9cdd-fb30c0456590', 'BH-022', 'JERUK MEDAN LOKAL', 'Buah', 'Kg', 26000, 18000, 12, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('038c0010-352a-5773-8562-258292a8558b', 'BH-023', 'JERUK PERAS', 'Buah', 'Kg', 22000, 15000, 15, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('224a516f-667d-5468-af87-0fe565aed083', 'BH-024', 'JERUK SUNKIST', 'Buah', 'Kg', 44000, 32000, 10, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('6564c57a-46de-5d5e-bd93-8a0da5bbc6b5', 'BH-025', 'KELAPA MUDA KUPAS', 'Buah', 'Butir', 16000, 10500, 12, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('7f6a8a7f-456e-5d87-9045-3e56b68dba31', 'BH-026', 'KIWI', 'Buah', 'Kg', 78000, 60000, 5, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('bd9ffd29-131c-5876-873b-43a5e7058abe', 'BH-027', 'LEMON BIG IMPORT', 'Buah', 'Kg', 42000, 30000, 8, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('4f8d1c77-783d-5ac6-9114-19f4710742d1', 'BH-028', 'LEMON KUNING LOKAL', 'Buah', 'Kg', 28000, 19500, 10, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('d7edf956-0434-57b1-92fd-ee45760b707b', 'BH-029', 'LEMON YELLOW BIG IMPORT', 'Buah', 'Kg', 45000, 33000, 8, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('866bf64d-df14-54f5-88ea-c651311bada1', 'BH-030', 'LENGKENG', 'Buah', 'Kg', 46000, 34000, 8, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('8ab6df4c-9892-5344-8231-6435bdb96bc1', 'BH-031', 'MANGGA', 'Buah', 'Kg', 28000, 19500, 10, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('031a6f3f-c371-5590-b9c8-b80db7bec146', 'BH-032', 'MANGGA HARUM MANIS', 'Buah', 'Kg', 32000, 22500, 10, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('9f358c36-aa25-5f53-b4c1-9b6c4bbe19a7', 'BH-033', 'MANGGA MUDA', 'Buah', 'Kg', 22000, 15000, 8, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('5db6be53-826b-52eb-9cf1-7a9b3c041873', 'BH-034', 'MANGGIS', 'Buah', 'Kg', 38000, 27000, 8, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('e28a6528-ab7e-523d-bb0b-299a287a3d48', 'BH-035', 'MELON', 'Buah', 'Buah', 36000, 25000, 8, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('4dcbf4f8-ac2f-53ef-b8ce-4af0c6b13896', 'BH-036', 'NANAS SUNPRIDE BESAR', 'Buah', 'Buah', 28000, 19500, 8, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('bd6a1e94-ea5a-52cb-83b4-8b8b41023de4', 'BH-037', 'NANAS SUNPRIDE SEDANG', 'Buah', 'Buah', 22000, 15000, 8, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('adb7effa-2604-5415-bcb6-762ad524dd42', 'BH-038', 'NANGKA MATANG', 'Buah', 'Kg', 34000, 24000, 6, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('d719d17f-2bf3-5b37-98fa-959dddbe4a12', 'BH-039', 'ORANGE SUNKIST NAVEL', 'Buah', 'Kg', 48000, 36000, 8, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('cc1d464c-a0e9-520c-a6b4-b8ec1a103e3e', 'BH-040', 'PEAR', 'Buah', 'Kg', 38000, 27000, 10, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('60497aa9-6a4c-5565-84a8-0a99cea3bc04', 'BH-041', 'PEPAYA', 'Buah', 'Buah', 16000, 10500, 8, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('58ce3994-abba-5764-989e-431f1516ba9b', 'BH-042', 'PEPAYA CALIFORNIA', 'Buah', 'Buah', 20000, 13000, 10, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('af7cbbe5-44af-5e3b-938f-9fd037f53115', 'BH-043', 'PINEAPPLE SUNPRIDE', 'Buah', 'Buah', 26000, 18000, 8, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('ba3b9184-e27f-5f88-9f2c-85b84036cfab', 'BH-044', 'PISANG AMBON', 'Buah', 'Sisir', 26000, 18000, 10, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('868c6b67-93be-5c65-9298-a5dc83d099c9', 'BH-045', 'PISANG KEPOK', 'Buah', 'Sisir', 24000, 16500, 10, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('d0622f92-8786-56bb-ae30-6995a8ba7025', 'BH-046', 'PISANG CAVENDISH', 'Buah', 'Sisir', 30000, 21000, 10, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('8170c0d9-4b62-5035-a6ae-e5e2965d60e7', 'BH-047', 'PISANG SUNPRIDE', 'Buah', 'Sisir', 32000, 22500, 10, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('40c72e01-25a4-5fe3-ad9b-0f87788ea080', 'BH-048', 'PISANG TANDUK', 'Buah', 'Sisir', 28000, 19500, 8, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('00e00951-56a0-531f-82b1-40734316f76f', 'BH-049', 'RAMBUTAN', 'Buah', 'Kg', 24000, 16500, 8, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('76cec5ee-9690-517d-8d61-458023e2a2d5', 'BH-050', 'SALAK', 'Buah', 'Kg', 18000, 12000, 10, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('86079894-6707-55ec-840b-88e1cc49cefc', 'BH-051', 'SALAK PONDOH', 'Buah', 'Kg', 22000, 15000, 10, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('b0930d14-f8f1-5148-98eb-4039180a4a38', 'BH-052', 'SEMANGKA', 'Buah', 'Buah', 38000, 26000, 8, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('74e4c68b-1639-5d12-8ee0-8aecbeb16f61', 'BH-053', 'SEMANGKA KUNING', 'Buah', 'Buah', 42000, 29000, 6, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('46fda1ff-d8ce-5805-b41f-2c8265502578', 'BH-054', 'STRAWBERRY', 'Buah', 'Pack', 24000, 16500, 10, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('2f16a190-0600-5bb6-8dc2-dc3edbf08efe', 'BH-055', 'WATER MELON RED SEEDLESS', 'Buah', 'Buah', 44000, 30000, 8, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('0c3edc5d-f9cf-5bc1-837c-377e55aafe04', 'BH-056', 'BUAH NAGA', 'Buah', 'Kg', 37000, 27750, 5, NULL, NULL, '2026-12-14T18:19:22.51983+00:00'),
  ('beb8b154-61c7-5580-8889-c31c60d9ae3a', 'BH-057', 'DRAGON FRUIT RED', 'Buah', 'Kg', 37000, 27750, 5, NULL, NULL, '2026-12-14T18:19:22.51983+00:00'),
  ('310d5930-b0ad-5e48-94e1-234a79bc8389', 'BH-058', 'GRAPE BLACK AUTUM SEEDLES', 'Buah', 'Kg', 90000, 67500, 5, NULL, NULL, '2026-12-14T18:19:22.51983+00:00'),
  ('a10ea2a0-affb-5e60-a43c-fc890f9a60ae', 'BH-059', 'PISANG CAVANDISH', 'Buah', 'Kg', 30000, 22500, 5, NULL, NULL, '2026-12-14T18:19:22.51983+00:00'),
  ('ee492f90-ab39-5068-a4d1-49d809440dc2', 'SYR-001', 'AGAR-AGAR NUTRIJEL', 'Sayur', 'Pack', 6500, 4500, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('00666a35-10b2-588b-9f82-082f79358711', 'SYR-002', 'BABY KOL', 'Sayur', 'Kg', 26000, 18000, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('2fb9c163-acf5-5952-a57d-0c69ff2bce67', 'SYR-003', 'BAWANG BOMBAY', 'Sayur', 'Kg', 36000, 26000, 15, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('bf3a2687-910d-5e36-8cd9-5d591949e838', 'SYR-004', 'BAWANG BOMBAY MERAH', 'Sayur', 'Kg', 42000, 31000, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('42676895-c34d-5dc4-a361-93df07796c22', 'SYR-005', 'BAWANG BOMBAY PUTIH', 'Sayur', 'Kg', 38000, 28000, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('ec25f037-a6a5-5bdd-97a6-ecc41b732277', 'SYR-006', 'BAWANG GORENG', 'Sayur', 'Pack', 28000, 20000, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('9189516c-2655-5289-be73-24666e187395', 'SYR-007', 'BAWANG MERAH IRIS', 'Sayur', 'Kg', 52000, 39000, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('4ea94a46-deea-5659-9ef5-548598b457cc', 'SYR-008', 'BAWANG MERAH KUPAS', 'Sayur', 'Kg', 48000, 36000, 12, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('b3f2d717-5ee5-5144-9c04-7d9b209c9ca8', 'SYR-009', 'BAWANG PUTIH IRIS', 'Sayur', 'Kg', 54000, 41000, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('2e14fe82-e08a-5b79-9ed9-840019b551bb', 'SYR-010', 'BAWANG PUTIH KUPAS', 'Sayur', 'Kg', 50000, 38000, 12, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('bb37e02b-95f3-503d-a2f0-53012469ab70', 'SYR-011', 'BAYAM', 'Sayur', 'Ikat', 5500, 3500, 15, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('d843c5ea-b5bc-5a3c-83f1-639d1f57d4df', 'SYR-012', 'BELIMBING WULUH', 'Sayur', 'Kg', 24000, 16000, 5, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('a5e706f1-a5d4-58e4-8c94-acba2de6fda3', 'SYR-013', 'BIJI PALA', 'Sayur', 'Kg', 135000, 105000, 2, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('df34a1b4-35f2-5b9b-b1c9-42413eb7b450', 'SYR-014', 'BROKOLI', 'Sayur', 'Kg', 34000, 24000, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('8c583fc8-f39a-5cf6-8bda-bbcff2bf16fc', 'SYR-015', 'BROKOLI BATANG 2 JARI', 'Sayur', 'Kg', 38000, 27000, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('55411d41-3233-5ccc-b8c0-8fd5cf7f082a', 'SYR-016', 'BROKOLI BERSIH', 'Sayur', 'Kg', 42000, 31000, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('38550116-b887-53fc-bc26-2f15ca16b1e6', 'SYR-017', 'BUMBU KARE MALABAR', 'Sayur', 'Pack', 22000, 15000, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('da5c0cec-110b-5233-9e18-964589bce0b3', 'SYR-018', 'BUMBU RENDANG', 'Sayur', 'Pack', 20000, 14000, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('6183bed3-5a27-5551-9821-a39b28e725df', 'SYR-019', 'BUNCIS', 'Sayur', 'Kg', 20000, 14000, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('61b887c0-a8b7-57f7-9a9c-b90df0fe41c6', 'SYR-020', 'BUNCIS BABY', 'Sayur', 'Kg', 26000, 18000, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('179c64fa-46c7-5788-a2c0-31a0ee0140c8', 'SYR-021', 'BUNGA BAWANG', 'Sayur', 'Ikat', 9000, 6000, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('2bef4697-fe3b-5dea-847f-79015b97f489', 'SYR-022', 'BUNGA SEDAP MALAM', 'Sayur', 'Pack', 18000, 12000, 6, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('b60966e0-347c-5159-8b44-0e1a7c2ee16e', 'SYR-023', 'CELLERY STICK', 'Sayur', 'Kg', 45000, 33000, 6, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('c3ee91f1-22f7-56e4-a726-b306e60f2169', 'SYR-024', 'CABE HIJAU KERITING', 'Sayur', 'Kg', 38000, 27000, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('f5c871cb-11ec-59c7-bab6-4cb8865fa4fb', 'SYR-025', 'CABE HIJAU BESAR', 'Sayur', 'Kg', 36000, 26000, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('190d2d79-61c1-52a7-ba33-ee81f9cf4a63', 'SYR-026', 'CABE MERAH GILING', 'Sayur', 'Kg', 58000, 44000, 6, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('c34addc5-ee5f-5a74-8a04-34569fc4c7f9', 'SYR-027', 'CABE MERAH KERING', 'Sayur', 'Kg', 95000, 74000, 4, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('1915b922-16ae-5b3f-bea9-3e87966f9ca1', 'SYR-028', 'CABE MERAH KERITING', 'Sayur', 'Kg', 52000, 38000, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('c20db035-0bb8-5935-83d7-efdb9fd0236a', 'SYR-029', 'CABE MERAH BESAR', 'Sayur', 'Kg', 54000, 40000, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('5c93bad7-b568-513e-a8d5-e1404c455e59', 'SYR-030', 'CABE RAWIT HIJAU', 'Sayur', 'Kg', 46000, 34000, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('c4ae117d-ea1c-57b3-9f44-f76ea690b2a2', 'SYR-031', 'CABE RAWIT MERAH', 'Sayur', 'Kg', 64000, 48000, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('e9b8bf51-172a-5fce-83fd-0ea4cee5621c', 'SYR-032', 'CABE GENDOT MERAH', 'Sayur', 'Kg', 68000, 50000, 5, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('24d63658-cf93-51ef-bd50-2433a86786f0', 'SYR-033', 'CABE GENDOT HIJAU', 'Sayur', 'Kg', 62000, 46000, 5, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('60d3012e-e431-5db3-9a92-603d8aad2e1d', 'SYR-034', 'CAESIM / SAWI HIJAU', 'Sayur', 'Ikat', 6000, 4000, 15, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('b101ba4f-3873-5d89-b80c-352c9b427075', 'SYR-035', 'CECIWIS', 'Sayur', 'Kg', 24000, 16500, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('66579c63-25a7-5f2e-9cdf-2da83dd241ec', 'SYR-036', 'CENGKEH', 'Sayur', 'Kg', 165000, 130000, 2, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('d1449649-b8a5-5147-b15f-e2d1f60d4151', 'SYR-037', 'CIRENG', 'Sayur', 'Pack', 18000, 12500, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('5dabb74e-607b-5544-89c8-6d272204f1f8', 'SYR-038', 'CIRENG BUMBU RUJAK', 'Sayur', 'Pack', 22000, 15500, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('b7ae7b75-41b3-508e-b55e-740acec064d6', 'SYR-039', 'CINGCAU', 'Sayur', 'Pack', 12000, 8000, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('21bd985f-7697-565b-a7a4-056a30db362f', 'SYR-040', 'DAUN BASIL FRESH', 'Sayur', 'Pack', 16000, 10500, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('97c3088d-c222-5a55-9f34-819231e98254', 'SYR-041', 'DAUN BAWANG', 'Sayur', 'Kg', 26000, 18000, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('d01987ae-8b4c-55df-97b9-ddfae93cd6db', 'SYR-042', 'DAUN BAWANG KECIL', 'Sayur', 'Ikat', 7000, 4500, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('705a9d25-ce50-5894-bf04-ddb2ff997453', 'SYR-043', 'DAUN JERUK', 'Sayur', 'Kg', 48000, 34000, 3, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('8a9c12b4-3685-5364-b495-b14550dd75e1', 'SYR-044', 'DAUN JERUK PURUT', 'Sayur', 'Kg', 52000, 38000, 3, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('303fd14b-62df-50d2-a374-1f9200f62fbc', 'SYR-045', 'DAUN KEMANGI', 'Sayur', 'Kg', 34000, 24000, 5, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('e0a2cef8-449e-5104-a300-d9b0813d40eb', 'SYR-046', 'DAUN KEMANGI IKAT', 'Sayur', 'Ikat', 4500, 2500, 15, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('b2c78984-5878-57e3-9615-46f62647c2b4', 'SYR-047', 'DAUN KETUMBAR', 'Sayur', 'Ikat', 8500, 5500, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('69571bab-de20-580e-8f2d-932dc6c1b355', 'SYR-048', 'DAUN KUCAI', 'Sayur', 'Ikat', 7500, 5000, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('ef92d318-b7eb-5e72-8d97-03b0440f1c7c', 'SYR-049', 'DAUN MINT', 'Sayur', 'Pack', 14000, 9000, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('ae7c11c5-2f52-530b-abb0-0c185dcdc366', 'SYR-050', 'DAUN PANDAN', 'Sayur', 'Ikat', 5000, 3000, 12, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('a094e7b3-beac-5592-a765-87cc6744e2bc', 'SYR-051', 'DAUN PARSLEY', 'Sayur', 'Ikat', 12000, 8000, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('c94a784b-d28b-5dce-ada6-a5e870421277', 'SYR-052', 'DAUN PERILA', 'Sayur', 'Pack', 18000, 12000, 6, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('6e3fc77e-3f92-5dcd-be7a-06e5c448154f', 'SYR-053', 'DAUN PISANG', 'Sayur', 'Ikat', 9000, 5500, 12, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('3816c3aa-bed4-5830-a49e-faaae68d410b', 'SYR-054', 'DAUN SINGKONG', 'Sayur', 'Kg', 14000, 9000, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('d3c5475f-12fe-5b63-a55a-239fab2aa89f', 'SYR-055', 'DAUN SINGKONG IKAT', 'Sayur', 'Ikat', 5000, 3000, 12, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('a0ce3527-3a83-575f-84d1-e021c24aa567', 'SYR-056', 'DAUN SALAM', 'Sayur', 'Ikat', 4000, 2000, 15, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('f9216aee-bac8-5d32-9fc0-6b556fc7a2d7', 'SYR-057', 'DAUN SELEDRI', 'Sayur', 'Kg', 32000, 22000, 6, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('66d2e3cf-af91-52e1-be36-18c79beeb73b', 'SYR-058', 'DAUN SELEDRI BERSIH', 'Sayur', 'Kg', 38000, 27000, 6, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('8b8b6c08-85bd-53b5-a2c7-e0fd53c3182a', 'SYR-059', 'DAUN MELINJO', 'Sayur', 'Kg', 22000, 15000, 6, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('be40bc2e-4752-5e5d-8478-35ddaf3104a8', 'SYR-060', 'DAUN TANGKIL', 'Sayur', 'Ikat', 6000, 3500, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('bb8712e9-8ccb-5fa1-9d17-c8e5b2e7e90d', 'SYR-061', 'EDAMAME FROZEN', 'Sayur', 'Pack', 28000, 20000, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('dfc064c4-511d-54ab-97b8-f679d41c4796', 'SYR-062', 'HORENSO', 'Sayur', 'Ikat', 12000, 8000, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('d9e529db-ed5f-5650-acde-12be52cf74cb', 'SYR-063', 'IKAN ASIN BULU AYAM', 'Sayur', 'Kg', 85000, 65000, 4, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('a0b04d27-d2d2-5537-8bbd-ca29f464f5f6', 'SYR-064', 'IKAN ASIN JAMBAL', 'Sayur', 'Kg', 135000, 105000, 4, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('fdc4e5c6-8c93-577d-aa06-46225155a493', 'SYR-065', 'IKAN TERI MEDAN', 'Sayur', 'Kg', 145000, 115000, 4, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('2655200e-a0bd-5211-878c-4197a2436dc2', 'SYR-066', 'IKAN KAPASAN', 'Sayur', 'Kg', 90000, 68000, 4, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('d3fc6048-b850-53e1-bbdb-7d11806989db', 'SYR-067', 'JAGUNG ACAR', 'Sayur', 'Kg', 26000, 18000, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('90c5fccd-60c2-5b43-8ba5-fd050bc37d3e', 'SYR-068', 'JAGUNG MANIS KULIT', 'Sayur', 'Kg', 13000, 8500, 15, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('7492618f-2892-58cf-ae61-b1fcaa402907', 'SYR-069', 'JAGUNG MANIS KUPAS', 'Sayur', 'Kg', 18000, 12500, 12, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('8d209b20-9765-5b6a-85b2-b1dc898bbba1', 'SYR-070', 'JAGUNG SEMI KUPAS', 'Sayur', 'Kg', 28000, 20000, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('45f65acd-99c6-5b23-b04a-ae8a104ced75', 'SYR-071', 'JAHE', 'Sayur', 'Kg', 34000, 24000, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('44979312-c102-5930-a707-0bfa2b74fe63', 'SYR-072', 'JAHE KUPAS', 'Sayur', 'Kg', 42000, 31000, 6, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('dbd5939e-3f70-5a8d-a767-fcc78e510f66', 'SYR-073', 'JAHE GILING', 'Sayur', 'Kg', 45000, 33000, 5, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('81628ab9-4394-519a-9168-441941efaf6c', 'SYR-074', 'JAHE MERAH', 'Sayur', 'Kg', 48000, 36000, 5, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('a682f064-f100-5a06-aadf-9c6dad0938a4', 'SYR-075', 'JAMUR CHAMPIGNON', 'Sayur', 'Kg', 52000, 38000, 6, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('d8eee426-3519-5ba7-afb2-609e5152a035', 'SYR-076', 'JAMUR ENOKI 100GR', 'Sayur', 'Pack', 9500, 6500, 15, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('201abba5-eec6-533d-97ae-ceceb01726f0', 'SYR-077', 'JAMUR KUPING', 'Sayur', 'Kg', 32000, 22000, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('b6f40eb4-eed4-5b72-a6b8-eedee16c5ad0', 'SYR-078', 'JAMUR KUPING KERING', 'Sayur', 'Kg', 140000, 110000, 3, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('1b7c2a0c-0f57-5761-bec4-2b7c679b04d8', 'SYR-079', 'JAMUR MERANG', 'Sayur', 'Kg', 46000, 34000, 6, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('346dcd92-d81c-5277-89ac-f605dc72e1ec', 'SYR-080', 'JAMUR SHIMEJI', 'Sayur', 'Pack', 14000, 9500, 12, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('dcd76286-5d9f-5516-86dd-9f66ecfee1fe', 'SYR-081', 'JAMUR SHITAKE', 'Sayur', 'Kg', 92000, 72000, 5, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('849acb63-0c2c-52e5-a967-c7d1ac173f99', 'SYR-082', 'JAMUR TIRAM', 'Sayur', 'Kg', 24000, 16500, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('3eefe6c9-dfe6-5268-9bf3-79062eff6dab', 'SYR-083', 'JERUK LIMO', 'Sayur', 'Kg', 36000, 26000, 6, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('1c186c13-cdb2-5f6d-8d3a-1ea30b91e27d', 'SYR-084', 'JERUK NIPIS', 'Sayur', 'Kg', 26000, 18000, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('2993c321-f5ec-5ccd-bddc-5a2f468b9967', 'SYR-085', 'JINTEN BUBUK', 'Sayur', 'Kg', 120000, 92000, 2, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('a1f94445-7478-5207-8dd0-901a82846e1f', 'SYR-086', 'JINTEN UTUH', 'Sayur', 'Kg', 110000, 85000, 2, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('36e5db09-753a-5b78-8ade-10b0394708ad', 'SYR-087', 'KACANG BANDUNG', 'Sayur', 'Kg', 36000, 26000, 6, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('13a722f4-a46d-54a4-8be3-eb77bb3d65a1', 'SYR-088', 'KACANG BOGOR', 'Sayur', 'Kg', 32000, 22000, 6, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('7443c518-17b7-523c-980d-bc29f84615a2', 'SYR-089', 'KACANG EDAMAME', 'Sayur', 'Kg', 34000, 24000, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('24d2d2c1-4117-55bb-a4e3-2357887ce5ca', 'SYR-090', 'KACANG HIJAU', 'Sayur', 'Kg', 28000, 21000, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('1156807f-b540-5593-9639-c444b9f5dfca', 'SYR-091', 'KACANG KEDELAI 500G FROZEN', 'Sayur', 'Pack', 19000, 13500, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('2c37b301-f193-5c19-9616-8f5ea023a028', 'SYR-092', 'KACANG KEDELAI KG', 'Sayur', 'Kg', 22000, 16000, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('9da3d6c1-0975-559a-a4b8-695c2fcab250', 'SYR-093', 'KACANG MERAH', 'Sayur', 'Kg', 34000, 25000, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('8786ded7-966f-592e-8e2b-af04b4a2020e', 'SYR-094', 'KACANG MERAH KALENG', 'Sayur', 'Kaleng', 24000, 17500, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('3da4a972-d5c8-5933-8996-b47a3c17e486', 'SYR-095', 'KACANG PANJANG', 'Sayur', 'Ikat', 8500, 5500, 12, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('0799b4a4-dd79-5eec-9407-68d378dd0c21', 'SYR-096', 'KACANG POLONG', 'Sayur', 'Kg', 38000, 28000, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('960ae9f5-b5ed-5925-a8f7-cb983c75176e', 'SYR-097', 'KACANG TANAH', 'Sayur', 'Kg', 34000, 25000, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('2ad9c487-6aa2-58f4-aa0b-3514c97718c0', 'SYR-098', 'KACANG TANAH REBUS KULIT', 'Sayur', 'Kg', 26000, 18000, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('49784505-bb4f-548f-9d83-d253acc63596', 'SYR-099', 'KACANG TELUR', 'Sayur', 'Pack', 22000, 15500, 10, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('fbf78acb-4dd4-57e3-93f4-57c85989be0c', 'SYR-100', 'KAILAN', 'Sayur', 'Kg', 28000, 19500, 8, NULL, NULL, '2026-12-13T21:45:45.101107+00:00'),
  ('80d9cda6-e1ba-5bc8-a492-7d0eab63c381', 'SYR-101', 'KAILAN BABY', 'Sayur', 'Kg', 34000, 24000, 8, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('a49c83ba-61dc-5a58-a216-5666da06fe6b', 'SYR-102', 'KANGKUNG', 'Sayur', 'Ikat', 5000, 3000, 15, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('82207ba5-23b3-5e6e-852a-b12b3dfcc473', 'SYR-103', 'KAPULAGA', 'Sayur', 'Kg', 180000, 145000, 2, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('2bc107ae-ed20-5ff0-b179-81029462e222', 'SYR-104', 'KAYU MANIS', 'Sayur', 'Kg', 95000, 72000, 2, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('d6007219-aed6-5dfe-a2c4-defa9523087e', 'SYR-105', 'KEDONDONG', 'Sayur', 'Kg', 20000, 13500, 8, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('19c8b8c7-2021-5460-9ed6-09883740e239', 'SYR-106', 'KELAPA PARUT', 'Sayur', 'Pack', 12000, 8000, 12, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('cfc95a4b-530f-52ee-9e9b-946f747e811f', 'SYR-107', 'KEMBANG KOL', 'Sayur', 'Kg', 28000, 19500, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('2ddd3bf3-c31b-5ecd-af43-44a99e42f218', 'SYR-108', 'KEMIRI BULAT', 'Sayur', 'Kg', 64000, 48000, 5, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('810c96b3-cc4e-54e1-aa02-750ab47f2014', 'SYR-109', 'KENCUR', 'Sayur', 'Kg', 38000, 27000, 5, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('bfc52f50-7b63-5d39-af1a-9322656cf073', 'SYR-110', 'KENTANG BESAR', 'Sayur', 'Kg', 21000, 15000, 20, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('9f0812f8-8ea8-5bc0-9af2-e5d65ad7c61f', 'SYR-111', 'KENTANG DIENG', 'Sayur', 'Kg', 23000, 16500, 20, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('f88014a9-c915-5a0e-a1a9-4aab9e96e4c1', 'SYR-112', 'KERUPUK KULIT', 'Sayur', 'Pack', 24000, 17000, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('db129cc2-d9cd-505a-9cf6-78f5de2439fc', 'SYR-113', 'KERUPUK TEMPE', 'Sayur', 'Pack', 18000, 12500, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('14680669-67be-58a0-9ffd-86f937073408', 'SYR-114', 'KETUMBAR BIJI', 'Sayur', 'Kg', 42000, 31000, 4, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('594a4b47-9cbc-530c-a0cf-babdbf251595', 'SYR-115', 'KETUMBAR BUBUK', 'Sayur', 'Kg', 48000, 36000, 4, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('3ebd6657-5e27-5dd4-8681-28e22fb0b0bf', 'SYR-116', 'KISMIS SUN MAID', 'Sayur', 'Pack', 32000, 24000, 8, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('f6b9fd39-3bb2-59bc-8ed4-adee7cf1a0f7', 'SYR-117', 'KLUWEK', 'Sayur', 'Kg', 45000, 33000, 4, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('13d48662-88a6-58a9-bd7f-e09368ee6a35', 'SYR-118', 'KOL PUTIH', 'Sayur', 'Kg', 13000, 8500, 15, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('7ff6fef8-e005-546f-8aa2-d2a514a03350', 'SYR-119', 'KOL MERAH', 'Sayur', 'Kg', 28000, 19500, 8, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('3043e41e-9f78-5d7a-9aa0-0b2657df6504', 'SYR-120', 'KULIT LUMPIA', 'Sayur', 'Pack', 14000, 9500, 12, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('0be81378-bc57-5427-b941-8949667fce76', 'SYR-121', 'KULIT PANGSIT KOTAK', 'Sayur', 'Pack', 15000, 10000, 12, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('e7098827-cd10-548a-add4-47ea583ed730', 'SYR-122', 'KULIT SPRING ROLL FINNA', 'Sayur', 'Pack', 26000, 19000, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('545f6874-77b0-5279-b6cd-e1213c02dd9f', 'SYR-123', 'KYURI', 'Sayur', 'Kg', 26000, 18000, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('60fd9b8f-c057-5f63-950c-4940f6c68273', 'SYR-124', 'KUNYIT', 'Sayur', 'Kg', 22000, 15000, 8, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('2baf691f-3c2e-5bef-8426-9919d60706b6', 'SYR-125', 'KUNYIT BUBUK', 'Sayur', 'Kg', 52000, 38000, 3, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('8aacbc0a-c571-597a-80f6-24dae09125b5', 'SYR-126', 'KUNYIT GILING', 'Sayur', 'Kg', 30000, 21000, 5, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('c2b62e97-01d9-5a52-916f-c68d8bff25f8', 'SYR-127', 'KWETIAW 250GR', 'Sayur', 'Pack', 8500, 5500, 15, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('da09a8f4-e533-58f9-99d7-39a1feb6f077', 'SYR-128', 'KWETIAW BUNGKUS', 'Sayur', 'Bungkus', 12000, 8000, 15, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('8f9000ec-616b-59b4-a70a-dcc030321219', 'SYR-129', 'LABU SIAM', 'Sayur', 'Kg', 12000, 8000, 12, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('1b180f6b-f533-5a60-92a0-b02b6590887f', 'SYR-130', 'LADA BIJI HITAM', 'Sayur', 'Kg', 145000, 115000, 2, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('f96b8196-4b30-5c6d-81e8-72577041b337', 'SYR-131', 'LENGKUAS', 'Sayur', 'Kg', 20000, 13500, 8, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('b3fdc8b2-f760-5eca-834c-02ba040b5b9c', 'SYR-132', 'LETTUCE CURLY', 'Sayur', 'Kg', 34000, 24000, 8, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('2d32f585-183f-51a6-b7ea-5b4a191785e3', 'SYR-133', 'LETTUCE ICEBERG', 'Sayur', 'Kg', 32000, 22500, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('0fa9ad15-d008-5025-8e26-16a5d1c9e0cc', 'SYR-134', 'LETTUCE LOLOROSA', 'Sayur', 'Kg', 42000, 30000, 6, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('eeb0a2ef-d717-57c9-8c1d-df72ad0f75d0', 'SYR-135', 'LETTUCE ROMAINE', 'Sayur', 'Kg', 36000, 26000, 8, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('c82042e5-1f7d-5d1d-9aa7-dfc961776266', 'SYR-136', 'LOBAK PUTIH', 'Sayur', 'Kg', 16000, 10500, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('12a3bdcc-1dee-5fd0-8911-3ef264d7e62d', 'SYR-137', 'LOBAK MERAH', 'Sayur', 'Kg', 24000, 16500, 6, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('43afd93e-d316-52c6-bb42-063e2d1cb080', 'SYR-138', 'LONTONG MATANG', 'Sayur', 'Pcs', 4000, 2500, 20, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('37a3efcb-6699-5aae-88e8-6a933a1ef49b', 'SYR-139', 'MELINJO', 'Sayur', 'Kg', 28000, 19500, 6, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('60e5e62e-04ba-5487-8f08-4f6b2f9a8758', 'SYR-140', 'MIE KUNING BASAH', 'Sayur', 'Pack', 14000, 9500, 12, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('b50feaac-2a5c-5406-8482-262da80a38ee', 'SYR-141', 'NANGKA MUDA', 'Sayur', 'Kg', 18000, 12000, 8, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('d9834699-117d-53b8-8586-c10f4d62aa35', 'SYR-142', 'ONCOM MERAH', 'Sayur', 'Papan', 5000, 3000, 15, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('11177dd4-78a2-565e-828d-3c639a3c1574', 'SYR-143', 'OYONG', 'Sayur', 'Kg', 16000, 10500, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('e57644ec-591e-5abe-9d7f-a5f4e68b44d4', 'SYR-144', 'PAKCOY', 'Sayur', 'Kg', 18000, 12000, 12, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('eaae0ae1-b3ed-5d79-aa98-d0266fd6bb14', 'SYR-145', 'PAKCOY BABY', 'Sayur', 'Kg', 24000, 16500, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('ef48c5ee-73c8-5e83-a0ce-5988e91e8862', 'SYR-146', 'PANGSIT GORENG', 'Sayur', 'Pack', 16000, 11000, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('b967f301-b918-59a4-933d-4c0825a4a231', 'SYR-147', 'PAPRIKA HIJAU', 'Sayur', 'Kg', 52000, 38000, 6, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('0cea1777-9bd3-5de8-a1c2-e3c41cfe9005', 'SYR-148', 'PAPRIKA MERAH', 'Sayur', 'Kg', 64000, 48000, 6, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('796d4288-21b1-548b-a718-a7b639a19ad0', 'SYR-149', 'PARE', 'Sayur', 'Kg', 16000, 10500, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('5a6350ac-33c3-57ee-b3a1-aa4f1c2aa3c0', 'SYR-150', 'PUMAK', 'Sayur', 'Kg', 22000, 15000, 6, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('5dba126a-f8ce-5283-97dd-ccb80f7088fe', 'SYR-151', 'ROSEMARRY FRESH', 'Sayur', 'Pack', 18000, 12000, 6, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('0090180f-7c8d-5226-9f9f-5984b5d40043', 'SYR-152', 'ROSEMARRY 50 GR', 'Sayur', 'Pack', 15000, 10000, 8, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('dfaa85bf-da87-5ef2-80ef-4f1e424e0ab9', 'SYR-153', 'SAMBAL TERASI', 'Sayur', 'Pack', 18000, 12500, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('0547aeb0-865c-5d7a-a072-8d64f53741ae', 'SYR-154', 'SAWI PUTIH', 'Sayur', 'Kg', 15000, 10000, 12, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('43317722-adda-53b9-8070-f0a2e6408283', 'SYR-155', 'SEREH', 'Sayur', 'Kg', 18000, 12000, 8, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('063c9355-495c-598c-ad27-c2364643564b', 'SYR-156', 'SELADA AIR', 'Sayur', 'Ikat', 7000, 4500, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('b8d0163d-c436-5a9b-b9ac-c754a481ba06', 'SYR-157', 'SELADA KERITING', 'Sayur', 'Kg', 32000, 22000, 8, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('b9f96a66-d198-5193-b35d-b4ac72afaa3c', 'SYR-158', 'SELEDRI LOKAL', 'Sayur', 'Ikat', 6500, 4000, 12, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('f9c18d4c-33b2-53d8-bb2a-46803f17978a', 'SYR-159', 'SMOKED BEEF YONA', 'Sayur', 'Pack', 42000, 32000, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('750eac81-9752-5e10-b00a-a4a50c69d926', 'SYR-160', 'SINGKONG', 'Sayur', 'Kg', 10000, 6500, 15, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('8d6305f3-34a5-5ad7-9cba-e589bc65f6ee', 'SYR-161', 'SINGKONG PARUT', 'Sayur', 'Kg', 14000, 9500, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('1c4196a1-c6a2-52ec-b660-bd5756153df1', 'SYR-162', 'SUN KARA', 'Sayur', 'Pcs', 5500, 3800, 24, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('511d3a68-9075-5c26-9fec-abcb67baa72d', 'SYR-163', 'TAHU JEPANG TOFU', 'Sayur', 'Pcs', 7500, 5000, 20, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('d7eb369c-e794-57db-8a15-27ba7c6a92e2', 'SYR-164', 'TAHU CINA', 'Sayur', 'Pcs', 6000, 4000, 20, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('b31cf6e6-9324-56a8-8f07-2868bcf05d0c', 'SYR-165', 'TAHU CINA JUMBO', 'Sayur', 'Pcs', 11000, 7500, 15, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('3816da76-7401-5951-be31-ccd399cfc912', 'SYR-166', 'TAHU PONG / GORENG', 'Sayur', 'Pack', 12000, 8000, 15, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('722620a8-1ebb-572e-90d5-0e7bb52753ad', 'SYR-167', 'TAHU KIMS', 'Sayur', 'Pack', 14000, 9500, 12, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('fd3e951b-b433-517a-8d19-f38f93270b1f', 'SYR-168', 'TAHU KUNING', 'Sayur', 'Pack', 12000, 8000, 15, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('ea08f018-561f-5a77-b1ad-60474f1525aa', 'SYR-169', 'TALAS', 'Sayur', 'Kg', 18000, 12000, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('cf8fdb3c-fee2-543a-bfa5-153d1cc3b754', 'SYR-170', 'TAPE BANDUNG', 'Sayur', 'Pack', 16000, 11000, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('c757f6b5-75e4-54e3-a538-9d2c5af566ec', 'SYR-171', 'TAPE SINGKONG', 'Sayur', 'Kg', 18000, 12000, 8, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('07315c3b-0394-5064-b86c-9d657cde48d5', 'SYR-172', 'TELUR ASIN', 'Sayur', 'Butir', 5500, 3800, 20, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('84985b04-7f89-5f54-988e-1736e0746a67', 'SYR-173', 'TELUR AYAM', 'Sayur', 'Kg', 31000, 25500, 20, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('dcfbaf89-1120-572c-91c5-6a7046785784', 'SYR-174', 'TELUR PUYUH', 'Sayur', 'Kg', 42000, 33000, 8, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('96368cfd-b124-5b82-ad22-3d51f826676b', 'SYR-175', 'TEMPE', 'Sayur', 'Papan', 8000, 5500, 20, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('d99b0610-5787-50a4-9ace-fe588ffcbdcc', 'SYR-176', 'TEMPE SUPER', 'Sayur', 'Papan', 12000, 8500, 15, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('f22b888e-c858-5a1d-a6b9-4d19ec2a1d69', 'SYR-177', 'TEMPE KIMS', 'Sayur', 'Papan', 14000, 9500, 12, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('2ac0716f-e6d6-59cf-a1dc-0d984045da78', 'SYR-178', 'TEMPE DAUN', 'Sayur', 'Pcs', 4000, 2500, 20, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('72da3014-a72c-5523-aea2-ffd27b1f8a8a', 'SYR-179', 'TEMPE BESAR', 'Sayur', 'Papan', 15000, 10500, 15, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('5efbf580-beeb-5123-aca9-8edb8fac8b65', 'SYR-180', 'TEPUNG MASH POTATO', 'Sayur', 'Pack', 36000, 27000, 8, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('8a3728a4-28c8-561a-9900-75b03ebe42c1', 'SYR-181', 'TERASI', 'Sayur', 'Pack', 14000, 9500, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('73031e84-7aba-5c5f-b919-e88efa6687e0', 'SYR-182', 'TERASI UDANG', 'Sayur', 'Pack', 18000, 12500, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('d3665b6c-86ff-5c18-8c66-9eb4d7e829d6', 'SYR-183', 'TERONG HIJAU', 'Sayur', 'Kg', 16000, 10500, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('61c0c419-6164-59a0-99a0-1b700c073cd0', 'SYR-184', 'TERONG LALAP', 'Sayur', 'Kg', 18000, 12000, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('0f533e29-6219-5ed9-bd86-c1981edee111', 'SYR-185', 'TERONG UNGU', 'Sayur', 'Kg', 16000, 10500, 12, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('d5315c61-5f17-54ed-961c-481ce0063065', 'SYR-186', 'TIMUN', 'Sayur', 'Kg', 12000, 7500, 15, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('ab5e37f4-9bf8-51bc-9690-a9757917222b', 'SYR-187', 'TIMUN ZUKINI (ZUCCHINI)', 'Sayur', 'Kg', 28000, 19500, 8, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('6e4ab438-939f-579c-8cac-4e018e178727', 'SYR-188', 'TIMUN JEPANG', 'Sayur', 'Kg', 26000, 18000, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('7aa208d7-4004-5642-acbb-0d28540bb20e', 'SYR-189', 'TOGE', 'Sayur', 'Kg', 14000, 9000, 12, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('430c8a6b-3505-5c0a-a967-e533f6d07e51', 'SYR-190', 'TOGE BANGKOK', 'Sayur', 'Kg', 18000, 12000, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('27c6adfc-26a1-5132-a565-71f0046244a4', 'SYR-191', 'TOGE KECAMBAH', 'Sayur', 'Kg', 16000, 10500, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('99150bc4-f3de-5db3-8a0c-737a5772d88c', 'SYR-192', 'TOMAT MERAH', 'Sayur', 'Kg', 17000, 11500, 15, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('1cfcca42-8e2d-5768-b490-cc900c37befa', 'SYR-193', 'TOMAT CHERRY', 'Sayur', 'Kg', 36000, 26000, 8, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('3dd2328e-c391-5fc7-a822-8affd1ea9dca', 'SYR-194', 'TOMAT HIJAU', 'Sayur', 'Kg', 16000, 10500, 10, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('e9fa9993-cb00-5116-9f29-cca4cf4874bd', 'SYR-195', 'TOMAT SAYUR', 'Sayur', 'Kg', 15000, 10000, 12, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('fdd37bce-17ba-5c6c-9562-0b6d1a2cc164', 'SYR-196', 'TONGCAI', 'Sayur', 'Pack', 16000, 11000, 8, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('80616b7c-7cfd-51ce-869e-d8e3af48eeab', 'SYR-197', 'TURNIP', 'Sayur', 'Kg', 24000, 16500, 6, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('52f898ad-d0df-5b30-92fe-c778873afab1', 'SYR-198', 'UBI CILEMBU', 'Sayur', 'Kg', 18000, 12500, 12, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('2d43f063-1581-5cfa-8329-9f2a663cdd03', 'SYR-199', 'UBI MERAH', 'Sayur', 'Kg', 14000, 9500, 12, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('acd39a69-e3e1-59ba-a753-279392698b2c', 'SYR-200', 'UBI UNGU', 'Sayur', 'Kg', 16000, 11000, 12, NULL, NULL, '2026-12-13T21:45:45.299926+00:00'),
  ('d46fbbfe-364c-5ba8-ab50-c6c62b0a9700', 'SYR-201', 'UDANG KERING / EBI', 'Sayur', 'Kg', 135000, 105000, 3, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('ed2326ad-37ba-571e-909a-d8a692143b76', 'SYR-202', 'WORTEL', 'Sayur', 'Kg', 15000, 10000, 15, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('87e8029b-2276-5c75-8f84-53935d26aa81', 'SYR-203', 'WORTEL BABY', 'Sayur', 'Kg', 26000, 18000, 8, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('34262bed-dd82-5ad9-9c5f-d47030c5269a', 'SYR-204', 'WORTEL LOKAL', 'Sayur', 'Kg', 14000, 9500, 15, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('951abd1d-4618-5e09-94f1-e80b7912a272', 'SYR-205', 'WORTEL BRASTAGI', 'Sayur', 'Kg', 18000, 12500, 15, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('22dbb16a-12de-58f5-9ad7-2833b7b66694', 'SYR-206', 'WORTEL IMPORT', 'Sayur', 'Kg', 24000, 17000, 12, NULL, NULL, '2026-12-13T21:45:45.460789+00:00'),
  ('79a799b1-c674-5430-a611-02ddceead6b0', 'SYR-207', 'CABE HIJAU PETIK', 'Sayur', 'Kg', 30000, 22500, 5, NULL, NULL, '2026-12-14T18:19:22.51983+00:00'),
  ('c7c8047e-3c32-51bc-8f08-d33d95b4c765', 'SYR-208', 'CABE MERAH BERSIH', 'Sayur', 'Kg', 57000, 42750, 5, NULL, NULL, '2026-12-14T18:19:22.51983+00:00'),
  ('ba4a704e-d3fa-595e-9ecc-fc02d53b72be', 'SYR-209', 'CABE RAWIT HIJAU PETIK', 'Sayur', 'Kg', 50000, 37500, 5, NULL, NULL, '2026-12-14T18:19:22.51983+00:00'),
  ('ef82fe58-1807-53f6-929d-9a207fa46aac', 'SYR-210', 'CABE RAWIT MERAH PETIK', 'Sayur', 'Kg', 57000, 42750, 5, NULL, NULL, '2026-12-14T18:19:22.51983+00:00'),
  ('f4f8d14a-0bfe-5493-a15c-e06fc7114179', 'SYR-211', 'JAMUR ENOKI', 'Sayur', 'Pack', 5500, 4125, 5, NULL, NULL, '2026-12-14T18:19:22.51983+00:00'),
  ('007e64ef-d56a-53d5-ab09-d4c1c4dca28d', 'SYR-212', 'KACANG KEDELAI', 'Sayur', 'Kg', 24000, 18000, 5, NULL, NULL, '2026-12-14T18:19:22.51983+00:00'),
  ('9fc7e63b-4646-53ab-82bc-9f7297d0dbac', 'SYR-213', 'LETUS ICEBERG', 'Sayur', 'Kg', 45000, 33750, 5, NULL, NULL, '2026-12-14T18:19:22.51983+00:00'),
  ('a12e8807-6817-553b-b1db-dcf28d678ab4', 'SYR-214', 'LETUS LOLOROSA', 'Sayur', 'Kg', 75000, 56250, 5, NULL, NULL, '2026-12-14T18:19:22.51983+00:00'),
  ('c82fc519-4d1d-50c3-ba67-a4b8b16ec82f', 'SYR-215', 'LETUS ROMANCE', 'Sayur', 'Kg', 45000, 33750, 5, NULL, NULL, '2026-12-14T18:19:22.51983+00:00'),
  ('ef095720-7178-59ac-b257-a2f44c94c9af', 'SYR-216', 'PARSELEY', 'Sayur', 'Kg', 95000, 71250, 5, NULL, NULL, '2026-12-14T18:19:22.51983+00:00'),
  ('e833ec56-9ff6-50e6-a9ec-d25e69feb6da', 'SYR-217', 'TAHU PONG/GORENG', 'Sayur', 'Pcs', 550, 413, 5, NULL, NULL, '2026-12-14T18:19:22.51983+00:00'),
  ('903512bf-d9c7-58bc-b9e4-af246567fa8b', 'SYR-218', 'TIMUN ZUKINI', 'Sayur', 'Kg', 20000, 15000, 5, NULL, NULL, '2026-12-14T18:19:22.51983+00:00'),
  ('a758b1e2-3697-586a-91fe-e0b5421cb1e0', 'SYR-219', 'UDANG KERING/EBI', 'Sayur', 'Kg', 180000, 135000, 5, NULL, NULL, '2026-12-14T18:19:22.51983+00:00'),
  ('29f8ed93-5f60-59e1-abc1-c72a1a755631', 'SYR-220', 'TAHU PONG', 'Sayur', 'Pcs', 550, 413, 5, NULL, NULL, '2026-12-14T18:19:22.51983+00:00'),
  ('e484d515-3da8-541d-8691-80c9e93d47fb', 'SYR-221', 'ZUCCHINI', 'Sayur', 'Kg', 20000, 15000, 5, NULL, NULL, '2026-12-14T18:19:22.51983+00:00')
ON CONFLICT (id) DO UPDATE SET code = EXCLUDED.code, name = EXCLUDED.name, category = EXCLUDED.category, unit = EXCLUDED.unit, catalog_price = EXCLUDED.catalog_price, reference_buy_price = EXCLUDED.reference_buy_price, min_stock = EXCLUDED.min_stock, image_url = EXCLUDED.image_url, notes = EXCLUDED.notes;

INSERT INTO public.customer_product_prices (id, customer_id, customer_name, product_id, product_name, category, unit, sell_price, notes, created_at) VALUES
  ('bf347ab0-ae6e-5c02-a339-599dee839603', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'ee492f90-ab39-5068-a4d1-49d809440dc2', 'AGAR-AGAR NUTRIJEL', 'Sayur', 'Pcs', 4500, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('6fad456a-5afa-5201-abbe-aca61348d6cb', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '2fb9c163-acf5-5952-a57d-0c69ff2bce67', 'BAWANG BOMBAY', 'Sayur', 'Kg', 43000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('86784502-685d-5a60-a09e-0c8e0ca37af3', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'bf3a2687-910d-5e36-8cd9-5d591949e838', 'BAWANG BOMBAY MERAH', 'Sayur', 'Kg', 90000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('d535dece-cbc3-50d2-b5d4-49700e93cfcb', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'ec25f037-a6a5-5bdd-97a6-ecc41b732277', 'BAWANG GORENG', 'Sayur', 'Kg', 104000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('8367c076-772f-51a6-8e87-90fbbdc7dd4c', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '4ea94a46-deea-5659-9ef5-548598b457cc', 'BAWANG MERAH KUPAS', 'Sayur', 'Kg', 62000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('786f4ac2-63b6-5e9d-a9fe-ee6b9104844d', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '2e14fe82-e08a-5b79-9ed9-840019b551bb', 'BAWANG PUTIH KUPAS', 'Sayur', 'Kg', 44000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('adb18ee4-8901-5045-80eb-4145f4424853', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'bb37e02b-95f3-503d-a2f0-53012469ab70', 'BAYAM', 'Sayur', 'Kg', 14000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('c3a24bf1-b233-5f54-83c6-5cd8cbef7e22', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'a5e706f1-a5d4-58e4-8c94-acba2de6fda3', 'BIJI PALA', 'Sayur', 'Kg', 180000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('3aeed261-c621-5c10-81ff-a05b8bcb8757', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '55411d41-3233-5ccc-b8c0-8fd5cf7f082a', 'BROKOLI BERSIH', 'Sayur', 'Kg', 35000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('ea47a11b-150b-5cd9-9538-dcfb0b946de8', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '6183bed3-5a27-5551-9821-a39b28e725df', 'BUNCIS', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('ef4060ba-6b40-5e9f-80a1-73da35ad8ac2', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '61b887c0-a8b7-57f7-9a9c-b90df0fe41c6', 'BUNCIS BABY', 'Sayur', 'Kg', 18000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('bf7873ec-5aaf-551a-947e-3840b07b9bae', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '179c64fa-46c7-5788-a2c0-31a0ee0140c8', 'BUNGA BAWANG', 'Sayur', 'Kg', 0, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('72ef0471-0865-56c5-aed5-07c937e5540e', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '2bef4697-fe3b-5dea-847f-79015b97f489', 'BUNGA SEDAP MALAM', 'Sayur', 'Kg', 180000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('20c43b05-2708-51fa-a066-dd09424da288', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'b60966e0-347c-5159-8b44-0e1a7c2ee16e', 'CELLERY STICK', 'Sayur', 'Kg', 58000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('fcb3fb11-5832-5571-9609-48434d7137e2', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '79a799b1-c674-5430-a611-02ddceead6b0', 'CABE HIJAU PETIK', 'Sayur', 'Kg', 30000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('3df732e0-b130-5184-b826-ff49c8c8e7d1', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '190d2d79-61c1-52a7-ba33-ee81f9cf4a63', 'CABE MERAH GILING', 'Sayur', 'Kg', 45000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('5b04c38c-6c18-5410-84ff-a083e383ccc9', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '1915b922-16ae-5b3f-bea9-3e87966f9ca1', 'CABE MERAH KERITING', 'Sayur', 'Kg', 45000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('9ab58031-ecb3-5a13-a485-e8cd2b9c2927', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'c7c8047e-3c32-51bc-8f08-d33d95b4c765', 'CABE MERAH BERSIH', 'Sayur', 'Kg', 57000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('bd0720d4-36e7-55d8-ac7c-d1cbd9a90c1c', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'ba4a704e-d3fa-595e-9ecc-fc02d53b72be', 'CABE RAWIT HIJAU PETIK', 'Sayur', 'Kg', 50000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('bdf2b77c-4832-5af2-b18a-7eefae33d1b1', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'ef82fe58-1807-53f6-929d-9a207fa46aac', 'CABE RAWIT MERAH PETIK', 'Sayur', 'Kg', 57000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('e5ec1346-426e-5f6e-be16-ac27341efd71', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'e9b8bf51-172a-5fce-83fd-0ea4cee5621c', 'CABE GENDOT MERAH', 'Sayur', 'Kg', 85000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('be23644e-81e2-5f21-ab16-c1652b3323a9', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '24d63658-cf93-51ef-bd50-2433a86786f0', 'CABE GENDOT HIJAU', 'Sayur', 'Kg', 75000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('13f10061-5fe6-567e-99f7-8493a846880c', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '60d3012e-e431-5db3-9a92-603d8aad2e1d', 'CAESIM / SAWI HIJAU', 'Sayur', 'Kg', 9000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('a3e5c7f7-1ff0-534a-8608-ece8aae161a1', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'b101ba4f-3873-5d89-b80c-352c9b427075', 'CECIWIS', 'Sayur', 'Kg', 18000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('4c6c1583-a020-58dd-b9b4-6cb012cd6df9', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '66579c63-25a7-5f2e-9cdf-2da83dd241ec', 'CENGKEH', 'Sayur', 'Kg', 170000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('1f87729b-b9c0-5909-a467-a952bf17ae82', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '21bd985f-7697-565b-a7a4-056a30db362f', 'DAUN BASIL FRESH', 'Sayur', 'Kg', 120000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('209314d4-891e-5fbc-94c0-99feb5810f39', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '97c3088d-c222-5a55-9f34-819231e98254', 'DAUN BAWANG', 'Sayur', 'Kg', 18000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('c2adb1db-27f0-51fb-b6e6-0f30e29857a2', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '705a9d25-ce50-5894-bf04-ddb2ff997453', 'DAUN JERUK', 'Sayur', 'Kg', 50000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('6053635c-91bf-53c7-bcfc-9fb776fe9641', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '303fd14b-62df-50d2-a374-1f9200f62fbc', 'DAUN KEMANGI', 'Sayur', 'Ikat', 3500, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('8fd1fdbf-957c-5cf1-9523-bb90b19f8bee', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'b2c78984-5878-57e3-9615-46f62647c2b4', 'DAUN KETUMBAR', 'Sayur', 'Kg', 100000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('8939d5fb-a557-5b3c-9fd7-8ae5a630f59b', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'ef92d318-b7eb-5e72-8d97-03b0440f1c7c', 'DAUN MINT', 'Sayur', 'Kg', 55000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('7dbfa683-5efe-5326-bd80-793aae6af058', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'ae7c11c5-2f52-530b-abb0-0c185dcdc366', 'DAUN PANDAN', 'Sayur', 'Ikat', 14000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('ab8e8811-5887-5763-b1d0-b5863058e316', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'a094e7b3-beac-5592-a765-87cc6744e2bc', 'DAUN PARSLEY', 'Sayur', 'Kg', 120000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('27fd79cd-a647-58cf-a8a8-00c998080c15', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '6e3fc77e-3f92-5dcd-be7a-06e5c448154f', 'DAUN PISANG', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('1f9da5a5-d8a5-5f3e-8b02-2e3fc7fd2ef2', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '3816c3aa-bed4-5830-a49e-faaae68d410b', 'DAUN SINGKONG', 'Sayur', 'Kg', 15000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('8424d0f5-e392-5fbb-a21c-50f3735f1418', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'd3c5475f-12fe-5b63-a55a-239fab2aa89f', 'DAUN SINGKONG IKAT', 'Sayur', 'Ikat', 7000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('768f1427-0231-5433-9f65-4e5f08790554', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'a0ce3527-3a83-575f-84d1-e021c24aa567', 'DAUN SALAM', 'Sayur', 'Ikat', 7000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('0a07bb4d-c402-57a2-940f-96cd3b338126', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '66d2e3cf-af91-52e1-be36-18c79beeb73b', 'DAUN SELEDRI BERSIH', 'Sayur', 'Kg', 35000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('2fc15398-40a2-5adb-a832-f122eef661a6', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '8b8b6c08-85bd-53b5-a2c7-e0fd53c3182a', 'DAUN MELINJO', 'Sayur', 'Kg', 25000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('f0e483e9-02cc-57de-a1d7-aeccf9074a81', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'a0b04d27-d2d2-5537-8bbd-ca29f464f5f6', 'IKAN ASIN JAMBAL', 'Sayur', 'Kg', 150000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('1e37ce22-7e23-51e3-860b-b44a5e60de7d', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'fdc4e5c6-8c93-577d-aa06-46225155a493', 'IKAN TERI MEDAN', 'Sayur', 'Kg', 125000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('9258da75-bdf1-562b-b4e0-e53ea0b8f40f', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '7492618f-2892-58cf-ae61-b1fcaa402907', 'JAGUNG MANIS KUPAS', 'Sayur', 'Kg', 13000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('a076db79-57a3-5c94-a607-90e5b828e378', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '8d209b20-9765-5b6a-85b2-b1dc898bbba1', 'JAGUNG SEMI KUPAS', 'Sayur', 'Kg', 25000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('a675ef9c-7fe3-5149-af37-c3df282f2650', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '45f65acd-99c6-5b23-b04a-ae8a104ced75', 'JAHE', 'Sayur', 'Kg', 23000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('1c0c75d9-82e2-5b06-b35d-d50097810a00', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'dbd5939e-3f70-5a8d-a767-fcc78e510f66', 'JAHE GILING', 'Sayur', 'Kg', 30000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('6156831d-68cf-5d77-aba7-9922bd5096c0', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '81628ab9-4394-519a-9168-441941efaf6c', 'JAHE MERAH', 'Sayur', 'Kg', 40000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('65a5bad8-28ad-5dd6-81b2-e62ab146eb16', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'a682f064-f100-5a06-aadf-9c6dad0938a4', 'JAMUR CHAMPIGNON', 'Sayur', 'Kg', 48000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('e9f252e8-c097-5374-882c-252d285e93bb', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'f4f8d14a-0bfe-5493-a15c-e06fc7114179', 'JAMUR ENOKI', 'Sayur', 'Pack', 5500, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('8bc664d7-fa2f-5f14-8c26-8964ae29eb37', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '201abba5-eec6-533d-97ae-ceceb01726f0', 'JAMUR KUPING', 'Sayur', 'Kg', 22000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('a9c1aaab-4243-5ac6-8569-6cf92744fdde', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'b6f40eb4-eed4-5b72-a6b8-eedee16c5ad0', 'JAMUR KUPING KERING', 'Sayur', 'Kg', 140000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('2c2ef8f2-2d29-5ac0-8d1b-860e7353bdb4', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '1b7c2a0c-0f57-5761-bec4-2b7c679b04d8', 'JAMUR MERANG', 'Sayur', 'Kg', 45000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('63b0a474-4bef-52a8-89da-4be7e3a518b7', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '346dcd92-d81c-5277-89ac-f605dc72e1ec', 'JAMUR SHIMEJI', 'Sayur', 'Kg', 15000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('80e8bd14-bb38-57f6-b78f-b938cf00224b', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'dcd76286-5d9f-5516-86dd-9f66ecfee1fe', 'JAMUR SHITAKE', 'Sayur', 'Kg', 300000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('87eb19e0-8f04-5501-a4f2-b681a4610b65', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '849acb63-0c2c-52e5-a967-c7d1ac173f99', 'JAMUR TIRAM', 'Sayur', 'Kg', 25000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('390bf08e-c145-5aa3-9944-423276398a94', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '3eefe6c9-dfe6-5268-9bf3-79062eff6dab', 'JERUK LIMO', 'Sayur', 'Kg', 33000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('dd193cec-c71c-53d3-aaf2-b9226c022297', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '1c186c13-cdb2-5f6d-8d3a-1ea30b91e27d', 'JERUK NIPIS', 'Sayur', 'Kg', 19000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('d5eeaf3c-53ac-53b5-b2ee-217460894c8e', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '2993c321-f5ec-5ccd-bddc-5a2f468b9967', 'JINTEN BUBUK', 'Sayur', 'Kg', 25000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('effd2bdf-05d4-5eb6-871d-89c2fe3aac4e', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'a1f94445-7478-5207-8dd0-901a82846e1f', 'JINTEN UTUH', 'Sayur', 'Kg', 90000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('8ed6d504-2831-54c6-be17-41ab142981a9', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '36e5db09-753a-5b78-8ade-10b0394708ad', 'KACANG BANDUNG', 'Sayur', 'Kg', 50000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('68a2bda9-1155-5cfc-80a4-e294e143c4ab', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '13a722f4-a46d-54a4-8be3-eb77bb3d65a1', 'KACANG BOGOR', 'Sayur', 'Kg', 30000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('c950a699-e642-55cc-8661-1faa6f2e1100', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '7443c518-17b7-523c-980d-bc29f84615a2', 'KACANG EDAMAME', 'Sayur', 'Kg', 35000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('6dd3cc76-c95d-5f77-933f-01ccbbcbba6c', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '24d2d2c1-4117-55bb-a4e3-2357887ce5ca', 'KACANG HIJAU', 'Sayur', 'Kg', 32000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('387facaa-ec8a-56b5-8328-1fa9b98e5e82', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '007e64ef-d56a-53d5-ab09-d4c1c4dca28d', 'KACANG KEDELAI', 'Sayur', 'Kg', 24000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('426daf6e-c368-5e01-92e5-323e32c34619', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '9da3d6c1-0975-559a-a4b8-695c2fcab250', 'KACANG MERAH', 'Sayur', 'Kg', 32000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('84deb38a-dfcf-5e7f-b2f8-05013b092617', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '3da4a972-d5c8-5933-8996-b47a3c17e486', 'KACANG PANJANG', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('c3e3c53d-b505-5ff3-ac2d-e2cc0edc4731', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '0799b4a4-dd79-5eec-9407-68d378dd0c21', 'KACANG POLONG', 'Sayur', 'Kg', 45000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('f4cf4fad-9882-545a-a94f-34b89cbb5419', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '960ae9f5-b5ed-5925-a8f7-cb983c75176e', 'KACANG TANAH', 'Sayur', 'Kg', 30000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('62243526-3785-56df-8e7b-792ee7d8a135', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '2ad9c487-6aa2-58f4-aa0b-3514c97718c0', 'KACANG TANAH REBUS KULIT', 'Sayur', 'Kg', 23000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('a34a3368-7d59-56f8-8f95-61b9643b5e4c', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '49784505-bb4f-548f-9d83-d253acc63596', 'KACANG TELUR', 'Sayur', 'Kg', 52000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('f509f8f1-d985-57f4-9374-311dc55f63be', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'fbf78acb-4dd4-57e3-93f4-57c85989be0c', 'KAILAN', 'Sayur', 'Kg', 18000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('4eff7c45-e51d-5f80-b05a-07a506d396cc', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '80d9cda6-e1ba-5bc8-a492-7d0eab63c381', 'KAILAN BABY', 'Sayur', 'Kg', 18000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('0b3e98fe-0f9b-5e42-829e-56adba584ddf', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'a49c83ba-61dc-5a58-a216-5666da06fe6b', 'KANGKUNG', 'Sayur', 'Kg', 13000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('84acb40e-bd7e-5ee7-b775-05ab7ff5cf9a', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '82207ba5-23b3-5e6e-852a-b12b3dfcc473', 'KAPULAGA', 'Sayur', 'Kg', 170000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('37a411de-db49-5b6a-b3bc-cf4d3c9e6cc8', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '2bc107ae-ed20-5ff0-b179-81029462e222', 'KAYU MANIS', 'Sayur', 'Kg', 110000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('d5ef33ad-10f8-546b-afdd-d013fe9cd702', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'd6007219-aed6-5dfe-a2c4-defa9523087e', 'KEDONDONG', 'Sayur', 'Kg', 18000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('8bec86bd-5f5b-5973-bb20-9337c8c6dff9', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '19c8b8c7-2021-5460-9ed6-09883740e239', 'KELAPA PARUT', 'Sayur', 'Butir', 15000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('1c7b2842-e1c5-5321-af0f-f8c6d50f54d9', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'cfc95a4b-530f-52ee-9e9b-946f747e811f', 'KEMBANG KOL', 'Sayur', 'Kg', 30000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('4ee44eed-72fe-521d-a64c-84ecbd3dc1c7', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '2ddd3bf3-c31b-5ecd-af43-44a99e42f218', 'KEMIRI BULAT', 'Sayur', 'Kg', 60000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('b9853365-e551-55be-ac0a-ce94e76bdb15', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '810c96b3-cc4e-54e1-aa02-750ab47f2014', 'KENCUR', 'Sayur', 'Kg', 40000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('486bd4a1-f82b-5c57-b716-e6036851bb93', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '9f0812f8-8ea8-5bc0-9af2-e5d65ad7c61f', 'KENTANG DIENG', 'Sayur', 'Kg', 20000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('a56ec2a2-f09f-5753-af66-555638d505f7', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'f88014a9-c915-5a0e-a1a9-4aab9e96e4c1', 'KERUPUK KULIT', 'Sayur', 'Kg', 165000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('6d0d2d7f-4c47-5a65-ab65-9d342246fb12', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'db129cc2-d9cd-505a-9cf6-78f5de2439fc', 'KERUPUK TEMPE', 'Sayur', 'Kg', 66000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('4926a738-c5b0-5604-8d5d-69ea92f5cdce', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '14680669-67be-58a0-9ffd-86f937073408', 'KETUMBAR BIJI', 'Sayur', 'Kg', 28000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('594d92cc-506b-5f1d-a3a5-ebf9c263369b', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '594a4b47-9cbc-530c-a0cf-babdbf251595', 'KETUMBAR BUBUK', 'Sayur', 'Kg', 75000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('4758c835-6d27-5a0f-b0f5-83cbcf1ec854', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '3ebd6657-5e27-5dd4-8681-28e22fb0b0bf', 'KISMIS SUN MAID', 'Sayur', 'Kg', 87000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('14dff83b-9a19-5611-812e-34711f4dcd3d', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'f6b9fd39-3bb2-59bc-8ed4-adee7cf1a0f7', 'KLUWEK', 'Sayur', 'Kg', 45000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('71b77413-4d9f-5c57-8a11-b965dcffe2f4', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '13d48662-88a6-58a9-bd7f-e09368ee6a35', 'KOL PUTIH', 'Sayur', 'Kg', 9000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('7a764124-0665-56e7-9214-576d1a169680', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '7ff6fef8-e005-546f-8aa2-d2a514a03350', 'KOL MERAH', 'Sayur', 'Kg', 55000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('7700ee4c-e5cc-502e-a161-dcbf1808e8ae', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '0be81378-bc57-5427-b941-8949667fce76', 'KULIT PANGSIT KOTAK', 'Sayur', 'Pack', 14000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('0531728f-80b7-533c-b8bb-1214ac349c26', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '545f6874-77b0-5279-b6cd-e1213c02dd9f', 'KYURI', 'Sayur', 'Kg', 25000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('74a1a555-9d56-55b4-aff4-fb3f0ec30a00', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '60fd9b8f-c057-5f63-950c-4940f6c68273', 'KUNYIT', 'Sayur', 'Kg', 15000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('bce05676-ae78-57b8-8159-ae5bd7e41f23', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '8aacbc0a-c571-597a-80f6-24dae09125b5', 'KUNYIT GILING', 'Sayur', 'Kg', 18500, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('9b30ce57-8895-5f18-bdd6-feddd84d8b36', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'da09a8f4-e533-58f9-99d7-39a1feb6f077', 'KWETIAW BUNGKUS', 'Sayur', 'Bungkus', 7000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('ef68202e-46f6-50e5-be5a-e6a632d1b287', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '8f9000ec-616b-59b4-a70a-dcc030321219', 'LABU SIAM', 'Sayur', 'Kg', 8000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('5c4602d1-dc5b-51ad-a17a-3f598f839ea5', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '1b180f6b-f533-5a60-92a0-b02b6590887f', 'LADA BIJI HITAM', 'Sayur', 'Kg', 175000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('7305848b-d168-54d4-a827-b9581d7bfe38', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'f96b8196-4b30-5c6d-81e8-72577041b337', 'LENGKUAS', 'Sayur', 'Kg', 14000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('55d452cc-2b11-5c0e-a215-7232b1f3f9b0', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'bd9ffd29-131c-5876-873b-43a5e7058abe', 'LEMON BIG IMPORT', 'Sayur', 'Kg', 65000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('d8d62c41-1107-5ac4-941e-648500b374a5', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '4f8d1c77-783d-5ac6-9114-19f4710742d1', 'LEMON KUNING LOKAL', 'Sayur', 'Kg', 27000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('799b557b-d322-5ed8-b102-4e0dfbce9a16', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '9fc7e63b-4646-53ab-82bc-9f7297d0dbac', 'LETUS ICEBERG', 'Sayur', 'Kg', 45000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('d83bc9d3-76c9-5396-a58a-3490e8b56728', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'a12e8807-6817-553b-b1db-dcf28d678ab4', 'LETUS LOLOROSA', 'Sayur', 'Kg', 75000, NULL, '2026-12-14T18:44:06.631432+00:00'),
  ('c85e4856-cb00-5c4a-969e-371e0f888835', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'c82fc519-4d1d-50c3-ba67-a4b8b16ec82f', 'LETUS ROMANCE', 'Sayur', 'Kg', 45000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('26c170b1-fb9e-575b-a194-f1c34edc4f76', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'c82042e5-1f7d-5d1d-9aa7-dfc961776266', 'LOBAK PUTIH', 'Sayur', 'Kg', 18000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('62a5cfd5-55c4-534c-9218-4c21945c093b', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '12a3bdcc-1dee-5fd0-8911-3ef264d7e62d', 'LOBAK MERAH', 'Sayur', 'Kg', 75000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('9ed4c93d-797a-55e1-bbe1-7efe7f768b34', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '37a3efcb-6699-5aae-88e8-6a933a1ef49b', 'MELINJO', 'Sayur', 'Kg', 20000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('3db0d2f7-abc7-5022-a67b-cd7dd9f03bbf', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '60e5e62e-04ba-5487-8f08-4f6b2f9a8758', 'MIE KUNING BASAH', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('6225f40e-d5eb-545b-8f0f-00dc42dc1ff9', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'adb7effa-2604-5415-bcb6-762ad524dd42', 'NANGKA MATANG', 'Buah', 'Kg', 60000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('2d846327-b892-5e45-9263-97f9fd60f899', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'b50feaac-2a5c-5406-8482-262da80a38ee', 'NANGKA MUDA', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('6128b9b2-7c18-5464-90a9-8bc94be19f8b', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'd9834699-117d-53b8-8586-c10f4d62aa35', 'ONCOM MERAH', 'Sayur', 'Pack', 2000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('3b359c31-788d-514e-8f11-085c5c52e4b1', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '11177dd4-78a2-565e-828d-3c639a3c1574', 'OYONG', 'Sayur', 'Kg', 14000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('0ab7e637-bf0b-5b5c-81f7-b3a39891c524', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'e57644ec-591e-5abe-9d7f-a5f4e68b44d4', 'PAKCOY', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('e2004fd0-3669-500e-9def-1d91c84947df', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'eaae0ae1-b3ed-5d79-aa98-d0266fd6bb14', 'PAKCOY BABY', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('8ee65d5d-2350-524d-9ae8-88c3aefc79b5', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'ef48c5ee-73c8-5e83-a0ce-5988e91e8862', 'PANGSIT GORENG', 'Sayur', 'Kg', 45000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('595e563b-740e-5944-948a-3cd4990eb989', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'b967f301-b918-59a4-933d-4c0825a4a231', 'PAPRIKA HIJAU', 'Sayur', 'Kg', 95000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('cd71e8c2-04b9-5b54-9e92-a08bdc812e43', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '0cea1777-9bd3-5de8-a1c2-e3c41cfe9005', 'PAPRIKA MERAH', 'Sayur', 'Kg', 135000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('cbb3e5d6-f23f-5640-a075-e5e04b77a50c', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '796d4288-21b1-548b-a718-a7b639a19ad0', 'PARE', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('bfe4f55f-cf08-5d66-b3fb-7c22e33cc66f', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'ef095720-7178-59ac-b257-a2f44c94c9af', 'PARSELEY', 'Sayur', 'Kg', 95000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('8e31f892-d9a6-5bab-87f0-70f5c2b3c592', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '0090180f-7c8d-5226-9f9f-5984b5d40043', 'ROSEMARRY 50 GR', 'Sayur', 'Pack', 30000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('573842ca-9ebd-5dc9-ac31-d42402efb48a', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'dfaa85bf-da87-5ef2-80ef-4f1e424e0ab9', 'SAMBAL TERASI', 'Sayur', 'Kg', 70000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('cf17fade-5d47-56d1-97d6-2950b17d36e3', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '0547aeb0-865c-5d7a-a072-8d64f53741ae', 'SAWI PUTIH', 'Sayur', 'Kg', 10000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('865664d8-c8af-5e78-8299-7e907d739691', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '43317722-adda-53b9-8070-f0a2e6408283', 'SEREH', 'Sayur', 'Kg', 14000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('e2a0828b-4185-5012-bf3b-d88862c3be94', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'b8d0163d-c436-5a9b-b9ac-c754a481ba06', 'SELADA KERITING', 'Sayur', 'Kg', 18000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('9b479bc4-bb3d-5e97-a99b-8a08490a93f8', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '1c4196a1-c6a2-52ec-b660-bd5756153df1', 'SUN KARA', 'Sayur', 'Liter', 78000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('a6875191-6541-53e4-bae2-609a8c698478', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '511d3a68-9075-5c26-9fec-abcb67baa72d', 'TAHU JEPANG TOFU', 'Sayur', 'Pcs', 7500, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('e56d0e55-305d-54ee-bed1-0206e55bdea8', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'b31cf6e6-9324-56a8-8f07-2868bcf05d0c', 'TAHU CINA JUMBO', 'Sayur', 'Pcs', 6000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('6f053ff5-5d96-5888-8be5-c9711ccc637c', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'e833ec56-9ff6-50e6-a9ec-d25e69feb6da', 'TAHU PONG/GORENG', 'Sayur', 'Pcs', 550, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('ed9e98a8-0355-550f-90f6-99b7edce59f0', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '722620a8-1ebb-572e-90d5-0e7bb52753ad', 'TAHU KIMS', 'Sayur', 'Pack', 23000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('1d58af92-93cf-5b15-8d2d-477f22e01e5c', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'fd3e951b-b433-517a-8d19-f38f93270b1f', 'TAHU KUNING', 'Sayur', 'Pcs', 600, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('b6aed288-4947-5453-8901-12872978f22f', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'ea08f018-561f-5a77-b1ad-60474f1525aa', 'TALAS', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('71424f36-f4a8-542a-9a3b-1defe4dfa9fb', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'cf8fdb3c-fee2-543a-bfa5-153d1cc3b754', 'TAPE BANDUNG', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('72e30943-4006-5825-9889-23ecbf38d9e4', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '84985b04-7f89-5f54-988e-1736e0746a67', 'TELUR AYAM', 'Sayur', 'Kg', 29000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('059bf0ba-c0bf-5625-bd95-a1f441dc2497', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'dcfbaf89-1120-572c-91c5-6a7046785784', 'TELUR PUYUH', 'Sayur', 'Kg', 40000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('3b47ce1b-2b84-5b26-beaf-9c73cc1eaeae', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'd99b0610-5787-50a4-9ace-fe588ffcbdcc', 'TEMPE SUPER', 'Sayur', 'Pack', 13000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('3c3d78a2-be74-5ed5-a009-177758a91859', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'f22b888e-c858-5a1d-a6b9-4d19ec2a1d69', 'TEMPE KIMS', 'Sayur', 'Pack', 23000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('5bda1d8a-6071-55f2-b979-6485b59438b6', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '5efbf580-beeb-5123-aca9-8edb8fac8b65', 'TEPUNG MASH POTATO', 'Sayur', 'Kg', 120000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('54150167-7add-5749-a199-caa0cf028cc8', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '8a3728a4-28c8-561a-9900-75b03ebe42c1', 'TERASI', 'Sayur', 'Kg', 11000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('eeb5a568-8ded-5f7d-9b26-245d7bcce71b', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '73031e84-7aba-5c5f-b919-e88efa6687e0', 'TERASI UDANG', 'Sayur', 'Pcs', 500, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('9decc0c4-bed0-5327-bb48-1523d973f0d5', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'd3665b6c-86ff-5c18-8c66-9eb4d7e829d6', 'TERONG HIJAU', 'Sayur', 'Kg', 9000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('76c8d009-7968-5809-849d-294b5be7f78e', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '0f533e29-6219-5ed9-bd86-c1981edee111', 'TERONG UNGU', 'Sayur', 'Kg', 10000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('e04c8d3a-1e5e-546e-ac21-9a89511f1b38', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'd5315c61-5f17-54ed-961c-481ce0063065', 'TIMUN', 'Sayur', 'Kg', 10000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('bb3682a9-9a5a-5cdc-95c4-7ad27cab461b', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '903512bf-d9c7-58bc-b9e4-af246567fa8b', 'TIMUN ZUKINI', 'Sayur', 'Kg', 20000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('a5368b25-3a91-5472-8aa6-693f3632692d', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '6e4ab438-939f-579c-8cac-4e018e178727', 'TIMUN JEPANG', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('6a2d3591-f190-5d20-92d7-8c83b2cb4d59', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '7aa208d7-4004-5642-acbb-0d28540bb20e', 'TOGE', 'Sayur', 'Kg', 15000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('8991a6d5-a520-558a-a59d-05746a016fa3', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '99150bc4-f3de-5db3-8a0c-737a5772d88c', 'TOMAT MERAH', 'Sayur', 'Kg', 60000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('27f508b7-f506-56e4-a2b6-8664b5fb729b', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '1cfcca42-8e2d-5768-b490-cc900c37befa', 'TOMAT CHERRY', 'Sayur', 'Kg', 60000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('7ea3e5da-1de2-5893-920f-6eb9d572fa77', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '3dd2328e-c391-5fc7-a822-8affd1ea9dca', 'TOMAT HIJAU', 'Sayur', 'Kg', 13000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('f87374d8-d2b8-5fe8-844b-76d2ab15788d', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'e9fa9993-cb00-5116-9f29-cca4cf4874bd', 'TOMAT SAYUR', 'Sayur', 'Kg', 13000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('966a93a6-403a-53b4-a8c2-784b08fe0525', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'fdd37bce-17ba-5c6c-9562-0b6d1a2cc164', 'TONGCAI', 'Sayur', 'Pack', 10000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('21e315e7-3d42-5a54-9278-adc1834ef28b', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '80616b7c-7cfd-51ce-869e-d8e3af48eeab', 'TURNIP', 'Sayur', 'Kg', 15000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('4d86fd9e-edba-5709-b157-79912f94fbd8', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '52f898ad-d0df-5b30-92fe-c778873afab1', 'UBI CILEMBU', 'Sayur', 'Kg', 14000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('f6d54ea7-0238-5471-acb0-1e1f54b48db3', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '2d43f063-1581-5cfa-8329-9f2a663cdd03', 'UBI MERAH', 'Sayur', 'Kg', 10000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('97fdaca6-8645-51d2-b419-a068d4394556', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'acd39a69-e3e1-59ba-a753-279392698b2c', 'UBI UNGU', 'Sayur', 'Kg', 10000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('fc800eca-5ad0-55cf-a878-557bc7afb33f', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'a758b1e2-3697-586a-91fe-e0b5421cb1e0', 'UDANG KERING/EBI', 'Sayur', 'Kg', 180000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('d1aa1e2d-b8f7-59b9-bd98-7bae6f8eda27', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '34262bed-dd82-5ad9-9c5f-d47030c5269a', 'WORTEL LOKAL', 'Sayur', 'Kg', 7000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('fadf381c-2ce6-59b8-a212-7a8b2667e1c3', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '951abd1d-4618-5e09-94f1-e80b7912a272', 'WORTEL BRASTAGI', 'Sayur', 'Kg', 10000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('dac628c2-d145-57d7-8fe4-6120e4e26bda', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '9f531bc3-5fb1-5709-928e-a4d4020d15a8', 'ALPUKAT MENTEGA', 'Buah', 'Kg', 32000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('bac19be3-6ec7-543d-8d9f-cc40068f6263', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '32a63f81-5ef3-5322-befc-0a347e44e24c', 'ANGGUR HIJAU MUSCAT', 'Buah', 'Kg', 80000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('0b15aa16-14de-5a78-b02f-a8424b91e0cd', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '021c19f4-4c64-51bf-a3b3-87141712865e', 'ANGGUR MERAH', 'Buah', 'Kg', 65000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('29ebc372-3716-5558-8f24-8d673b0de2a7', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '89b726d5-7b3d-5991-8fe9-605d293d3e3b', 'ANGGUR HITAM', 'Buah', 'Kg', 95000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('cacfc108-1349-5fd1-b9fd-6a1d6ea09393', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '244eedb5-2e18-5a8d-bea0-a7be7c0451ca', 'APEL HIJAU USA', 'Buah', 'Kg', 43000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('2d507992-92fa-5ee2-b6e8-f389a279a94e', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '68093591-1679-5cfc-81d6-cd12910b0c89', 'APEL MALANG', 'Buah', 'Kg', 34000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('cbda9fdd-ee9e-5ce0-8b9e-4ee6f8ae980d', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'c79d8f78-c56b-58f9-ad8a-ace4deefcf6b', 'APEL MERAH', 'Buah', 'Kg', 42000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('86e1413c-d390-5966-85de-da32bd7cf4aa', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '2957daa9-9c03-5990-b535-9ab0e5140b5a', 'BELIMBING', 'Buah', 'Kg', 18000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('5acd9694-bb3a-5cf3-8b58-a7402458fa83', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '6254deb4-9485-5413-8855-e793ebdedbb2', 'BENGKUANG', 'Buah', 'Kg', 20000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('e2081533-8472-5f49-947c-8d2f58c3bba9', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '0c3edc5d-f9cf-5bc1-837c-377e55aafe04', 'BUAH NAGA', 'Buah', 'Kg', 37000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('5d133f51-8c45-59a0-ae3c-0928f629ddaf', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '528ae45d-3694-58df-a046-196592537354', 'CENDOL', 'Buah', 'Kg', 30000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('ec324dda-9a9f-503c-b384-ff552b1c9df0', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'd01987ae-8b4c-55df-97b9-ddfae93cd6db', 'DAUN BAWANG KECIL', 'Sayur', 'Kg', 40000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('c86dbd5e-fa5b-5a11-895e-f0136f20a22e', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'b7c9213d-1e5d-5915-8aa5-f121f4b1ef73', 'JAMBU AIR', 'Buah', 'Kg', 25000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('c9f700a1-2d8e-5ad6-b6c4-08c3d4c93251', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'a7ed2ad0-bf7e-5133-ad92-b8d59980e0b5', 'JERUK WOKAM', 'Buah', 'Kg', 65000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('3b4cb846-abee-5b84-935d-5a46d4d518ff', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '74c09607-3328-56b2-9cdd-fb30c0456590', 'JERUK MEDAN LOKAL', 'Buah', 'Kg', 27000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('ce59470a-b3c3-5570-8e70-a00df28e3295', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '038c0010-352a-5773-8562-258292a8558b', 'JERUK PERAS', 'Buah', 'Kg', 20000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('9cfb93d7-db26-53e4-b3fd-c9bf72f367e9', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '224a516f-667d-5468-af87-0fe565aed083', 'JERUK SUNKIST', 'Buah', 'Kg', 45000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('a33777e3-2de3-50df-8140-92b0eeb4e7c4', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '6564c57a-46de-5d5e-bd93-8a0da5bbc6b5', 'KELAPA MUDA KUPAS', 'Buah', 'Pcs', 14000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('c96f43ec-74e9-5da6-a4e3-7af43c0bdd97', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '3043e41e-9f78-5d7a-9aa0-0b2657df6504', 'KULIT LUMPIA', 'Sayur', 'Pack', 18000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('39baaa9b-1694-54ca-9e0c-626c91fe080e', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '7f6a8a7f-456e-5d87-9045-3e56b68dba31', 'KIWI', 'Buah', 'Kg', 75000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('bca5574f-68d6-50c6-afdc-73666afb5509', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'd7edf956-0434-57b1-92fd-ee45760b707b', 'LEMON YELLOW BIG IMPORT', 'Buah', 'Kg', 65000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('bf3a70d3-fb28-5eab-b03f-f0955b1cc7b2', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '866bf64d-df14-54f5-88ea-c651311bada1', 'LENGKENG', 'Buah', 'Kg', 80000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('08baead4-2040-5fc0-bab9-08c2987f47ab', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '8ab6df4c-9892-5344-8231-6435bdb96bc1', 'MANGGA', 'Buah', 'Kg', 32000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('46b41a75-58f5-56b6-b2e8-81182b76fa61', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '9f358c36-aa25-5f53-b4c1-9b6c4bbe19a7', 'MANGGA MUDA', 'Buah', 'Kg', 22000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('94d4a7d3-7c07-5eeb-99cf-16e9c112550e', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '5db6be53-826b-52eb-9cf1-7a9b3c041873', 'MANGGIS', 'Buah', 'Kg', 22000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('3826a788-bfd0-55b9-87d3-2f610cd13da3', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'e28a6528-ab7e-523d-bb0b-299a287a3d48', 'MELON', 'Buah', 'Kg', 18000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('c97cb704-0f87-5b91-85c8-1ee2d412d1dc', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'bd6a1e94-ea5a-52cb-83b4-8b8b41023de4', 'NANAS SUNPRIDE SEDANG', 'Buah', 'Pcs', 25000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('7a961253-7a79-5396-a28a-e8c190e2b37e', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'cc1d464c-a0e9-520c-a6b4-b8ec1a103e3e', 'PEAR', 'Buah', 'Kg', 26000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('fb710141-6a4a-5795-b6f7-681b8663428f', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '60497aa9-6a4c-5565-84a8-0a99cea3bc04', 'PEPAYA', 'Buah', 'Kg', 15000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('46a491fc-93bf-5a2f-ab9a-f54cd8ba57b1', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '00e00951-56a0-531f-82b1-40734316f76f', 'RAMBUTAN', 'Buah', 'Ikat', 20000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('ddd1edeb-8d18-5c41-af30-e7439bed6970', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '76cec5ee-9690-517d-8d61-458023e2a2d5', 'SALAK', 'Buah', 'Kg', 14000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('26430345-c19c-5cd5-ab3f-d9fdb32b9e7e', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'b0930d14-f8f1-5148-98eb-4039180a4a38', 'SEMANGKA', 'Buah', 'Kg', 13000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('f178b3b1-b09e-521b-8a05-704bd57bc861', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '74e4c68b-1639-5d12-8ee0-8aecbeb16f61', 'SEMANGKA KUNING', 'Buah', 'Kg', 14000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('9b7e53de-3fee-5970-99c4-084089262dae', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'f9c18d4c-33b2-53d8-bb2a-46803f17978a', 'SMOKED BEEF YONA', 'Sayur', 'Pack', 75000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('3afc4d3f-2102-569a-b563-93ea5d2419f3', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '46fda1ff-d8ce-5805-b41f-2c8265502578', 'STRAWBERRY', 'Buah', 'Kg', 72000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('54e868d1-f5b3-58c2-9076-6c75b6a27d41', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'ba3b9184-e27f-5f88-9f2c-85b84036cfab', 'PISANG AMBON', 'Buah', 'Sisir', 26000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('d1a923d0-5943-5158-96cc-89262b2f5826', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '868c6b67-93be-5c65-9298-a5dc83d099c9', 'PISANG KEPOK', 'Buah', 'Sisir', 30000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('eb5c0d5f-d57c-547e-b302-334195dedcbb', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', 'af7cbbe5-44af-5e3b-938f-9fd037f53115', 'PINEAPPLE SUNPRIDE', 'Buah', 'Kg', 30000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('70e136a5-eb86-5f5a-a151-9dda891f5afb', 'e80b00e2-85a4-5853-b02f-74c15abda3e5', 'ENCHANTING VALLEY', '40c72e01-25a4-5fe3-ad9b-0f87788ea080', 'PISANG TANDUK', 'Buah', 'Pcs', 5000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('3b54ef5f-cb7a-5047-8e0a-50f88b4e04f4', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '00666a35-10b2-588b-9f82-082f79358711', 'BABY KOL', 'Sayur', 'Kg', 18000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('aaf771a2-2c8c-5f92-a988-4f371be454a8', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'bf3a2687-910d-5e36-8cd9-5d591949e838', 'BAWANG BOMBAY MERAH', 'Sayur', 'Kg', 97000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('22c51d63-b222-5d10-b6e8-f9a40db9480d', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '42676895-c34d-5dc4-a361-93df07796c22', 'BAWANG BOMBAY PUTIH', 'Sayur', 'Kg', 43000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('392b365b-9183-5247-a906-18ce2918b718', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'ec25f037-a6a5-5bdd-97a6-ecc41b732277', 'BAWANG GORENG', 'Sayur', 'Kg', 104000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('c4a530e8-3cd3-54b2-ab08-3faf248c160d', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '9189516c-2655-5289-be73-24666e187395', 'BAWANG MERAH IRIS', 'Sayur', 'Kg', 65000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('d62ef552-e8a5-5e70-ae8a-a611401a4c69', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '4ea94a46-deea-5659-9ef5-548598b457cc', 'BAWANG MERAH KUPAS', 'Sayur', 'Kg', 62000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('114c02f6-1f5a-5adb-8b21-d869e10824a8', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'b3f2d717-5ee5-5144-9c04-7d9b209c9ca8', 'BAWANG PUTIH IRIS', 'Sayur', 'Kg', 50000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('dc07a1bd-50bb-5e32-a762-8ebab851d1f5', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '2e14fe82-e08a-5b79-9ed9-840019b551bb', 'BAWANG PUTIH KUPAS', 'Sayur', 'Kg', 46000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('406ab76d-ba2d-5295-a174-f4e9f91f0a1a', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'bb37e02b-95f3-503d-a2f0-53012469ab70', 'BAYAM', 'Sayur', 'Kg', 14000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('a27766a7-a639-5dde-902a-eb1845f52e69', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'd843c5ea-b5bc-5a3c-83f1-639d1f57d4df', 'BELIMBING WULUH', 'Sayur', 'Kg', 28000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('0b284a5a-7415-545d-b357-86caefddf24a', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'a5e706f1-a5d4-58e4-8c94-acba2de6fda3', 'BIJI PALA', 'Sayur', 'Kg', 180000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('9cb8b48e-c392-5ede-bc57-2ca39ca6f8cc', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'df34a1b4-35f2-5b9b-b1c9-42413eb7b450', 'BROKOLI', 'Sayur', 'Kg', 40000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('e51e7334-dd47-5b09-9004-ff59d52778c3', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '8c583fc8-f39a-5cf6-8bda-bbcff2bf16fc', 'BROKOLI BATANG 2 JARI', 'Sayur', 'Kg', 35000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('73538ec6-72c0-5d84-8e36-5097f5855441', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '37a3efcb-6699-5aae-88e8-6a933a1ef49b', 'MELINJO', 'Sayur', 'Kg', 20000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('d79f8518-316e-5476-bfee-77b444a9234d', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '38550116-b887-53fc-bc26-2f15ca16b1e6', 'BUMBU KARE MALABAR', 'Sayur', 'Pack', 110000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('a1fc97bb-e83d-53ab-a755-1e21afa06b7a', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'da5c0cec-110b-5233-9e18-964589bce0b3', 'BUMBU RENDANG', 'Sayur', 'Kg', 25000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('64df53b1-b801-5790-8e3f-7499a743e3eb', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '6183bed3-5a27-5551-9821-a39b28e725df', 'BUNCIS', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('31d8789b-9424-540b-8fa4-f7441e2e7e62', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '61b887c0-a8b7-57f7-9a9c-b90df0fe41c6', 'BUNCIS BABY', 'Sayur', 'Kg', 20000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('ffc3230f-dcaf-5870-8cb1-69cb233f1655', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '179c64fa-46c7-5788-a2c0-31a0ee0140c8', 'BUNGA BAWANG', 'Sayur', 'Kg', 0, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('5b9d0b75-6884-53ba-99fd-68b2bef8a3ec', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '2bef4697-fe3b-5dea-847f-79015b97f489', 'BUNGA SEDAP MALAM', 'Sayur', 'Kg', 150000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('af6c31bf-2f43-5dfc-88be-65478e81ee75', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'b101ba4f-3873-5d89-b80c-352c9b427075', 'CECIWIS', 'Sayur', 'Kg', 18000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('1c70213e-ddcc-5007-aa74-1fbe12b308da', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'b60966e0-347c-5159-8b44-0e1a7c2ee16e', 'CELLERY STICK', 'Sayur', 'Kg', 58000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('2b69e638-6c3b-5c8a-80d6-bfedffaac08a', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'c3ee91f1-22f7-56e4-a726-b306e60f2169', 'CABE HIJAU KERITING', 'Sayur', 'Kg', 28000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('caa07bb5-66a9-5edc-8534-036a7e564f86', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'f5c871cb-11ec-59c7-bab6-4cb8865fa4fb', 'CABE HIJAU BESAR', 'Sayur', 'Kg', 30000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('86e90584-12fa-5531-9217-0dd7f6080fb5', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'c20db035-0bb8-5935-83d7-efdb9fd0236a', 'CABE MERAH BESAR', 'Sayur', 'Kg', 57000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('4747e6cf-12b2-575f-b8cf-8ebaff8fcceb', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'c34addc5-ee5f-5a74-8a04-34569fc4c7f9', 'CABE MERAH KERING', 'Sayur', 'Kg', 92000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('bb6e8bb7-7ad8-5639-9188-ebfdd9545043', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '1915b922-16ae-5b3f-bea9-3e87966f9ca1', 'CABE MERAH KERITING', 'Sayur', 'Kg', 45000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('2068291a-816a-584b-9b7d-1a9b6e47d13a', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '5c93bad7-b568-513e-a8d5-e1404c455e59', 'CABE RAWIT HIJAU', 'Sayur', 'Kg', 50000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('ede70f08-b17e-520d-9975-3c4cdc7bc224', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'c4ae117d-ea1c-57b3-9f44-f76ea690b2a2', 'CABE RAWIT MERAH', 'Sayur', 'Kg', 65000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('e3e9a054-0cec-5e72-8dd2-86e9ba0e4e53', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'e9b8bf51-172a-5fce-83fd-0ea4cee5621c', 'CABE GENDOT MERAH', 'Sayur', 'Kg', 90000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('8be8ee2e-2d49-54b1-8c1e-77861d621ed1', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '24d63658-cf93-51ef-bd50-2433a86786f0', 'CABE GENDOT HIJAU', 'Sayur', 'Kg', 80000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('a8ada154-bdfe-5fba-9b4b-9eaaf62dd72b', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '60d3012e-e431-5db3-9a92-603d8aad2e1d', 'CAESIM / SAWI HIJAU', 'Sayur', 'Kg', 9000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('f9717258-4829-55eb-8597-b8c721c522bb', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '528ae45d-3694-58df-a046-196592537354', 'CENDOL', 'Sayur', 'Kg', 30000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('5a6a3bcd-f39f-52ec-a6e2-868c0a2b777d', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '66579c63-25a7-5f2e-9cdf-2da83dd241ec', 'CENGKEH', 'Sayur', 'Kg', 170000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('23e2e08a-9595-5391-bb9e-ff95844aa309', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'd1449649-b8a5-5147-b15f-e2d1f60d4151', 'CIRENG', 'Sayur', 'Pack', 5500, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('9f25586b-fbba-510a-b749-ad7028cd5d2c', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'b7ae7b75-41b3-508e-b55e-740acec064d6', 'CINGCAU', 'Sayur', 'Kg', 10000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('7f53a72b-34a7-5231-b5f0-5bb7cbeddd32', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '21bd985f-7697-565b-a7a4-056a30db362f', 'DAUN BASIL FRESH', 'Sayur', 'Kg', 120000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('b5018c21-04eb-5328-93a3-3b5700b0232f', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '97c3088d-c222-5a55-9f34-819231e98254', 'DAUN BAWANG', 'Sayur', 'Kg', 18000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('b18ddc00-634b-5db8-8c6f-99fcd0893d25', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '705a9d25-ce50-5894-bf04-ddb2ff997453', 'DAUN JERUK', 'Sayur', 'Kg', 50000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('41ee4d02-5341-5396-bead-ff17a9f12288', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '8a9c12b4-3685-5364-b495-b14550dd75e1', 'DAUN JERUK PURUT', 'Sayur', 'Kg', 38000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('d1222d36-85cc-561b-bc7f-5911670eeb5d', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '303fd14b-62df-50d2-a374-1f9200f62fbc', 'DAUN KEMANGI', 'Sayur', 'Kg', 30000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('d1fd955e-451d-5879-af91-d399968feae7', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'b2c78984-5878-57e3-9615-46f62647c2b4', 'DAUN KETUMBAR', 'Sayur', 'Kg', 95000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('512a003a-7d95-52c8-a5d6-c45ddd87537e', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '69571bab-de20-580e-8f2d-932dc6c1b355', 'DAUN KUCAI', 'Sayur', 'Kg', 25000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('51108929-52f2-5bc9-96d7-d4aacca3b358', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'ae7c11c5-2f52-530b-abb0-0c185dcdc366', 'DAUN PANDAN', 'Sayur', 'Kg', 30000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('2fb8bb24-7917-5896-8220-de4ae7ce3938', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'a094e7b3-beac-5592-a765-87cc6744e2bc', 'DAUN PARSLEY', 'Sayur', 'Kg', 120000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('45a452bc-df8a-5d12-bb93-c7f26a5d07a3', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'c94a784b-d28b-5dce-ada6-a5e870421277', 'DAUN PERILA', 'Sayur', 'Kg', 150000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('46249e42-14de-5f5e-855b-89b2e613d620', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '6e3fc77e-3f92-5dcd-be7a-06e5c448154f', 'DAUN PISANG', 'Sayur', 'Kg', 13000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('268cdeb9-fab4-56df-b8cd-148d8487bbb3', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'a0ce3527-3a83-575f-84d1-e021c24aa567', 'DAUN SALAM', 'Sayur', 'Kg', 25000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('e19017e5-0ed4-5f76-b72d-b1cb967b1d95', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'f9216aee-bac8-5d32-9fc0-6b556fc7a2d7', 'DAUN SELEDRI', 'Sayur', 'Kg', 35000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('1984836c-159f-5a3c-9b82-55c6e64f6905', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '3816c3aa-bed4-5830-a49e-faaae68d410b', 'DAUN SINGKONG', 'Sayur', 'Kg', 14000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('e02e179d-b10c-5224-a9df-65dcec3efb25', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'be40bc2e-4752-5e5d-8478-35ddaf3104a8', 'DAUN TANGKIL', 'Sayur', 'Kg', 25000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('e4b90bf8-4a82-5118-a3b6-3dcbae2470c4', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'bb8712e9-8ccb-5fa1-9d17-c8e5b2e7e90d', 'EDAMAME FROZEN', 'Sayur', 'Pack', 35000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('08dad465-1a08-51e7-b373-0c26a460fad3', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'dfc064c4-511d-54ab-97b8-f679d41c4796', 'HORENSO', 'Sayur', 'Kg', 30000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('94c4a08f-c217-5840-9be0-e72451e7f32d', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'd9e529db-ed5f-5650-acde-12be52cf74cb', 'IKAN ASIN BULU AYAM', 'Sayur', 'Kg', 95000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('22ef1b68-a09c-5a61-a4f6-aa9e09c3f052', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'a0b04d27-d2d2-5537-8bbd-ca29f464f5f6', 'IKAN ASIN JAMBAL', 'Sayur', 'Kg', 150000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('4c9cbc74-2e9d-538c-8078-58727401d6d2', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '2655200e-a0bd-5211-878c-4197a2436dc2', 'IKAN KAPASAN', 'Sayur', 'Kg', 100000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('5404036e-5843-5066-83ea-23b408caa3d6', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'fdc4e5c6-8c93-577d-aa06-46225155a493', 'IKAN TERI MEDAN', 'Sayur', 'Kg', 125000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('7495486c-c031-5394-865a-85227302267b', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'd3fc6048-b850-53e1-bbdb-7d11806989db', 'JAGUNG ACAR', 'Sayur', 'Kg', 25000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('5a287bb4-3841-5b5b-952a-873fed5d1e27', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '7492618f-2892-58cf-ae61-b1fcaa402907', 'JAGUNG MANIS KUPAS', 'Sayur', 'Kg', 13000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('c2deb4d3-4964-5465-9875-fb2fa12260e4', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '90c5fccd-60c2-5b43-8ba5-fd050bc37d3e', 'JAGUNG MANIS KULIT', 'Sayur', 'Kg', 11000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('cd7b999f-3f44-5645-9ff1-55bb9c7bb9f1', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '8d209b20-9765-5b6a-85b2-b1dc898bbba1', 'JAGUNG SEMI KUPAS', 'Sayur', 'Kg', 25000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('cb1ebdfa-121d-5acd-a48b-17b58c110d04', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '44979312-c102-5930-a707-0bfa2b74fe63', 'JAHE KUPAS', 'Sayur', 'Kg', 26000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('9fa26b2f-ea5d-59a1-9cb5-7db99d20e4c9', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '81628ab9-4394-519a-9168-441941efaf6c', 'JAHE MERAH', 'Sayur', 'Kg', 40000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('bef8183c-8324-5eb1-9100-eb1e5d9c3df1', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'a682f064-f100-5a06-aadf-9c6dad0938a4', 'JAMUR CHAMPIGNON', 'Sayur', 'Kg', 46000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('a72e318e-b7d5-5df6-8e74-8521ddabae7f', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'd8eee426-3519-5ba7-afb2-609e5152a035', 'JAMUR ENOKI 100GR', 'Sayur', 'Pack', 5500, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('b87719e9-21cf-5ba4-8f3a-a57278f27b57', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '201abba5-eec6-533d-97ae-ceceb01726f0', 'JAMUR KUPING', 'Sayur', 'Kg', 22000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('14b84772-3b87-5719-b3f8-e7cce2ffb1a4', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'b6f40eb4-eed4-5b72-a6b8-eedee16c5ad0', 'JAMUR KUPING KERING', 'Sayur', 'Kg', 140000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('3fc391e2-a8eb-5cde-924b-822553a5434b', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '1b7c2a0c-0f57-5761-bec4-2b7c679b04d8', 'JAMUR MERANG', 'Sayur', 'Kg', 50000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('bcdf589d-3b8c-510a-8389-72651d6759b5', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '346dcd92-d81c-5277-89ac-f605dc72e1ec', 'JAMUR SHIMEJI', 'Sayur', 'Kg', 15000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('618defe0-8191-5fae-9f76-b4907612eaac', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'dcd76286-5d9f-5516-86dd-9f66ecfee1fe', 'JAMUR SHITAKE', 'Sayur', 'Kg', 285000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('ca41d576-4664-5193-a00e-232a31f3bad7', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '849acb63-0c2c-52e5-a967-c7d1ac173f99', 'JAMUR TIRAM', 'Sayur', 'Kg', 25000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('84645665-8607-5158-af84-c57dbf26b9b1', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '3eefe6c9-dfe6-5268-9bf3-79062eff6dab', 'JERUK LIMO', 'Sayur', 'Kg', 33000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('d1cc9e6d-f13e-508e-824e-70b69243cbcf', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '1c186c13-cdb2-5f6d-8d3a-1ea30b91e27d', 'JERUK NIPIS', 'Sayur', 'Kg', 19000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('4b8a61c4-eb49-58c5-99b5-c22da0fc1182', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '2993c321-f5ec-5ccd-bddc-5a2f468b9967', 'JINTEN BUBUK', 'Sayur', 'Kg', 25000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('026e2714-72ae-561e-9c8f-7cc0c87d5af1', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'a1f94445-7478-5207-8dd0-901a82846e1f', 'JINTEN UTUH', 'Sayur', 'Kg', 90000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('a8f0c4d4-2185-5381-a1d7-fb13a5f05e95', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '36e5db09-753a-5b78-8ade-10b0394708ad', 'KACANG BANDUNG', 'Sayur', 'Kg', 50000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('7802ac0b-5ffa-5ff2-b67d-f564d652ee55', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '13a722f4-a46d-54a4-8be3-eb77bb3d65a1', 'KACANG BOGOR', 'Sayur', 'Kg', 30000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('c0015ba3-8251-5967-a035-89e0e980d418', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '1156807f-b540-5593-9639-c444b9f5dfca', 'KACANG KEDELAI 500G FROZEN', 'Sayur', 'Pack', 35000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('5370f73b-65b0-5f1c-8da5-19c51add24fb', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '2c37b301-f193-5c19-9616-8f5ea023a028', 'KACANG KEDELAI KG', 'Sayur', 'Kg', 15000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('e71b02ab-4d19-5aeb-b42a-0826eb8e67c3', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '24d2d2c1-4117-55bb-a4e3-2357887ce5ca', 'KACANG HIJAU', 'Sayur', 'Kg', 28000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('83d0870e-6496-54e4-a4b6-71caa8aaccfd', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '8786ded7-966f-592e-8e2b-af04b4a2020e', 'KACANG MERAH KALENG', 'Sayur', 'Kg', 40000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('96274b07-ccfa-516a-afcc-85801b41a1bd', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '3da4a972-d5c8-5933-8996-b47a3c17e486', 'KACANG PANJANG', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('d0c054a5-208f-510d-bfef-bce145b29582', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '0799b4a4-dd79-5eec-9407-68d378dd0c21', 'KACANG POLONG', 'Sayur', 'Kg', 45000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('c4340a9e-96bd-56b2-9b08-8a3568d189ee', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '960ae9f5-b5ed-5925-a8f7-cb983c75176e', 'KACANG TANAH', 'Sayur', 'Kg', 30000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('b4078143-051a-565d-bc4d-79ed6abd6362', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '2ad9c487-6aa2-58f4-aa0b-3514c97718c0', 'KACANG TANAH REBUS KULIT', 'Sayur', 'Kg', 23000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('4360a618-201a-5c37-b118-05b1c1f29ec9', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '49784505-bb4f-548f-9d83-d253acc63596', 'KACANG TELUR', 'Sayur', 'Kg', 52000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('f0b0c529-d4cb-5a28-9afc-f1870ff54511', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'fbf78acb-4dd4-57e3-93f4-57c85989be0c', 'KAILAN', 'Sayur', 'Kg', 18000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('1b7b4ebd-f0dc-5778-ad31-51015ac8e874', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '80d9cda6-e1ba-5bc8-a492-7d0eab63c381', 'KAILAN BABY', 'Sayur', 'Kg', 20000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('11263539-63ae-532a-b114-f2161f58e2da', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'a49c83ba-61dc-5a58-a216-5666da06fe6b', 'KANGKUNG', 'Sayur', 'Kg', 13000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('ec562817-da4a-5736-a692-44452d1361c4', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '82207ba5-23b3-5e6e-852a-b12b3dfcc473', 'KAPULAGA', 'Sayur', 'Kg', 170000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('5cba563c-c7f4-5ed1-a07d-f2621f37621a', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '2bc107ae-ed20-5ff0-b179-81029462e222', 'KAYU MANIS', 'Sayur', 'Kg', 110000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('6b129155-c3e7-5d9f-91a8-d963468757b0', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '19c8b8c7-2021-5460-9ed6-09883740e239', 'KELAPA PARUT', 'Sayur', 'Kg', 40000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('07c2e5c4-0022-558e-a6d2-4b7260e06b0c', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'cfc95a4b-530f-52ee-9e9b-946f747e811f', 'KEMBANG KOL', 'Sayur', 'Kg', 30000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('1b4d05ac-3d39-54c9-ad17-437806ae63b6', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '2ddd3bf3-c31b-5ecd-af43-44a99e42f218', 'KEMIRI BULAT', 'Sayur', 'Kg', 60000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('ea00c323-b1d7-5d3c-ad65-12ae7eb16e71', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '810c96b3-cc4e-54e1-aa02-750ab47f2014', 'KENCUR', 'Sayur', 'Kg', 40000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('019fae23-1d25-58d5-9240-134fa4eddb90', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'bfc52f50-7b63-5d39-af1a-9322656cf073', 'KENTANG BESAR', 'Sayur', 'Kg', 20000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('3c9213fd-e37c-503e-a714-c02fce74b2f9', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'f88014a9-c915-5a0e-a1a9-4aab9e96e4c1', 'KERUPUK KULIT', 'Sayur', 'Kg', 165000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('6666e71f-a5d1-50e0-a000-e19a84b5295b', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'db129cc2-d9cd-505a-9cf6-78f5de2439fc', 'KERUPUK TEMPE', 'Sayur', 'Kg', 66000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('9bcdabf9-d9d1-5671-a422-7d89ddb8b004', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '14680669-67be-58a0-9ffd-86f937073408', 'KETUMBAR BIJI', 'Sayur', 'Kg', 28000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('45a5c788-baad-5b2c-a931-2fe9bbf514d6', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '594a4b47-9cbc-530c-a0cf-babdbf251595', 'KETUMBAR BUBUK', 'Sayur', 'Kg', 75000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('7b8c519f-2ce0-5615-9b66-6300d75e16be', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '3ebd6657-5e27-5dd4-8681-28e22fb0b0bf', 'KISMIS SUN MAID', 'Sayur', 'Kg', 87000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('d34fecc0-585e-5d33-a25e-0b8e9f024f20', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'f6b9fd39-3bb2-59bc-8ed4-adee7cf1a0f7', 'KLUWEK', 'Sayur', 'Kg', 45000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('7e3c9a38-b075-53c7-a982-c278bfc36ade', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '13d48662-88a6-58a9-bd7f-e09368ee6a35', 'KOL PUTIH', 'Sayur', 'Kg', 9000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('a3445258-4f99-5da3-92d8-0f9d5caac528', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '7ff6fef8-e005-546f-8aa2-d2a514a03350', 'KOL MERAH', 'Sayur', 'Kg', 50000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('3d6e7111-6c5b-5d36-9a4b-e80e69674d90', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '0be81378-bc57-5427-b941-8949667fce76', 'KULIT PANGSIT KOTAK', 'Sayur', 'Pack', 12000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('bc28cb6d-60e5-5249-87cb-4e0c574c628f', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'e7098827-cd10-548a-add4-47ea583ed730', 'KULIT SPRING ROLL FINNA', 'Sayur', 'Pack', 25000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('e316c496-168b-5a60-8261-1f69859d7cd2', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '60fd9b8f-c057-5f63-950c-4940f6c68273', 'KUNYIT', 'Sayur', 'Kg', 15000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('ef5bb2cf-86ec-5a91-9fe2-32eaa2ca5e6e', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '2baf691f-3c2e-5bef-8426-9919d60706b6', 'KUNYIT BUBUK', 'Sayur', 'Kg', 40000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('96661d55-1893-5d5c-a471-d4b308900e13', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'c2b62e97-01d9-5a52-916f-c68d8bff25f8', 'KWETIAW 250GR', 'Sayur', 'Pack', 7000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('c62b8dd9-0ecf-526f-8e52-c7a0ac27d9ec', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '8f9000ec-616b-59b4-a70a-dcc030321219', 'LABU SIAM', 'Sayur', 'Kg', 8000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('474496b2-76cf-52c7-87bc-db14949ccc1b', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '1b180f6b-f533-5a60-92a0-b02b6590887f', 'LADA BIJI HITAM', 'Sayur', 'Kg', 175000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('c5a2cc51-2964-56c4-9e6b-82d883e5a5e8', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'bd9ffd29-131c-5876-873b-43a5e7058abe', 'LEMON BIG IMPORT', 'Sayur', 'Kg', 65000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('5e002d99-b2af-5668-949a-2299f072c215', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '4f8d1c77-783d-5ac6-9114-19f4710742d1', 'LEMON KUNING LOKAL', 'Sayur', 'Kg', 27000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('07173432-38ec-5607-b538-811d33739cc5', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'f96b8196-4b30-5c6d-81e8-72577041b337', 'LENGKUAS', 'Sayur', 'Kg', 14000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('ba20798e-22ba-59d6-8d46-ee5f0a2ffc41', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'b3fdc8b2-f760-5eca-834c-02ba040b5b9c', 'LETTUCE CURLY', 'Sayur', 'Kg', 20000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('84f4e335-55b7-5d02-aaee-88b54a22a0c5', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '2d32f585-183f-51a6-b7ea-5b4a191785e3', 'LETTUCE ICEBERG', 'Sayur', 'Kg', 45000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('0ec8da93-ca91-514b-9fed-090dab74aaa8', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '0fa9ad15-d008-5025-8e26-16a5d1c9e0cc', 'LETTUCE LOLOROSA', 'Sayur', 'Kg', 65000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('d9ac03e7-8c27-5c85-be86-adcf231eeaf8', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'eeb0a2ef-d717-57c9-8c1d-df72ad0f75d0', 'LETTUCE ROMAINE', 'Sayur', 'Kg', 45000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('eebe7137-b627-5dee-bf87-80297303edf4', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'c82042e5-1f7d-5d1d-9aa7-dfc961776266', 'LOBAK PUTIH', 'Sayur', 'Kg', 15000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('4caf303f-96cc-5c71-aaac-a4ddfb0ec648', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '12a3bdcc-1dee-5fd0-8911-3ef264d7e62d', 'LOBAK MERAH', 'Sayur', 'Kg', 60000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('f64dff86-8ce9-5421-a4b0-b9ffbf42ae06', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '43afd93e-d316-52c6-bb42-063e2d1cb080', 'LONTONG MATANG', 'Sayur', 'Kg', 3000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('27841968-2aa1-5859-bf2e-457ca96ef187', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'b50feaac-2a5c-5406-8482-262da80a38ee', 'NANGKA MUDA', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('207f219e-ff5a-547c-ace9-0a6730882249', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'd9834699-117d-53b8-8586-c10f4d62aa35', 'ONCOM MERAH', 'Sayur', 'Pack', 2000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('e953a17c-d63c-5646-87f4-d9d8519ded6b', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '11177dd4-78a2-565e-828d-3c639a3c1574', 'OYONG', 'Sayur', 'Kg', 14000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('39f547bf-564b-5a86-af6b-e4ac297ba4ca', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'e57644ec-591e-5abe-9d7f-a5f4e68b44d4', 'PAKCOY', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('6543b8b3-ea34-58cf-bb80-47b444ea59aa', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'eaae0ae1-b3ed-5d79-aa98-d0266fd6bb14', 'PAKCOY BABY', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('2f826ae6-6860-54f6-a5a3-db5f8bb7df62', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'b967f301-b918-59a4-933d-4c0825a4a231', 'PAPRIKA HIJAU', 'Sayur', 'Kg', 95000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('838f12d5-7747-5618-a305-514fb715b052', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '0cea1777-9bd3-5de8-a1c2-e3c41cfe9005', 'PAPRIKA MERAH', 'Sayur', 'Kg', 135000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('923faf98-8327-5a03-be2e-40bc0eb8bd2b', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '796d4288-21b1-548b-a718-a7b639a19ad0', 'PARE', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('31ad16d8-d02a-59b9-81ea-08e71792020b', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'ef095720-7178-59ac-b257-a2f44c94c9af', 'PARSELEY', 'Sayur', 'Kg', 95000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('b99c98e7-9cd7-5fe6-897d-8b266d7ca104', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '5a6350ac-33c3-57ee-b3a1-aa4f1c2aa3c0', 'PUMAK', 'Sayur', 'Kg', 14000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('033ac297-a513-5502-bf2b-4f034c793031', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '5dba126a-f8ce-5283-97dd-ccb80f7088fe', 'ROSEMARRY FRESH', 'Sayur', 'Kg', 135000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('5b35fb62-dce2-558f-bcc4-237db01a08a1', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '0090180f-7c8d-5226-9f9f-5984b5d40043', 'ROSEMARRY 50 GR', 'Sayur', 'Pack', 30000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('3ab16af9-8d47-5323-9007-513c78010d09', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '0547aeb0-865c-5d7a-a072-8d64f53741ae', 'SAWI PUTIH', 'Sayur', 'Kg', 9000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('e2cda0f4-eeb6-5b31-ba68-ab1fe815af16', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '063c9355-495c-598c-ad27-c2364643564b', 'SELADA AIR', 'Sayur', 'Kg', 25000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('62e38ecd-d0dc-5520-828b-192e1ace1267', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'b9f96a66-d198-5193-b35d-b4ac72afaa3c', 'SELEDRI LOKAL', 'Sayur', 'Kg', 35000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('3a283fdd-c6e4-55bb-8a71-da18c41a10c7', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '43317722-adda-53b9-8070-f0a2e6408283', 'SEREH', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('96292cd5-92d0-51a9-897f-56df90c1b3e3', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '750eac81-9752-5e10-b00a-a4a50c69d926', 'SINGKONG', 'Sayur', 'Kg', 5000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('c35889b1-1dfb-5f62-8f3e-bfe35c21c61f', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '8d6305f3-34a5-5ad7-9cba-e589bc65f6ee', 'SINGKONG PARUT', 'Sayur', 'Kg', 10000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('a99862db-38ba-5dd3-b91a-9ef6a0ea8e0b', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '1c4196a1-c6a2-52ec-b660-bd5756153df1', 'SUN KARA', 'Sayur', 'Liter', 80000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('09e95b9d-cf3e-50e2-8704-1114dc0c3cc2', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '511d3a68-9075-5c26-9fec-abcb67baa72d', 'TAHU JEPANG TOFU', 'Sayur', 'Pcs', 8000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('13714dcd-be8f-5ffb-94c5-cd5ed3311218', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'd7eb369c-e794-57db-8a15-27ba7c6a92e2', 'TAHU CINA', 'Sayur', 'Pcs', 5500, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('4322eea2-09e4-5a69-bd62-e203061d91c8', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'b31cf6e6-9324-56a8-8f07-2868bcf05d0c', 'TAHU CINA JUMBO', 'Sayur', 'Pcs', 6000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('fb81d899-2831-5384-af56-7558254a46bf', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'fd3e951b-b433-517a-8d19-f38f93270b1f', 'TAHU KUNING', 'Sayur', 'Pcs', 600, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('6e6e44e3-d677-5cb6-9307-12bdd38691bb', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'e833ec56-9ff6-50e6-a9ec-d25e69feb6da', 'TAHU PONG/GORENG', 'Sayur', 'Pcs', 550, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('781feb78-2d2b-57de-ad71-33e16b1c0aec', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'ea08f018-561f-5a77-b1ad-60474f1525aa', 'TALAS', 'Sayur', 'Kg', 30000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('721638ad-90cc-59d6-a7c6-05ca51c9b51b', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'cf8fdb3c-fee2-543a-bfa5-153d1cc3b754', 'TAPE BANDUNG', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('3ebdb8f9-b10b-50ea-86d0-5030de456da2', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'c757f6b5-75e4-54e3-a538-9d2c5af566ec', 'TAPE SINGKONG', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('b9aa4d3c-991a-5c9a-9712-5277a0ad5f6b', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '07315c3b-0394-5064-b86c-9d657cde48d5', 'TELUR ASIN', 'Sayur', 'Pcs', 5500, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('8c34c2f7-772b-525f-ad59-5bb8bdf0bc8f', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '84985b04-7f89-5f54-988e-1736e0746a67', 'TELUR AYAM', 'Sayur', 'Kg', 29000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('d8a3df2d-7bbf-5d57-a10f-9b3b14410c9d', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'dcfbaf89-1120-572c-91c5-6a7046785784', 'TELUR PUYUH', 'Sayur', 'Kg', 40000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('e754dcb5-3e56-54a7-b42c-0d7baad5c812', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '2ac0716f-e6d6-59cf-a1dc-0d984045da78', 'TEMPE DAUN', 'Sayur', 'Pack', 12000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('cc713fa3-1d08-5c28-bb27-33c7d7a376d4', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '5efbf580-beeb-5123-aca9-8edb8fac8b65', 'TEPUNG MASH POTATO', 'Sayur', 'Kg', 120000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('7485e7ff-11f8-5b03-8446-1deb8dc95f53', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '8a3728a4-28c8-561a-9900-75b03ebe42c1', 'TERASI', 'Sayur', 'Pack', 11000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('e8f3e612-6256-5c51-96ca-1172ee704d54', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'd3665b6c-86ff-5c18-8c66-9eb4d7e829d6', 'TERONG HIJAU', 'Sayur', 'Kg', 9000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('c74f112e-b676-5ac1-a015-2cd764b5f181', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '0f533e29-6219-5ed9-bd86-c1981edee111', 'TERONG UNGU', 'Sayur', 'Kg', 10000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('1f6cfd8a-a061-5890-872d-b1a2dd2f50b9', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'd5315c61-5f17-54ed-961c-481ce0063065', 'TIMUN', 'Sayur', 'Kg', 10000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('1c02830c-686b-5f24-81a3-9698cac8ad64', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '6e4ab438-939f-579c-8cac-4e018e178727', 'TIMUN JEPANG', 'Sayur', 'Kg', 14000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('70f3555b-47f7-5a8f-a73f-5fd4559c5ebd', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '7aa208d7-4004-5642-acbb-0d28540bb20e', 'TOGE', 'Sayur', 'Kg', 15000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('ff3334c8-65da-5106-b317-90d303dd1a45', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '27c6adfc-26a1-5132-a565-71f0046244a4', 'TOGE KECAMBAH', 'Sayur', 'Kg', 20000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('0a1f6823-5ca6-536b-bf03-28965fd208d0', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '1cfcca42-8e2d-5768-b490-cc900c37befa', 'TOMAT CHERRY', 'Sayur', 'Kg', 60000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('ff4912fc-e617-50b0-ab04-d99a2b524d2b', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '3dd2328e-c391-5fc7-a822-8affd1ea9dca', 'TOMAT HIJAU', 'Sayur', 'Kg', 14000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('e9df58f7-1c9e-5a80-b330-6ec93b585d76', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '99150bc4-f3de-5db3-8a0c-737a5772d88c', 'TOMAT MERAH', 'Sayur', 'Kg', 20000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('95e8f288-2db1-5887-91a1-7319156fe29e', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'e9fa9993-cb00-5116-9f29-cca4cf4874bd', 'TOMAT SAYUR', 'Sayur', 'Kg', 13000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('8c0dfa2c-d237-5325-aace-8b5f2f7a59e9', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'fdd37bce-17ba-5c6c-9562-0b6d1a2cc164', 'TONGCAI', 'Sayur', 'Pack', 12000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('576cf3e8-8ea8-539c-a715-9071a9ab15d5', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '80616b7c-7cfd-51ce-869e-d8e3af48eeab', 'TURNIP', 'Sayur', 'Kg', 15000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('2e40d22a-a2d0-5f03-83eb-10ae60782ade', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '52f898ad-d0df-5b30-92fe-c778873afab1', 'UBI CILEMBU', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('4fc7d11a-91a8-5b5e-a630-dd937c2f207c', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '2d43f063-1581-5cfa-8329-9f2a663cdd03', 'UBI MERAH', 'Sayur', 'Kg', 10000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('0e58c18c-c6ee-53b2-a850-bc57d442185f', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'acd39a69-e3e1-59ba-a753-279392698b2c', 'UBI UNGU', 'Sayur', 'Kg', 10000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('ea225376-9ac6-5605-80e7-4da410967c2b', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'a758b1e2-3697-586a-91fe-e0b5421cb1e0', 'UDANG KERING/EBI', 'Sayur', 'Kg', 18000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('3d74ea40-c3d8-57d6-bdf1-33c8c849ca04', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '87e8029b-2276-5c75-8f84-53935d26aa81', 'WORTEL BABY', 'Sayur', 'Kg', 18000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('23e8b55c-aa08-588c-b845-b49bfe792346', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '951abd1d-4618-5e09-94f1-e80b7912a272', 'WORTEL BRASTAGI', 'Sayur', 'Kg', 10000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('af13b393-ac3f-5ed3-8d44-e074b5b89e48', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '22dbb16a-12de-58f5-9ad7-2833b7b66694', 'WORTEL IMPORT', 'Sayur', 'Kg', 10000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('2bcf8641-0a6a-535e-9c3f-f5b3d668e6ff', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '34262bed-dd82-5ad9-9c5f-d47030c5269a', 'WORTEL LOKAL', 'Sayur', 'Kg', 7000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('0fb67996-d0f2-5430-a586-d7c2ef7ea564', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'e484d515-3da8-541d-8691-80c9e93d47fb', 'ZUCCHINI', 'Sayur', 'Kg', 20000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('6d7d9346-4323-5279-8864-03082f806529', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '9f531bc3-5fb1-5709-928e-a4d4020d15a8', 'ALPUKAT MENTEGA', 'Buah', 'Kg', 32000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('f151359f-0766-567f-88df-f8d8ec7a498c', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '32a63f81-5ef3-5322-befc-0a347e44e24c', 'ANGGUR HIJAU MUSCAT', 'Buah', 'Kg', 80000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('9a9ef24a-ec6e-546a-b39f-4749b493629c', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '021c19f4-4c64-51bf-a3b3-87141712865e', 'ANGGUR MERAH', 'Buah', 'Kg', 60000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('058d4709-0f24-5607-8b83-94fe20aef1fc', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'ca6fb188-5edb-5a9f-8b67-28974df36012', 'APEL FUJI', 'Buah', 'Kg', 35000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('97f65737-e785-5e66-89da-e8762d107b37', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'bbcf65d6-f349-55d2-97f2-a548fc154fcf', 'APPLE GREEN GRANNY', 'Buah', 'Kg', 43000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('798a1692-9378-5e15-84f0-b360b7d206ec', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '244eedb5-2e18-5a8d-bea0-a7be7c0451ca', 'APEL HIJAU USA', 'Buah', 'Kg', 43000, NULL, '2026-12-14T18:44:07.673633+00:00'),
  ('bee1122c-ab05-593a-835a-09bf8c9620a8', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '68093591-1679-5cfc-81d6-cd12910b0c89', 'APEL MALANG', 'Buah', 'Kg', 34000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('10c7667c-2784-5596-bbf3-c6fac62ddd81', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'c79d8f78-c56b-58f9-ad8a-ace4deefcf6b', 'APEL MERAH', 'Buah', 'Kg', 42000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('70447c49-a8db-5116-bb24-fa7240cc7bdf', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'a2cb6169-78b7-5b11-b1e1-fe26a302957c', 'APPLE RED WASHINGTON', 'Buah', 'Kg', 42000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('881e4178-cced-578d-a5c7-2430296ae2c2', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '2957daa9-9c03-5990-b535-9ab0e5140b5a', 'BELIMBING', 'Buah', 'Kg', 18000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('be60524f-fb26-51c8-9c5f-f655eccee2fc', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '6254deb4-9485-5413-8855-e793ebdedbb2', 'BENGKUANG', 'Buah', 'Kg', 20000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('aa6e3405-abbc-51ab-918b-a1c61abc03c3', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '0c3edc5d-f9cf-5bc1-837c-377e55aafe04', 'BUAH NAGA', 'Buah', 'Kg', 37000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('d72f0554-3e57-5192-b65a-ae579c6146e3', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'beb8b154-61c7-5580-8889-c31c60d9ae3a', 'DRAGON FRUIT RED', 'Buah', 'Kg', 37000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('35144c58-eb5a-5c3a-8cb3-949c27d690a9', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '310d5930-b0ad-5e48-94e1-234a79bc8389', 'GRAPE BLACK AUTUM SEEDLES', 'Buah', 'Kg', 90000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('4c43c0a1-754c-52de-846b-54297d4b50a2', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'bc3276f5-8e9e-590b-b136-a8e0d452a33c', 'GRAPE FRUIT GREEN', 'Buah', 'Kg', 80000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('f093ca23-8c85-58a2-9046-0fa22cff4dbb', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'b7c9213d-1e5d-5915-8aa5-f121f4b1ef73', 'JAMBU AIR', 'Buah', 'Kg', 25000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('6e60d69b-b7ad-58c4-b0db-57ec6b4a2501', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'f0d26767-7692-5987-9c5b-2417e6a5066b', 'JAMBU BIJI', 'Buah', 'Kg', 27000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('5daca0d7-381d-5c66-8dcf-50d9faf50b14', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'a7ed2ad0-bf7e-5133-ad92-b8d59980e0b5', 'JERUK WOKAM', 'Buah', 'Kg', 65000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('6833a7a7-06b8-5455-bf73-5ef00504c98b', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'fdce4c7f-2550-5a1b-a718-4c88802366d4', 'JERUK MANDARIN', 'Buah', 'Kg', 60000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('8d40a32c-e125-5864-8d49-7e473fadf5cd', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '834d578a-37b2-5b54-a147-7acfb4596500', 'JERUK MEDAN', 'Buah', 'Kg', 35000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('d55cd1a6-d551-57bd-8b96-cd82b8a61eee', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '038c0010-352a-5773-8562-258292a8558b', 'JERUK PERAS', 'Buah', 'Kg', 25000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('fea3483e-3ef1-53a4-9b70-d81211781fc5', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '224a516f-667d-5468-af87-0fe565aed083', 'JERUK SUNKIST', 'Buah', 'Kg', 45000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('405cf701-19d1-5353-8328-95147f2e3e50', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'd6007219-aed6-5dfe-a2c4-defa9523087e', 'KEDONDONG', 'Buah', 'Kg', 16000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('a2c48a94-f1e3-53dd-b270-8008b63306fb', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '6564c57a-46de-5d5e-bd93-8a0da5bbc6b5', 'KELAPA MUDA KUPAS', 'Buah', 'Pcs', 14000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('26c2b2cf-8e3e-52db-831b-70387c444c49', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '7f6a8a7f-456e-5d87-9045-3e56b68dba31', 'KIWI', 'Buah', 'Kg', 75000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('a1369944-407d-531c-b880-3d2dbbed08a1', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'd7edf956-0434-57b1-92fd-ee45760b707b', 'LEMON YELLOW BIG IMPORT', 'Buah', 'Kg', 48000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('c56683e5-effb-5e14-beee-cee0094e3e49', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '866bf64d-df14-54f5-88ea-c651311bada1', 'LENGKENG', 'Buah', 'Kg', 75000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('e8731304-ff75-5311-b2d9-75dd12262cc6', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '031a6f3f-c371-5590-b9c8-b80db7bec146', 'MANGGA HARUM MANIS', 'Buah', 'Kg', 32000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('876bac4d-6ad3-59bc-9566-9b04c545ab05', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '9f358c36-aa25-5f53-b4c1-9b6c4bbe19a7', 'MANGGA MUDA', 'Buah', 'Kg', 22000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('0bb5fed9-97f8-5454-b059-ef1f9300d4e7', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '5db6be53-826b-52eb-9cf1-7a9b3c041873', 'MANGGIS', 'Buah', 'Kg', 22000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('c6118725-a40d-5289-b0f9-e04bb75b1185', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'e28a6528-ab7e-523d-bb0b-299a287a3d48', 'MELON', 'Buah', 'Kg', 15000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('5d0c2d24-a980-5cc7-aa03-f3dda777a2ea', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '4dcbf4f8-ac2f-53ef-b8ce-4af0c6b13896', 'NANAS SUNPRIDE BESAR', 'Buah', 'Pcs', 30000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('f751771e-0608-5fc9-94d9-9a61c2a59095', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'bd6a1e94-ea5a-52cb-83b4-8b8b41023de4', 'NANAS SUNPRIDE SEDANG', 'Buah', 'Pcs', 25000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('d93d8445-5bb8-5a58-a386-9b3ea8a731eb', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'adb7effa-2604-5415-bcb6-762ad524dd42', 'NANGKA MATANG', 'Buah', 'Kg', 50000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('afa794a8-34f1-51b3-8d0e-ae14d81b7ea7', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'd719d17f-2bf3-5b37-98fa-959dddbe4a12', 'ORANGE SUNKIST NAVEL', 'Buah', 'Kg', 45000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('e87938a0-95ea-574f-be00-01959544fa4c', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'cc1d464c-a0e9-520c-a6b4-b8ec1a103e3e', 'PEAR', 'Buah', 'Kg', 26000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('fe001913-2371-52c5-ae27-2df86d603d7e', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '60497aa9-6a4c-5565-84a8-0a99cea3bc04', 'PEPAYA', 'Buah', 'Kg', 13000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('9b14b5a4-7074-5ea4-a058-3148b2a33101', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '58ce3994-abba-5764-989e-431f1516ba9b', 'PEPAYA CALIFORNIA', 'Buah', 'Kg', 13000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('51d8bbce-4cec-58b7-a73c-156771c6f105', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'af7cbbe5-44af-5e3b-938f-9fd037f53115', 'PINEAPPLE SUNPRIDE', 'Buah', 'Pcs', 30000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('5ced6088-284f-5bfe-a36d-f2e5b442ab14', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'ba3b9184-e27f-5f88-9f2c-85b84036cfab', 'PISANG AMBON', 'Buah', 'Sisir', 23000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('24ddf1d1-34e3-5c4b-b350-32d9933431ab', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'a10ea2a0-affb-5e60-a43c-fc890f9a60ae', 'PISANG CAVANDISH', 'Buah', 'Kg', 30000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('0ae90587-66c8-57ea-b30f-c63ac57bc5d7', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '868c6b67-93be-5c65-9298-a5dc83d099c9', 'PISANG KEPOK', 'Buah', 'Pcs', 25000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('03708197-140e-5464-b7a0-d418de783d76', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '8170c0d9-4b62-5035-a6ae-e5e2965d60e7', 'PISANG SUNPRIDE', 'Buah', 'Kg', 30000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('42f33aac-24e7-587c-94e9-62c0f8e04cbb', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '40c72e01-25a4-5fe3-ad9b-0f87788ea080', 'PISANG TANDUK', 'Buah', 'Pcs', 5000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('9ce55255-2d64-5eb7-bacd-6ade869c6c5f', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '00e00951-56a0-531f-82b1-40734316f76f', 'RAMBUTAN', 'Buah', 'Ikat', 20000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('fc66ceac-9b5d-5dd3-9dba-91d6cba6946e', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '76cec5ee-9690-517d-8d61-458023e2a2d5', 'SALAK', 'Buah', 'Kg', 14000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('65f95313-47ce-5ec5-9fa1-7671e6689e5f', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '86079894-6707-55ec-840b-88e1cc49cefc', 'SALAK PONDOH', 'Buah', 'Kg', 14000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('1fa69a1d-67ba-59f0-ad7a-e79be067c9df', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', 'b0930d14-f8f1-5148-98eb-4039180a4a38', 'SEMANGKA', 'Buah', 'Kg', 12000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('52e886e6-2918-5140-a73c-c0b8fe5e6107', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '74e4c68b-1639-5d12-8ee0-8aecbeb16f61', 'SEMANGKA KUNING', 'Buah', 'Kg', 13000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('deaafc60-6108-5ddc-b0e3-9953aad3f044', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '46fda1ff-d8ce-5805-b41f-2c8265502578', 'STRAWBERRY', 'Buah', 'Kg', 60000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('44f33d8e-ce06-5792-b367-f5d324c0cb6f', 'e6867893-dee4-5a01-99aa-24f8b0e4ff54', 'ROYAL SAFARI GARDEN', '2f16a190-0600-5bb6-8dc2-dc3edbf08efe', 'WATER MELON RED SEEDLESS', 'Buah', 'Kg', 12000, NULL, '2026-12-14T18:44:07.85699+00:00'),
  ('2cb4383e-c4d0-59a5-9e84-dd53d81afdfe', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '00666a35-10b2-588b-9f82-082f79358711', 'BABY KOL', 'Sayur', 'Kg', 18000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('cf446885-84c7-5638-be8b-5d1f9113ee21', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'bf3a2687-910d-5e36-8cd9-5d591949e838', 'BAWANG BOMBAY MERAH', 'Sayur', 'Kg', 97000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('a312b108-00b5-504a-ae68-4102ed801778', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '42676895-c34d-5dc4-a361-93df07796c22', 'BAWANG BOMBAY PUTIH', 'Sayur', 'Kg', 43000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('3a752bf5-5a3c-53aa-8c08-f39aa34a1097', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'ec25f037-a6a5-5bdd-97a6-ecc41b732277', 'BAWANG GORENG', 'Sayur', 'Kg', 104000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('8932655d-f24f-5203-91e2-344b263b6c2e', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '9189516c-2655-5289-be73-24666e187395', 'BAWANG MERAH IRIS', 'Sayur', 'Kg', 65000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('52e762e5-4fa7-5e4b-8dae-57b032c80ebe', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '4ea94a46-deea-5659-9ef5-548598b457cc', 'BAWANG MERAH KUPAS', 'Sayur', 'Kg', 62000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('684fbae8-6117-5641-89fc-f4fb23f1c312', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'b3f2d717-5ee5-5144-9c04-7d9b209c9ca8', 'BAWANG PUTIH IRIS', 'Sayur', 'Kg', 50000, NULL, '2026-12-14T18:44:06.853785+00:00'),
  ('c6109d9c-71fd-53cc-9245-a6df1df55d91', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '2e14fe82-e08a-5b79-9ed9-840019b551bb', 'BAWANG PUTIH KUPAS', 'Sayur', 'Kg', 46000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('6db0480a-631d-5968-907c-93aa4ac81dd9', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'bb37e02b-95f3-503d-a2f0-53012469ab70', 'BAYAM', 'Sayur', 'Kg', 14000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('2c91a735-b211-5ed4-8437-786d951d80f6', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'd843c5ea-b5bc-5a3c-83f1-639d1f57d4df', 'BELIMBING WULUH', 'Sayur', 'Kg', 28000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('d41318e9-8016-5b53-844a-db097afd33eb', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'a5e706f1-a5d4-58e4-8c94-acba2de6fda3', 'BIJI PALA', 'Sayur', 'Kg', 180000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('a5648f00-0a6e-542e-9b86-09e1d2de9134', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'df34a1b4-35f2-5b9b-b1c9-42413eb7b450', 'BROKOLI', 'Sayur', 'Kg', 40000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('dbb99372-b3b2-5688-b5db-d4606cd1d14b', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '8c583fc8-f39a-5cf6-8bda-bbcff2bf16fc', 'BROKOLI BATANG 2 JARI', 'Sayur', 'Kg', 35000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('93d234a8-976f-545c-9aba-4ca2c5a9c18a', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '37a3efcb-6699-5aae-88e8-6a933a1ef49b', 'MELINJO', 'Sayur', 'Kg', 20000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('deafddb9-3046-5ec0-849f-ceee3396af2c', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '38550116-b887-53fc-bc26-2f15ca16b1e6', 'BUMBU KARE MALABAR', 'Sayur', 'Pack', 110000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('9c8d2981-807d-5a2e-bd42-5d5ce30d5376', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'da5c0cec-110b-5233-9e18-964589bce0b3', 'BUMBU RENDANG', 'Sayur', 'Kg', 25000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('9c24526b-ad5b-5d69-9e34-ceef2521e9ff', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '6183bed3-5a27-5551-9821-a39b28e725df', 'BUNCIS', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('18281177-7d08-52c2-bed5-5b798e165bb4', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '61b887c0-a8b7-57f7-9a9c-b90df0fe41c6', 'BUNCIS BABY', 'Sayur', 'Kg', 20000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('afff88ba-eeb3-5851-aa06-5c961724e846', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '179c64fa-46c7-5788-a2c0-31a0ee0140c8', 'BUNGA BAWANG', 'Sayur', 'Kg', 0, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('97edc46b-0ba1-5fd9-b6da-0683d1358234', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '2bef4697-fe3b-5dea-847f-79015b97f489', 'BUNGA SEDAP MALAM', 'Sayur', 'Kg', 150000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('42885f83-17f0-5c22-831f-9d3a08128d19', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'b101ba4f-3873-5d89-b80c-352c9b427075', 'CECIWIS', 'Sayur', 'Kg', 18000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('8894b7ea-03a0-5e5c-81c4-0c46d7515dc5', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'b60966e0-347c-5159-8b44-0e1a7c2ee16e', 'CELLERY STICK', 'Sayur', 'Kg', 58000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('ec93a3cf-71e4-5f10-8b51-a38b2473c65a', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'c3ee91f1-22f7-56e4-a726-b306e60f2169', 'CABE HIJAU KERITING', 'Sayur', 'Kg', 28000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('b454d895-111a-52c1-9609-49a8f49dea28', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'f5c871cb-11ec-59c7-bab6-4cb8865fa4fb', 'CABE HIJAU BESAR', 'Sayur', 'Kg', 30000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('7b382719-9877-5fbf-aa8c-4a9ac27123f8', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'c20db035-0bb8-5935-83d7-efdb9fd0236a', 'CABE MERAH BESAR', 'Sayur', 'Kg', 57000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('4b30c160-5644-5320-9dd6-6b21d6bdd91c', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'c34addc5-ee5f-5a74-8a04-34569fc4c7f9', 'CABE MERAH KERING', 'Sayur', 'Kg', 92000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('10dd477e-f2b4-555d-b136-faf8c326e31f', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '1915b922-16ae-5b3f-bea9-3e87966f9ca1', 'CABE MERAH KERITING', 'Sayur', 'Kg', 45000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('f71afb7c-03e7-5adc-8a68-736c716b3d7f', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '5c93bad7-b568-513e-a8d5-e1404c455e59', 'CABE RAWIT HIJAU', 'Sayur', 'Kg', 50000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('100149ed-660b-5a4c-b251-fab1771bc99c', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'c4ae117d-ea1c-57b3-9f44-f76ea690b2a2', 'CABE RAWIT MERAH', 'Sayur', 'Kg', 65000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('0114879b-c2a9-5be0-bb96-03dbc6f0e913', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'e9b8bf51-172a-5fce-83fd-0ea4cee5621c', 'CABE GENDOT MERAH', 'Sayur', 'Kg', 90000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('48b546b0-72bb-59b9-b1a2-0180beb75042', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '24d63658-cf93-51ef-bd50-2433a86786f0', 'CABE GENDOT HIJAU', 'Sayur', 'Kg', 80000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('7b11c094-148f-5e85-9378-89783e006a7b', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '60d3012e-e431-5db3-9a92-603d8aad2e1d', 'CAESIM / SAWI HIJAU', 'Sayur', 'Kg', 9000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('d351d545-f8eb-53fd-b08c-76b2b8cb89eb', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '528ae45d-3694-58df-a046-196592537354', 'CENDOL', 'Sayur', 'Kg', 30000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('cea597d2-6dc6-5865-964e-aee510e01fb1', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '66579c63-25a7-5f2e-9cdf-2da83dd241ec', 'CENGKEH', 'Sayur', 'Kg', 170000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('c4b38ff4-2cfd-5411-b12c-05e47fc2dd1e', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'd1449649-b8a5-5147-b15f-e2d1f60d4151', 'CIRENG', 'Sayur', 'Pack', 5500, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('fcbd6c0f-9fc5-52f5-a920-88484c2c27f6', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'b7ae7b75-41b3-508e-b55e-740acec064d6', 'CINGCAU', 'Sayur', 'Kg', 10000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('f8196d6b-5305-526b-a573-6f5ef17b0faa', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '21bd985f-7697-565b-a7a4-056a30db362f', 'DAUN BASIL FRESH', 'Sayur', 'Kg', 120000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('663ae43f-3236-5534-a1de-ecb2743d19f3', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '97c3088d-c222-5a55-9f34-819231e98254', 'DAUN BAWANG', 'Sayur', 'Kg', 18000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('501be197-b41b-593e-b601-a98000844bfb', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '705a9d25-ce50-5894-bf04-ddb2ff997453', 'DAUN JERUK', 'Sayur', 'Kg', 50000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('def4ec2b-717a-56c1-a31e-71be00c7cced', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '8a9c12b4-3685-5364-b495-b14550dd75e1', 'DAUN JERUK PURUT', 'Sayur', 'Kg', 38000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('cbf2e884-da76-5926-89bb-0fc31e183e03', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '303fd14b-62df-50d2-a374-1f9200f62fbc', 'DAUN KEMANGI', 'Sayur', 'Kg', 30000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('c3c877cf-7b73-5bf0-883d-1e24d8c7833a', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'b2c78984-5878-57e3-9615-46f62647c2b4', 'DAUN KETUMBAR', 'Sayur', 'Kg', 95000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('4def201b-cff3-5104-a9f8-aa6d669f3850', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '69571bab-de20-580e-8f2d-932dc6c1b355', 'DAUN KUCAI', 'Sayur', 'Kg', 25000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('b881461f-871b-5f0a-ac38-29d47b5edd3a', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'ae7c11c5-2f52-530b-abb0-0c185dcdc366', 'DAUN PANDAN', 'Sayur', 'Kg', 30000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('5f4e2902-6f5b-5667-87be-1de43d4890dd', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'a094e7b3-beac-5592-a765-87cc6744e2bc', 'DAUN PARSLEY', 'Sayur', 'Kg', 120000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('d11b7fb9-7b0e-5aaf-90e4-562f5ea4d7ff', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'c94a784b-d28b-5dce-ada6-a5e870421277', 'DAUN PERILA', 'Sayur', 'Kg', 150000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('c582726c-84e1-5d7d-a927-a57e10dc990e', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '6e3fc77e-3f92-5dcd-be7a-06e5c448154f', 'DAUN PISANG', 'Sayur', 'Kg', 13000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('6b946943-6dfc-5a22-82bd-564093144db6', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'a0ce3527-3a83-575f-84d1-e021c24aa567', 'DAUN SALAM', 'Sayur', 'Kg', 25000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('f207211b-e8ac-5c7b-af16-002b53927af9', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'f9216aee-bac8-5d32-9fc0-6b556fc7a2d7', 'DAUN SELEDRI', 'Sayur', 'Kg', 35000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('2167f376-d35f-5940-86b7-69550a7ee8ba', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '3816c3aa-bed4-5830-a49e-faaae68d410b', 'DAUN SINGKONG', 'Sayur', 'Kg', 14000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('b814bbbc-39b1-55d1-9039-ea781a684a05', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'be40bc2e-4752-5e5d-8478-35ddaf3104a8', 'DAUN TANGKIL', 'Sayur', 'Kg', 25000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('e83b0061-87ed-51b3-996c-37f1c6a0b6ac', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'bb8712e9-8ccb-5fa1-9d17-c8e5b2e7e90d', 'EDAMAME FROZEN', 'Sayur', 'Pack', 35000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('284a8b31-a8ec-5a9e-8774-b456558c9ec8', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'dfc064c4-511d-54ab-97b8-f679d41c4796', 'HORENSO', 'Sayur', 'Kg', 30000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('1142015b-fc9f-52fd-9e27-8c463ab09ab5', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'a0b04d27-d2d2-5537-8bbd-ca29f464f5f6', 'IKAN ASIN JAMBAL', 'Sayur', 'Kg', 150000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('af4a55f8-c273-598e-aa2f-a4df79fe83dc', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'fdc4e5c6-8c93-577d-aa06-46225155a493', 'IKAN TERI MEDAN', 'Sayur', 'Kg', 125000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('64c7ff6a-54e2-5228-ade4-937fe66f5fbb', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'd3fc6048-b850-53e1-bbdb-7d11806989db', 'JAGUNG ACAR', 'Sayur', 'Kg', 25000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('5508e0c5-1885-5892-86f0-86b2bbc806a4', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '7492618f-2892-58cf-ae61-b1fcaa402907', 'JAGUNG MANIS KUPAS', 'Sayur', 'Kg', 13000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('2cf39be9-8e6a-5ca0-af57-c097e9494d1a', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '90c5fccd-60c2-5b43-8ba5-fd050bc37d3e', 'JAGUNG MANIS KULIT', 'Sayur', 'Kg', 11000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('ca42a53a-e8fb-52d7-8b46-ef438722370e', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '8d209b20-9765-5b6a-85b2-b1dc898bbba1', 'JAGUNG SEMI KUPAS', 'Sayur', 'Kg', 25000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('031ceabf-d8d8-5254-9696-288438d9826d', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '44979312-c102-5930-a707-0bfa2b74fe63', 'JAHE KUPAS', 'Sayur', 'Kg', 26000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('fca4c4a1-0308-5aba-b77b-997c50ed3585', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '81628ab9-4394-519a-9168-441941efaf6c', 'JAHE MERAH', 'Sayur', 'Kg', 40000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('a943227d-c9c6-5a25-884c-35090b052d9b', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'a682f064-f100-5a06-aadf-9c6dad0938a4', 'JAMUR CHAMPIGNON', 'Sayur', 'Kg', 46000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('94a82b05-39b3-59b8-9ee8-1f17b4ffb23a', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'd8eee426-3519-5ba7-afb2-609e5152a035', 'JAMUR ENOKI 100GR', 'Sayur', 'Pack', 5500, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('0d6fb935-a03a-56be-bee9-94e0b571e3f1', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '201abba5-eec6-533d-97ae-ceceb01726f0', 'JAMUR KUPING', 'Sayur', 'Kg', 22000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('db3e1a75-26f4-56c5-b085-2306474f6499', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'b6f40eb4-eed4-5b72-a6b8-eedee16c5ad0', 'JAMUR KUPING KERING', 'Sayur', 'Kg', 140000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('9bbf023a-074d-5e69-b674-2e0b4789f423', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '1b7c2a0c-0f57-5761-bec4-2b7c679b04d8', 'JAMUR MERANG', 'Sayur', 'Kg', 50000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('1292b32e-dacf-516a-9944-7cec91bbac89', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '346dcd92-d81c-5277-89ac-f605dc72e1ec', 'JAMUR SHIMEJI', 'Sayur', 'Kg', 15000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('cfbae16f-e7c9-5253-b25a-aa809efe6bfb', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'dcd76286-5d9f-5516-86dd-9f66ecfee1fe', 'JAMUR SHITAKE', 'Sayur', 'Kg', 285000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('3766cb5f-b0a4-550e-982c-a54b816e12ad', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '849acb63-0c2c-52e5-a967-c7d1ac173f99', 'JAMUR TIRAM', 'Sayur', 'Kg', 25000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('c8035fb7-3409-5951-81f6-ba72626219b3', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '3eefe6c9-dfe6-5268-9bf3-79062eff6dab', 'JERUK LIMO', 'Sayur', 'Kg', 33000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('4274a62e-f4e2-5f6e-85af-59a87ce7f8b8', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '1c186c13-cdb2-5f6d-8d3a-1ea30b91e27d', 'JERUK NIPIS', 'Sayur', 'Kg', 19000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('58b09353-d45a-5f27-b8d4-b32279b5e477', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '2993c321-f5ec-5ccd-bddc-5a2f468b9967', 'JINTEN BUBUK', 'Sayur', 'Kg', 25000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('112cbf99-76da-5098-bec2-ac23ccac3a94', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'a1f94445-7478-5207-8dd0-901a82846e1f', 'JINTEN UTUH', 'Sayur', 'Kg', 90000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('1a91c3f3-8d50-52cd-bb05-e4825f4a7b96', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '36e5db09-753a-5b78-8ade-10b0394708ad', 'KACANG BANDUNG', 'Sayur', 'Kg', 50000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('ba637e4d-351f-52cd-a8bb-5a18a2e36a45', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '13a722f4-a46d-54a4-8be3-eb77bb3d65a1', 'KACANG BOGOR', 'Sayur', 'Kg', 30000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('a7e4b026-b3b6-5567-a795-cc00752ab36d', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '1156807f-b540-5593-9639-c444b9f5dfca', 'KACANG KEDELAI 500G FROZEN', 'Sayur', 'Pack', 35000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('e133e26f-07c3-583e-a24c-0773f5e8f904', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '2c37b301-f193-5c19-9616-8f5ea023a028', 'KACANG KEDELAI KG', 'Sayur', 'Kg', 15000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('31f0bf48-d1ec-5d98-8a83-7ec5f396efcd', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '24d2d2c1-4117-55bb-a4e3-2357887ce5ca', 'KACANG HIJAU', 'Sayur', 'Kg', 28000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('c77cc80b-2dec-55fe-b624-83c9f5840824', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '8786ded7-966f-592e-8e2b-af04b4a2020e', 'KACANG MERAH KALENG', 'Sayur', 'Kg', 40000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('2dd739df-ae6f-5ec5-bba2-3d432058739d', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '3da4a972-d5c8-5933-8996-b47a3c17e486', 'KACANG PANJANG', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('6d396e73-c19c-525d-87e3-fe3d70208aeb', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '0799b4a4-dd79-5eec-9407-68d378dd0c21', 'KACANG POLONG', 'Sayur', 'Kg', 45000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('acadede0-b516-56f4-a79b-b70ec89a3a54', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '960ae9f5-b5ed-5925-a8f7-cb983c75176e', 'KACANG TANAH', 'Sayur', 'Kg', 30000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('11601a17-744d-5329-b5e7-e6d253b7f055', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '2ad9c487-6aa2-58f4-aa0b-3514c97718c0', 'KACANG TANAH REBUS KULIT', 'Sayur', 'Kg', 23000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('81fb9700-68b5-5ee0-b4b7-a5f102e22e61', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '49784505-bb4f-548f-9d83-d253acc63596', 'KACANG TELUR', 'Sayur', 'Kg', 52000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('31aaab10-8a34-5cf1-8c87-2fe5f21c32c4', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'fbf78acb-4dd4-57e3-93f4-57c85989be0c', 'KAILAN', 'Sayur', 'Kg', 18000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('ecf93b70-a346-53cf-bcf8-326e3178dde7', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '80d9cda6-e1ba-5bc8-a492-7d0eab63c381', 'KAILAN BABY', 'Sayur', 'Kg', 20000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('7bb4a166-0ba0-5784-913a-6f0d2386a067', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'a49c83ba-61dc-5a58-a216-5666da06fe6b', 'KANGKUNG', 'Sayur', 'Kg', 13000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('8ee49eb1-90f1-5826-a7af-574019a46794', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '82207ba5-23b3-5e6e-852a-b12b3dfcc473', 'KAPULAGA', 'Sayur', 'Kg', 170000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('b8a37b41-bde4-5cab-a0f1-3f1a608923f7', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '2bc107ae-ed20-5ff0-b179-81029462e222', 'KAYU MANIS', 'Sayur', 'Kg', 110000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('e65a927a-fa7b-5452-a5bd-541a96b24dde', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '19c8b8c7-2021-5460-9ed6-09883740e239', 'KELAPA PARUT', 'Sayur', 'Kg', 40000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('5f5eee8a-3484-5e99-8915-d40b5dd07334', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'cfc95a4b-530f-52ee-9e9b-946f747e811f', 'KEMBANG KOL', 'Sayur', 'Kg', 30000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('344ff820-8758-59a0-aa0a-5152fb69d2c9', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '2ddd3bf3-c31b-5ecd-af43-44a99e42f218', 'KEMIRI BULAT', 'Sayur', 'Kg', 60000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('0b81bd90-cbd8-51b7-892b-c2dba9d190b9', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '810c96b3-cc4e-54e1-aa02-750ab47f2014', 'KENCUR', 'Sayur', 'Kg', 40000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('79b567f0-3a7f-5429-8158-c0c10419ac61', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'bfc52f50-7b63-5d39-af1a-9322656cf073', 'KENTANG BESAR', 'Sayur', 'Kg', 20000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('2483d90a-8895-52f4-abdc-a49dd40e4fa9', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'f88014a9-c915-5a0e-a1a9-4aab9e96e4c1', 'KERUPUK KULIT', 'Sayur', 'Kg', 165000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('d7eb0695-17f3-5aae-a6ed-207ba64b0106', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'db129cc2-d9cd-505a-9cf6-78f5de2439fc', 'KERUPUK TEMPE', 'Sayur', 'Kg', 66000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('a0ac56d0-abd9-5dbe-82e8-d61101c77f18', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '14680669-67be-58a0-9ffd-86f937073408', 'KETUMBAR BIJI', 'Sayur', 'Kg', 28000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('45fdf105-ee82-5ae3-b8ac-3a402fd203ea', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '594a4b47-9cbc-530c-a0cf-babdbf251595', 'KETUMBAR BUBUK', 'Sayur', 'Kg', 75000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('d606f99d-bde0-59af-bcef-25e354b5e2f0', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '3ebd6657-5e27-5dd4-8681-28e22fb0b0bf', 'KISMIS SUN MAID', 'Sayur', 'Kg', 87000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('dfa8bde0-13e9-5d9f-b491-2f772bdd7389', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'f6b9fd39-3bb2-59bc-8ed4-adee7cf1a0f7', 'KLUWEK', 'Sayur', 'Kg', 45000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('e2f2ff9a-b883-5128-8547-0d3e3350b408', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '13d48662-88a6-58a9-bd7f-e09368ee6a35', 'KOL PUTIH', 'Sayur', 'Kg', 9000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('c634f91f-789b-5b75-9b3c-18ee531f5c27', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '7ff6fef8-e005-546f-8aa2-d2a514a03350', 'KOL MERAH', 'Sayur', 'Kg', 50000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('3ac60187-8177-589c-929d-824f530a40bd', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '0be81378-bc57-5427-b941-8949667fce76', 'KULIT PANGSIT KOTAK', 'Sayur', 'Pack', 12000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('370de2ef-05d8-54a2-8855-1d9dd587c2b5', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'e7098827-cd10-548a-add4-47ea583ed730', 'KULIT SPRING ROLL FINNA', 'Sayur', 'Pack', 25000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('d22bed40-f14e-5ca4-bcc7-45ab4721d47b', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '60fd9b8f-c057-5f63-950c-4940f6c68273', 'KUNYIT', 'Sayur', 'Kg', 15000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('184a5571-8af3-500d-a934-e61b5778c602', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '2baf691f-3c2e-5bef-8426-9919d60706b6', 'KUNYIT BUBUK', 'Sayur', 'Kg', 40000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('d12fd49c-2f2c-5e19-aa01-f52a61cd46db', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'c2b62e97-01d9-5a52-916f-c68d8bff25f8', 'KWETIAW 250GR', 'Sayur', 'Pack', 7000, NULL, '2026-12-14T18:44:07.075127+00:00'),
  ('722d8b8f-c387-5108-b383-2b987a7f16cb', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '8f9000ec-616b-59b4-a70a-dcc030321219', 'LABU SIAM', 'Sayur', 'Kg', 8000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('83a7dc70-2217-52f9-92ad-8c36722f1088', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '1b180f6b-f533-5a60-92a0-b02b6590887f', 'LADA BIJI HITAM', 'Sayur', 'Kg', 175000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('51083241-97ec-5a3e-b44e-7d9993ae89fe', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'bd9ffd29-131c-5876-873b-43a5e7058abe', 'LEMON BIG IMPORT', 'Sayur', 'Kg', 65000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('d80a9ed7-1b58-57c1-b01d-fe6daf9197af', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '4f8d1c77-783d-5ac6-9114-19f4710742d1', 'LEMON KUNING LOKAL', 'Sayur', 'Kg', 27000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('61bcf32f-d027-5d80-9302-6ae32339b29b', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'f96b8196-4b30-5c6d-81e8-72577041b337', 'LENGKUAS', 'Sayur', 'Kg', 14000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('9a00a91b-7c41-573c-b30d-6baf868b4134', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'b3fdc8b2-f760-5eca-834c-02ba040b5b9c', 'LETTUCE CURLY', 'Sayur', 'Kg', 20000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('9193847f-817e-575b-a56a-1201b9759a63', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '2d32f585-183f-51a6-b7ea-5b4a191785e3', 'LETTUCE ICEBERG', 'Sayur', 'Kg', 45000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('28cd7320-2cda-527d-b736-7a87e58aeb6a', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '0fa9ad15-d008-5025-8e26-16a5d1c9e0cc', 'LETTUCE LOLOROSA', 'Sayur', 'Kg', 65000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('c2673821-623e-508c-bbc8-0f345b45dec7', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'eeb0a2ef-d717-57c9-8c1d-df72ad0f75d0', 'LETTUCE ROMAINE', 'Sayur', 'Kg', 45000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('41b91096-f667-5f0c-ae78-d27e953656ba', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'c82042e5-1f7d-5d1d-9aa7-dfc961776266', 'LOBAK PUTIH', 'Sayur', 'Kg', 15000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('fb219695-1145-56ba-8a02-6dfaefe0bd58', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '12a3bdcc-1dee-5fd0-8911-3ef264d7e62d', 'LOBAK MERAH', 'Sayur', 'Kg', 60000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('dfaaeb5a-5b93-5d33-b91b-ed14c53238c3', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '43afd93e-d316-52c6-bb42-063e2d1cb080', 'LONTONG MATANG', 'Sayur', 'Kg', 3000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('e3c41434-c8fc-5084-aa91-da380740ba4d', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'b50feaac-2a5c-5406-8482-262da80a38ee', 'NANGKA MUDA', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('5a5b1dd6-ef83-5608-84a2-cb7efc2fe537', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'd9834699-117d-53b8-8586-c10f4d62aa35', 'ONCOM MERAH', 'Sayur', 'Pack', 2000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('97759139-a775-5b7b-9f69-7e397cd9e0ae', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '11177dd4-78a2-565e-828d-3c639a3c1574', 'OYONG', 'Sayur', 'Kg', 14000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('a0458607-5909-57c1-a906-a219b0f600d2', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'e57644ec-591e-5abe-9d7f-a5f4e68b44d4', 'PAKCOY', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('25ed2f64-b755-5754-9b90-dc74dc20bba3', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'eaae0ae1-b3ed-5d79-aa98-d0266fd6bb14', 'PAKCOY BABY', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('2b36cbdb-e1c3-5003-aa16-78c84081417d', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'b967f301-b918-59a4-933d-4c0825a4a231', 'PAPRIKA HIJAU', 'Sayur', 'Kg', 95000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('940e08dc-b7f9-5207-be48-f7b62d10b38e', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '0cea1777-9bd3-5de8-a1c2-e3c41cfe9005', 'PAPRIKA MERAH', 'Sayur', 'Kg', 135000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('15a8cbfe-b164-5c00-8e6a-341205f97243', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '796d4288-21b1-548b-a718-a7b639a19ad0', 'PARE', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('123ec181-6fc1-5029-83f3-36681344ceba', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'ef095720-7178-59ac-b257-a2f44c94c9af', 'PARSELEY', 'Sayur', 'Kg', 95000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('a45a629e-9d46-5d8f-92cb-54845aa50f31', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '5a6350ac-33c3-57ee-b3a1-aa4f1c2aa3c0', 'PUMAK', 'Sayur', 'Kg', 14000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('f3cff833-7bd6-541c-bb34-fcb7c1d8e244', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '5dba126a-f8ce-5283-97dd-ccb80f7088fe', 'ROSEMARRY FRESH', 'Sayur', 'Kg', 135000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('e4e49edf-ca86-5a55-b064-c21557c28d85', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '0090180f-7c8d-5226-9f9f-5984b5d40043', 'ROSEMARRY 50 GR', 'Sayur', 'Pack', 30000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('dcbbd0c8-065a-56f8-93e4-575adcb56572', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '0547aeb0-865c-5d7a-a072-8d64f53741ae', 'SAWI PUTIH', 'Sayur', 'Kg', 9000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('0f827be5-a8b0-5afd-868a-1ffaf199fa3f', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '063c9355-495c-598c-ad27-c2364643564b', 'SELADA AIR', 'Sayur', 'Kg', 25000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('4da94ef7-1e84-56d7-a9cb-a979ac334f14', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'b9f96a66-d198-5193-b35d-b4ac72afaa3c', 'SELEDRI LOKAL', 'Sayur', 'Kg', 35000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('a40351b8-66e8-5381-b673-95267f1844f3', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '43317722-adda-53b9-8070-f0a2e6408283', 'SEREH', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('b1d0bd4b-247f-5a61-89cd-71f9862ed3e8', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '750eac81-9752-5e10-b00a-a4a50c69d926', 'SINGKONG', 'Sayur', 'Kg', 5000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('0e57ebfe-73f1-518e-8e21-6c09b5afe54c', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '8d6305f3-34a5-5ad7-9cba-e589bc65f6ee', 'SINGKONG PARUT', 'Sayur', 'Kg', 10000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('f8cb089a-5624-5311-87f8-f070b8d2078e', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '1c4196a1-c6a2-52ec-b660-bd5756153df1', 'SUN KARA', 'Sayur', 'Liter', 80000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('ce3357c5-73a5-597c-b7b4-8b9537035bf4', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '511d3a68-9075-5c26-9fec-abcb67baa72d', 'TAHU JEPANG TOFU', 'Sayur', 'Pcs', 8000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('d5b36401-4852-5148-a608-4f9981dea018', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'd7eb369c-e794-57db-8a15-27ba7c6a92e2', 'TAHU CINA', 'Sayur', 'Pcs', 5500, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('072301a7-a03b-5753-82e2-c1012368f530', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'b31cf6e6-9324-56a8-8f07-2868bcf05d0c', 'TAHU CINA JUMBO', 'Sayur', 'Pcs', 6000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('597915cc-faaa-581b-ab4a-b7f6de60daaf', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'fd3e951b-b433-517a-8d19-f38f93270b1f', 'TAHU KUNING', 'Sayur', 'Pcs', 600, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('8035fcd7-9bf1-5b32-8c3f-f44675e6b6ab', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '29f8ed93-5f60-59e1-abc1-c72a1a755631', 'TAHU PONG', 'Sayur', 'Pcs', 550, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('ab5fb800-62fc-5a33-92b2-6dabc6045ca3', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'ea08f018-561f-5a77-b1ad-60474f1525aa', 'TALAS', 'Sayur', 'Kg', 30000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('67d64164-fd0f-56b6-b320-f5c7dceb1114', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'cf8fdb3c-fee2-543a-bfa5-153d1cc3b754', 'TAPE BANDUNG', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('ff999ed7-42b6-5049-b2a8-054df418fb11', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'c757f6b5-75e4-54e3-a538-9d2c5af566ec', 'TAPE SINGKONG', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('c9d3b21f-7116-5359-8759-d1987ce43800', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '07315c3b-0394-5064-b86c-9d657cde48d5', 'TELUR ASIN', 'Sayur', 'Pcs', 5500, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('0935731c-86be-591d-b678-03d124af9d47', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '84985b04-7f89-5f54-988e-1736e0746a67', 'TELUR AYAM', 'Sayur', 'Kg', 29000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('0c38763a-16d5-5b4d-9cff-471160bbe139', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'dcfbaf89-1120-572c-91c5-6a7046785784', 'TELUR PUYUH', 'Sayur', 'Kg', 40000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('2a6e39aa-ff4e-5362-ae7a-ac48789d6ebf', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '96368cfd-b124-5b82-ad22-3d51f826676b', 'TEMPE', 'Sayur', 'Pack', 9000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('5027e0b7-2ede-5013-9308-56d9447b2e1a', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '2ac0716f-e6d6-59cf-a1dc-0d984045da78', 'TEMPE DAUN', 'Sayur', 'Pack', 12000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('5052eed6-efba-54e0-ab45-c67dad11afcf', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '5efbf580-beeb-5123-aca9-8edb8fac8b65', 'TEPUNG MASH POTATO', 'Sayur', 'Kg', 120000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('7c16ca36-784f-5f29-8c2d-4cd6e77e2c8f', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '8a3728a4-28c8-561a-9900-75b03ebe42c1', 'TERASI', 'Sayur', 'Pack', 11000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('19d6896f-7b05-5c74-ae1d-c2806d9bf5f2', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'd3665b6c-86ff-5c18-8c66-9eb4d7e829d6', 'TERONG HIJAU', 'Sayur', 'Kg', 9000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('5b3ab01a-5b58-5ae1-b010-be9671c18813', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '0f533e29-6219-5ed9-bd86-c1981edee111', 'TERONG UNGU', 'Sayur', 'Kg', 10000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('e8990729-46cc-55fd-8dd1-f3ed3ed20670', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'd5315c61-5f17-54ed-961c-481ce0063065', 'TIMUN', 'Sayur', 'Kg', 10000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('a09a18a9-ef42-5377-be22-2f2016903af3', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '6e4ab438-939f-579c-8cac-4e018e178727', 'TIMUN JEPANG', 'Sayur', 'Kg', 14000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('7011004d-524e-5a80-82fc-b5ad14380948', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '7aa208d7-4004-5642-acbb-0d28540bb20e', 'TOGE', 'Sayur', 'Kg', 15000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('db5767e0-65e9-54e1-8aad-b8d1ea8570da', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '430c8a6b-3505-5c0a-a967-e533f6d07e51', 'TOGE BANGKOK', 'Sayur', 'Kg', 13000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('bef1ee78-0aee-5ac1-8fd4-5aa56d2f2df4', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '27c6adfc-26a1-5132-a565-71f0046244a4', 'TOGE KECAMBAH', 'Sayur', 'Kg', 20000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('8cd560b5-4303-52ad-a07b-10141e098c84', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '1cfcca42-8e2d-5768-b490-cc900c37befa', 'TOMAT CHERRY', 'Sayur', 'Kg', 60000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('2805e536-2108-5153-b4b7-e418329b034b', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '3dd2328e-c391-5fc7-a822-8affd1ea9dca', 'TOMAT HIJAU', 'Sayur', 'Kg', 14000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('6b53079e-1433-5668-a6c7-a1208562ab3d', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '99150bc4-f3de-5db3-8a0c-737a5772d88c', 'TOMAT MERAH', 'Sayur', 'Kg', 20000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('64187794-e1de-5de6-9bca-1eb1c32f8c72', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'e9fa9993-cb00-5116-9f29-cca4cf4874bd', 'TOMAT SAYUR', 'Sayur', 'Kg', 13000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('082111d6-d716-54ee-a0ad-9f41b34137cd', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'fdd37bce-17ba-5c6c-9562-0b6d1a2cc164', 'TONGCAI', 'Sayur', 'Pack', 12000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('605562b6-cb2e-5e01-b9d3-ee48715c7235', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '80616b7c-7cfd-51ce-869e-d8e3af48eeab', 'TURNIP', 'Sayur', 'Kg', 15000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('572de230-e92a-5680-961f-b39de15429b7', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '52f898ad-d0df-5b30-92fe-c778873afab1', 'UBI CILEMBU', 'Sayur', 'Kg', 12000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('a7e11114-461f-51e7-a5fa-cd5beafcb9e0', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '2d43f063-1581-5cfa-8329-9f2a663cdd03', 'UBI MERAH', 'Sayur', 'Kg', 10000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('3ef6ea5c-cab1-59b7-a16c-27ccc0245141', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'acd39a69-e3e1-59ba-a753-279392698b2c', 'UBI UNGU', 'Sayur', 'Kg', 10000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('fa8d82a7-bc85-5769-9485-b1845854659e', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'a758b1e2-3697-586a-91fe-e0b5421cb1e0', 'UDANG KERING/EBI', 'Sayur', 'Kg', 18000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('1413336c-4d89-5cc7-87fe-188714235035', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '87e8029b-2276-5c75-8f84-53935d26aa81', 'WORTEL BABY', 'Sayur', 'Kg', 18000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('b06a8bcd-2cb7-5b79-8e9c-d0ff6fe2729f', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '951abd1d-4618-5e09-94f1-e80b7912a272', 'WORTEL BRASTAGI', 'Sayur', 'Kg', 10000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('fe7a5da7-57cf-574d-8e11-f85c5cb59d75', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '22dbb16a-12de-58f5-9ad7-2833b7b66694', 'WORTEL IMPORT', 'Sayur', 'Kg', 10000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('ef393deb-f35a-53b9-8315-46126b09a92e', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '34262bed-dd82-5ad9-9c5f-d47030c5269a', 'WORTEL LOKAL', 'Sayur', 'Kg', 70000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('25b43557-3c24-5f9c-a446-aedcc4785cba', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'e484d515-3da8-541d-8691-80c9e93d47fb', 'ZUCCHINI', 'Sayur', 'Kg', 20000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('097e2f19-b083-54f7-a247-05c9575fe69a', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '9f531bc3-5fb1-5709-928e-a4d4020d15a8', 'ALPUKAT MENTEGA', 'Buah', 'Kg', 32000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('0183f39d-78c8-5870-91e6-974c5fba66b4', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '32a63f81-5ef3-5322-befc-0a347e44e24c', 'ANGGUR HIJAU MUSCAT', 'Buah', 'Kg', 80000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('ad8ec74d-fa1f-5a43-8bff-f7c442afe96f', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '021c19f4-4c64-51bf-a3b3-87141712865e', 'ANGGUR MERAH', 'Buah', 'Kg', 60000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('cac331b1-30d4-5354-a4b6-b0e1ac1ef138', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'ca6fb188-5edb-5a9f-8b67-28974df36012', 'APEL FUJI', 'Buah', 'Kg', 35000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('c049d84f-dc52-5f6b-8844-2933951a9d18', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'bbcf65d6-f349-55d2-97f2-a548fc154fcf', 'APPLE GREEN GRANNY', 'Buah', 'Kg', 43000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('580103c0-5737-5fa0-9ec7-0f0d61a549a2', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '244eedb5-2e18-5a8d-bea0-a7be7c0451ca', 'APEL HIJAU USA', 'Buah', 'Kg', 43000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('856a6a16-5c70-5346-83ca-f268efac93d2', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '68093591-1679-5cfc-81d6-cd12910b0c89', 'APEL MALANG', 'Buah', 'Kg', 34000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('08b81540-3ab1-5c24-8d0a-b2df9e157569', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'c79d8f78-c56b-58f9-ad8a-ace4deefcf6b', 'APEL MERAH', 'Buah', 'Kg', 42000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('e2ae2b4d-3f95-5634-be80-408d75d97717', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'a2cb6169-78b7-5b11-b1e1-fe26a302957c', 'APPLE RED WASHINGTON', 'Buah', 'Kg', 42000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('d0ee29c3-3bbb-5935-8f53-e5e8504890e6', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '2957daa9-9c03-5990-b535-9ab0e5140b5a', 'BELIMBING', 'Buah', 'Kg', 18000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('d85f6478-49e4-54ee-a19b-21cc39cedd78', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '6254deb4-9485-5413-8855-e793ebdedbb2', 'BENGKUANG', 'Buah', 'Kg', 20000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('a428c5f1-51d1-5292-9b45-c93c2772a17d', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '0c3edc5d-f9cf-5bc1-837c-377e55aafe04', 'BUAH NAGA', 'Buah', 'Kg', 37000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('6fec1f5c-51e2-5a4b-a9f4-0d2ee7947df2', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'beb8b154-61c7-5580-8889-c31c60d9ae3a', 'DRAGON FRUIT RED', 'Buah', 'Kg', 37000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('b561f890-7da4-5900-9e0a-d7090574d147', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '310d5930-b0ad-5e48-94e1-234a79bc8389', 'GRAPE BLACK AUTUM SEEDLES', 'Buah', 'Kg', 90000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('1ad8757a-28c4-59d2-afb8-bc8c40a1aa9c', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'bc3276f5-8e9e-590b-b136-a8e0d452a33c', 'GRAPE FRUIT GREEN', 'Buah', 'Kg', 80000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('3ed0cf44-c9f6-506a-8a60-6e3f08628ef6', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'b7c9213d-1e5d-5915-8aa5-f121f4b1ef73', 'JAMBU AIR', 'Buah', 'Kg', 25000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('598de71e-7414-51ab-9f29-53571ec4520e', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'f0d26767-7692-5987-9c5b-2417e6a5066b', 'JAMBU BIJI', 'Buah', 'Kg', 27000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('e8bbac93-b362-58a6-8374-5c23994bc745', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'a7ed2ad0-bf7e-5133-ad92-b8d59980e0b5', 'JERUK WOKAM', 'Buah', 'Kg', 65000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('5e39b022-c325-50ac-abea-a1583bde475b', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'fdce4c7f-2550-5a1b-a718-4c88802366d4', 'JERUK MANDARIN', 'Buah', 'Kg', 60000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('87c59843-2c58-5290-85f1-45162ece2eb4', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '834d578a-37b2-5b54-a147-7acfb4596500', 'JERUK MEDAN', 'Buah', 'Kg', 35000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('b246e86e-9bdb-5e90-bfce-9d8b951c9cae', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '038c0010-352a-5773-8562-258292a8558b', 'JERUK PERAS', 'Buah', 'Kg', 25000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('d2d478be-db2e-579f-9d80-88dc82d0c7ac', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '224a516f-667d-5468-af87-0fe565aed083', 'JERUK SUNKIST', 'Buah', 'Kg', 45000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('3d451921-4ba9-547c-9497-8290f43ceae2', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'd6007219-aed6-5dfe-a2c4-defa9523087e', 'KEDONDONG', 'Buah', 'Kg', 16000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('4964d890-3ef0-5e92-9eba-5b083ffe11d4', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '6564c57a-46de-5d5e-bd93-8a0da5bbc6b5', 'KELAPA MUDA KUPAS', 'Buah', 'Pcs', 14000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('89a00ddf-37eb-5859-be9e-3ecc4a5cc7f7', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '7f6a8a7f-456e-5d87-9045-3e56b68dba31', 'KIWI', 'Buah', 'Kg', 75000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('bade22e6-12af-52fb-bba3-ba1bc0d2c0af', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'd7edf956-0434-57b1-92fd-ee45760b707b', 'LEMON YELLOW BIG IMPORT', 'Buah', 'Kg', 48000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('e03029f5-2f0b-556e-a5f9-6589570fa31c', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '866bf64d-df14-54f5-88ea-c651311bada1', 'LENGKENG', 'Buah', 'Kg', 75000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('2068929c-da61-5495-a86a-2b1b98396c7a', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '031a6f3f-c371-5590-b9c8-b80db7bec146', 'MANGGA HARUM MANIS', 'Buah', 'Kg', 32000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('e450ce8e-29cb-52a5-a7b6-f273f7045e15', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '9f358c36-aa25-5f53-b4c1-9b6c4bbe19a7', 'MANGGA MUDA', 'Buah', 'Kg', 22000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('825d1f9e-5dc3-5aea-a4e1-65cd76737709', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '5db6be53-826b-52eb-9cf1-7a9b3c041873', 'MANGGIS', 'Buah', 'Kg', 22000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('86f58d25-65d7-56ee-b4aa-623f3d3fa079', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'e28a6528-ab7e-523d-bb0b-299a287a3d48', 'MELON', 'Buah', 'Kg', 15000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('c3ac659f-775a-5be8-a527-15de1901a30a', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '4dcbf4f8-ac2f-53ef-b8ce-4af0c6b13896', 'NANAS SUNPRIDE BESAR', 'Buah', 'Pcs', 30000, NULL, '2026-12-14T18:44:07.278581+00:00'),
  ('a3a54f42-ba3a-5ad4-89b3-a60aec05a3f6', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'bd6a1e94-ea5a-52cb-83b4-8b8b41023de4', 'NANAS SUNPRIDE SEDANG', 'Buah', 'Pcs', 25000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('a492e060-61e7-57a3-9268-3edcc0b65097', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'adb7effa-2604-5415-bcb6-762ad524dd42', 'NANGKA MATANG', 'Buah', 'Kg', 50000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('682115f4-c82d-5e63-849d-ac7f43185e0d', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'd719d17f-2bf3-5b37-98fa-959dddbe4a12', 'ORANGE SUNKIST NAVEL', 'Buah', 'Kg', 45000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('70535c67-737c-5b6c-aec4-58483f5c356e', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'cc1d464c-a0e9-520c-a6b4-b8ec1a103e3e', 'PEAR', 'Buah', 'Kg', 26000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('5a76ff49-40fb-5836-909f-d8b18b09089a', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '60497aa9-6a4c-5565-84a8-0a99cea3bc04', 'PEPAYA', 'Buah', 'Kg', 13000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('a5ca3aa5-eee7-5d99-82c6-e8ced711b7d7', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '58ce3994-abba-5764-989e-431f1516ba9b', 'PEPAYA CALIFORNIA', 'Buah', 'Kg', 13000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('84a58c69-8010-5e1a-b45b-729cb2e29041', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'af7cbbe5-44af-5e3b-938f-9fd037f53115', 'PINEAPPLE SUNPRIDE', 'Buah', 'Pcs', 30000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('71505e19-c179-5ea5-8ac2-d46101ee3506', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'ba3b9184-e27f-5f88-9f2c-85b84036cfab', 'PISANG AMBON', 'Buah', 'Sisir', 23000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('9b458cdc-9651-5f59-b4a9-2b2a29fadf01', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'a10ea2a0-affb-5e60-a43c-fc890f9a60ae', 'PISANG CAVANDISH', 'Buah', 'Kg', 30000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('efb7aaf6-63bf-5e5a-948e-2c719bab54d0', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '868c6b67-93be-5c65-9298-a5dc83d099c9', 'PISANG KEPOK', 'Buah', 'Pcs', 25000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('1e3fc0bf-2897-5330-ac74-f97692e241bf', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '8170c0d9-4b62-5035-a6ae-e5e2965d60e7', 'PISANG SUNPRIDE', 'Buah', 'Kg', 30000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('1fb85ec9-6551-52b3-8016-f10c79304b4a', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '40c72e01-25a4-5fe3-ad9b-0f87788ea080', 'PISANG TANDUK', 'Buah', 'Pcs', 5000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('164ce4dd-ccb6-5698-bc12-47506226d81a', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '00e00951-56a0-531f-82b1-40734316f76f', 'RAMBUTAN', 'Buah', 'Ikat', 20000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('11cae118-0a73-5e6b-8d87-9d1788f30257', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '76cec5ee-9690-517d-8d61-458023e2a2d5', 'SALAK', 'Buah', 'Kg', 14000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('37e0b201-905b-5e10-b052-9e6d498499f4', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '86079894-6707-55ec-840b-88e1cc49cefc', 'SALAK PONDOH', 'Buah', 'Kg', 14000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('44209f42-7883-5656-a6ae-b33d75439f23', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', 'b0930d14-f8f1-5148-98eb-4039180a4a38', 'SEMANGKA', 'Buah', 'Kg', 12000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('ddbe932d-1562-5ee8-85aa-ba07c59feb1b', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '74e4c68b-1639-5d12-8ee0-8aecbeb16f61', 'SEMANGKA KUNING', 'Buah', 'Kg', 13000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('1ceb1893-07cc-5065-8afc-766df3863d13', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '46fda1ff-d8ce-5805-b41f-2c8265502578', 'STRAWBERRY', 'Buah', 'Kg', 60000, NULL, '2026-12-14T18:44:07.478285+00:00'),
  ('008601e9-532d-5b34-a207-a2caa150c32d', '858dce83-a685-5bde-9ce4-a835794e4d69', 'ROYAL TULIP GUNUNG GEULIS', '2f16a190-0600-5bb6-8dc2-dc3edbf08efe', 'WATER MELON RED SEEDLESS', 'Buah', 'Kg', 12000, NULL, '2026-12-14T18:44:07.478285+00:00')
ON CONFLICT (customer_name, product_name) DO UPDATE SET customer_id = EXCLUDED.customer_id, product_id = EXCLUDED.product_id, category = EXCLUDED.category, unit = EXCLUDED.unit, sell_price = EXCLUDED.sell_price, notes = EXCLUDED.notes;
