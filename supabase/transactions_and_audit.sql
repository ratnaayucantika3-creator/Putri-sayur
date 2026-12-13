-- ============================================================================
-- SEGARLEDGER ERP — ATOMIC TRANSACTIONS (ACID), ROLLBACK LEDGER & OPTIMASI SQL
-- ============================================================================
-- Jalankan 1x di Supabase Dashboard -> SQL Editor -> New Query -> Run.
-- Script ini sekaligus:
-- 1. Memberikan GRANT penuh ke service_role & authenticated (mengatasi 42501)
-- 2. Menambahkan index performa query
-- 3. Membuat tabel db_transaction_logs untuk audit & rollback
-- 4. Membuat RPC PostgreSQL transaksional (ACID) untuk Order, Purchase, Opname,
--    Delete + Snapshot, dan Restore / Rollback dalam 1 round-trip database!
-- ============================================================================

-- 1. GRANT PERMISSIONS
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role, authenticated;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role, authenticated;

-- 2. OPTIMASI INDEX QUERY
CREATE INDEX IF NOT EXISTS sales_orders_invoice_seq_desc_idx ON public.sales_orders (invoice_seq DESC);
CREATE INDEX IF NOT EXISTS customer_payments_no_pr_idx ON public.customer_payments (no_pr);
CREATE INDEX IF NOT EXISTS supplier_payments_invoice_idx ON public.supplier_payments (invoice_number);
CREATE INDEX IF NOT EXISTS store_expenses_group_date_idx ON public.store_expenses (expense_group, expense_date DESC);
CREATE INDEX IF NOT EXISTS stock_purchases_credit_idx ON public.stock_purchases (is_credit, due_date);

-- 3. TABEL AUDIT TRANSAKSI & ROLLBACK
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

ALTER TABLE public.db_transaction_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "allow_authenticated_all" ON public.db_transaction_logs;
CREATE POLICY "allow_authenticated_all" ON public.db_transaction_logs
  FOR ALL TO authenticated, service_role USING (true) WITH CHECK (true);

GRANT ALL PRIVILEGES ON TABLE public.db_transaction_logs TO service_role, authenticated;

-- 4. HEALTH PING RPC (deteksi otomatis apakah fungsi ACID RPC sudah terpasang)
CREATE OR REPLACE FUNCTION public.tx_health_ping()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT TRUE;
$$;

-- 5. ATOMIC UPSERT SALES ORDER + ITEMS + SYNC PAYMENTS (1 SQL TRANSACTION)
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
  v_order public.sales_orders%ROWTYPE;
  v_items JSONB;
BEGIN
  SELECT id INTO v_customer_id
  FROM public.customers
  WHERE name = p_order->>'customer_name'
  LIMIT 1;

  INSERT INTO public.sales_orders (
    id, invoice_seq, invoice_number, no_po, no_pr, order_date,
    customer_id, customer_name, customer_address, department,
    pic, total_amount, notes, created_at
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
    notes = EXCLUDED.notes
  RETURNING * INTO v_order;

  IF p_replace_items THEN
    DELETE FROM public.sales_order_items WHERE order_id = v_id;

    INSERT INTO public.sales_order_items (
      id, order_id, product_id, product_name, category, unit, qty, catalog_price, subtotal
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
      COALESCE((it->>'subtotal')::NUMERIC, 0)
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

-- 6. ATOMIC UPSERT STOCK PURCHASE + ITEMS + SYNC SUPPLIER PAYMENTS (1 SQL TRANSACTION)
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

-- 7. ATOMIC UPSERT STOCK OPNAME + ITEMS (1 SQL TRANSACTION)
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

-- 8. ATOMIC DELETE + FULL CASCADE SNAPSHOT (UNTUK ROLLBACK ANTI SALAH HAPUS)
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
    -- Simple tables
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

GRANT EXECUTE ON FUNCTION public.tx_health_ping() TO service_role, authenticated;
GRANT EXECUTE ON FUNCTION public.tx_upsert_sales_order(JSONB, JSONB, BOOLEAN) TO service_role, authenticated;
GRANT EXECUTE ON FUNCTION public.tx_upsert_stock_purchase(JSONB, JSONB, BOOLEAN) TO service_role, authenticated;
GRANT EXECUTE ON FUNCTION public.tx_upsert_stock_opname(JSONB, JSONB, BOOLEAN) TO service_role, authenticated;
GRANT EXECUTE ON FUNCTION public.tx_delete_with_snapshot(TEXT, UUID) TO service_role, authenticated;
