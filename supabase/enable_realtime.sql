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
