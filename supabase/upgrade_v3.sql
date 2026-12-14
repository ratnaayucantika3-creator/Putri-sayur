ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_category_check;
ALTER TABLE public.sales_order_items DROP CONSTRAINT IF EXISTS sales_order_items_category_check;
ALTER TABLE public.stock_purchase_items DROP CONSTRAINT IF EXISTS stock_purchase_items_category_check;
ALTER TABLE public.stock_opname_items DROP CONSTRAINT IF EXISTS stock_opname_items_category_check;

ALTER TABLE public.sales_orders
  ADD COLUMN IF NOT EXISTS delivery_status TEXT NOT NULL DEFAULT 'SHIPPED',
  ADD COLUMN IF NOT EXISTS delivery_date DATE,
  ADD COLUMN IF NOT EXISTS surat_jalan_number TEXT,
  ADD COLUMN IF NOT EXISTS batch_label TEXT,
  ADD COLUMN IF NOT EXISTS parent_order_id UUID REFERENCES public.sales_orders(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS sales_orders_delivery_status_idx ON public.sales_orders (delivery_status, delivery_date DESC);

ALTER TABLE public.sales_order_items
  ADD COLUMN IF NOT EXISTS buyer_pic TEXT,
  ADD COLUMN IF NOT EXISTS fulfillment_status TEXT NOT NULL DEFAULT 'READY',
  ADD COLUMN IF NOT EXISTS shortfall_note TEXT;

CREATE INDEX IF NOT EXISTS sales_order_items_buyer_pic_idx ON public.sales_order_items (buyer_pic);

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

ALTER TABLE public.customer_product_prices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "allow_authenticated_all" ON public.customer_product_prices;
CREATE POLICY "allow_authenticated_all" ON public.customer_product_prices
  FOR ALL TO authenticated, service_role USING (true) WITH CHECK (true);

GRANT ALL PRIVILEGES ON TABLE public.customer_product_prices TO service_role, authenticated;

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

GRANT EXECUTE ON FUNCTION public.tx_upsert_sales_order(JSONB, JSONB, BOOLEAN) TO service_role, authenticated;
GRANT EXECUTE ON FUNCTION public.tx_delete_with_snapshot(TEXT, UUID) TO service_role, authenticated;
