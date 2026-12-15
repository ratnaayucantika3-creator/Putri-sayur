# Panduan Setup Database Supabase

1. Buat project baru di Supabase Dashboard.
2. Buka SQL Editor -> New Query, lalu jalankan skrip SQL berikut secara berurutan:
   - `supabase/schema.sql`
   - `supabase/transactions_and_audit.sql`
   - `supabase/upgrade_v3.sql`
   - `supabase/enable_realtime.sql`
3. Salin `.env.example` menjadi `.env` di root proyek lalu isi kredensial dari Project Settings -> API:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `SUPABASE_STORAGE_BUCKET`
   - `AUTH_SECRET`
4. Jangan pernah commit file `.env`, `.dev.vars`, atau dump SQL pribadi ke repository Git.
