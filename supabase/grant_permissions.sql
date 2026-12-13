-- ============================================================================
-- SEGARLEDGER ERP — GRANT PERMISSIONS UNTUK SERVICE_ROLE & AUTHENTICATED
-- ============================================================================
-- Jalankan SQL ini 1x di Supabase Dashboard -> SQL Editor -> New Query -> Run
-- agar Secret Key (sb_secret_...) dari backend Express bisa membaca & menulis
-- seluruh 18 tabel dan 2 view di schema public.
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role, authenticated;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role, authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON TABLES TO service_role, authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON SEQUENCES TO service_role, authenticated;
