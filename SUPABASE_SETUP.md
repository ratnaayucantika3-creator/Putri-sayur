# Panduan Setup Database Supabase — SegarLedger ERP

1. **Buat Proyek Baru di Supabase** (`https://supabase.com/dashboard`).
2. **Jalankan Schema SQL**:
   - Buka menu **SQL Editor** → **New Query**.
   - Buka file `supabase/schema.sql`, salin seluruh isinya, lalu klik **Run**.
   - Semua 18 tabel (termasuk anti-duplikat nama barang, multi-departemen customer, saldo awal payment method, utang supplier, stok opname), 2 view follow-up (`v_customer_pr_followup`, `v_supplier_debt_followup`), RLS policy, dan bucket storage `segarledger-uploads` akan otomatis terbuat.
3. **Isi File `.env`**:
   - Buka **Project Settings → API** di Supabase.
   - Salin **Project URL**, **anon public key**, dan **service_role secret key** ke file `.env` di root proyek.
   - Salin **Connection String (URI)** dari **Project Settings → Database** ke `DATABASE_URL` jika dibutuhkan.
4. **Selesai!** Jangan pernah commit file `.env` ke Git publik (`.env` sudah dimasukkan ke `.gitignore`).
