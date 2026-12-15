# Panduan Deploy ke Cloudflare Pages

Proyek ini dikonfigurasi all-in-one (Frontend + Cloudflare Pages Functions API) pada domain yang sama.

## Langkah 1 — Siapkan Supabase

1. Buka Supabase Dashboard -> SQL Editor -> New Query.
2. Jalankan berurutan:
   - `supabase/schema.sql`
   - `supabase/transactions_and_audit.sql`
   - `supabase/upgrade_v3.sql`
   - `supabase/enable_realtime.sql`
3. Pastikan bucket Storage `segarledger-uploads` tersedia dan berstatus Public.

## Langkah 2 — Hubungkan Repository ke Cloudflare Pages

1. Push repository ke GitHub.
2. Buka Cloudflare Dashboard -> Workers & Pages -> Create -> Pages -> Connect to Git.
3. Konfigurasi build:
   - Production branch: `main`
   - Build command: `npm run build`
   - Build output directory: `dist`
4. `wrangler.toml` di root mengatur `pages_build_output_dir = "dist"` dan `compatibility_flags = ["nodejs_compat"]`.

## Langkah 3 — Atur Variables and Secrets di Cloudflare Pages

Buka Cloudflare Dashboard -> Workers & Pages -> pilih project -> Settings -> Variables and Secrets (untuk Production dan Preview):

| Variable | Wajib | Keterangan |
| :--- | :---: | :--- |
| `SUPABASE_URL` | Ya | URL project Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Ya | Secret service role key Supabase |
| `SUPABASE_STORAGE_BUCKET` | Ya | Nama bucket Storage (mis. `segarledger-uploads`) |
| `AUTH_SECRET` | Disarankan | Secret acak panjang untuk signing token sesi HMAC-SHA256 |
| `VITE_SUPABASE_URL` | Opsional | URL project Supabase untuk listener Realtime di frontend |
| `VITE_SUPABASE_ANON_KEY` | Opsional | Publishable/anon key Supabase untuk listener Realtime |
| `CORS_ORIGINS` | Opsional | Daftar origin yang diizinkan, pisahkan dengan koma |
| `BOOTSTRAP_ADMIN_USERNAME` | Opsional | Username akun Master awal jika tabel `app_users` masih kosong |
| `BOOTSTRAP_ADMIN_PASSWORD` | Opsional | Password akun Master awal jika tabel `app_users` masih kosong |
| `BOOTSTRAP_ADMIN_NAME` | Opsional | Nama tampilan akun Master awal |
| `BOOTSTRAP_ADMIN_ROLE` | Opsional | Default `Master` |

Catatan:
- Biarkan `VITE_API_BASE_URL` kosong agar frontend otomatis memanggil `/api/*` di origin yang sama.
- Jika `wrangler.toml` aktif di repo, Cloudflare Dashboard mengunci tipe variabel baru menjadi Secret; hal ini aman dan tetap terbaca oleh build Vite maupun runtime Functions.
- Setelah mengubah Variables and Secrets, lakukan Retry deployment atau push commit baru.

## Langkah 4 — Verifikasi

1. Buka `https://<domain-anda>/api/health` dan pastikan `databaseMode: "supabase"` serta `supabase.dbReady: true`.
2. Buka aplikasi, login dengan akun Master, dan verifikasi akses menu keuangan, pengaturan akun, dan log transaksi.

## Testing Lokal dengan Wrangler

Buat file `.dev.vars` di root (sudah diabaikan `.gitignore`) berisi variabel yang sama seperti `.env.example`, lalu jalankan:

```bash
npm run build
npx wrangler pages dev dist
```
