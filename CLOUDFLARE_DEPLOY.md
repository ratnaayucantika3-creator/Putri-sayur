# Panduan Deploy Putri Sayur ke Cloudflare Pages + Subdomain (Beda Akun Cloudflare)

Proyek ini sudah dikonfigurasi agar bisa langsung di-deploy **all-in-one (Frontend + Backend Worker API)** ke **Cloudflare Pages** tanpa mengubah satupun file aplikasi yang sudah ada (`src/`, `server/`, `shared/`, `package.json`).

## Arsitektur

- **Frontend (`dist/`)**: Static SPA hasil `npm run build` dilayani langsung dari Cloudflare Pages CDN.
- **Backend API (`functions/api/[[path]].ts`)**: Berjalan sebagai **Cloudflare Pages Functions (Workers runtime)** pada path `/api/*` di domain yang **sama persis** dengan frontend (`https://sub.domainutama.com/api/*` dan `https://<project>.pages.dev/api/*`).
  - **Same-origin**: Tidak perlu mengatur `VITE_API_BASE_URL`, tidak kena kendala CORS atau blokir `workers.dev`, dan langsung jalan di subdomain custom, `*.pages.dev`, maupun preview branch.
  - **Reusable untuk klien lain**: Endpoint `/api/*` juga tetap menyertakan header CORS (`CORS_ORIGINS`, default `*`) sehingga bisa diakses lintas origin bila dibutuhkan.
  - **Zero perubahan kode lama**: `npm run dev` dan `npm start` (Express Node.js di `server/index.ts`) tetap berjalan 100% seperti semula.
- **Database & Storage**: Menggunakan **Supabase** (PostgreSQL + Storage bucket `segarledger-uploads` + tabel audit `db_transaction_logs` + RPC ACID).

---

## Langkah 1 — Pastikan Supabase Siap

Karena Cloudflare Pages Functions bersifat serverless (tanpa disk lokal `data/database.json`), database dan upload gambar wajib memakai Supabase:

1. Buka **Supabase Dashboard → SQL Editor → New Query**.
2. Jalankan isi file `supabase/schema.sql` (jika belum pernah dijalankan).
3. Jalankan isi file `supabase/transactions_and_audit.sql` agar fitur **Log Transaksi, Rollback 1-Klik, dan ACID RPC** aktif penuh di production.
4. Pastikan bucket Storage **`segarledger-uploads`** sudah ada dan berstatus **Public** (untuk foto produk, logo toko, dan arsip backup `.json.gz`).
5. Jika sudah punya data lokal yang ingin dikirim ke Supabase, jalankan sekali dari lokal:
   ```bash
   npm run db:sync-supabase
   ```

---

## Langkah 2 — Deploy ke Cloudflare Pages (Akun Cloudflare B)

### Opsi A: Lewat Cloudflare Dashboard + GitHub (Direkomendasikan)

1. Push repo ke GitHub.
2. Buka **Cloudflare Dashboard (Akun B) → Workers & Pages → Create → Pages → Connect to Git**.
3. Pilih repository proyek ini, lalu isi konfigurasi build:
   - **Project name**: misalnya `putri-sayur` (nanti mendapat URL `https://putri-sayur.pages.dev`)
   - **Production branch**: `main`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
4. File `wrangler.toml` di root sudah otomatis mengatur `pages_build_output_dir = "dist"` dan `compatibility_flags = ["nodejs_compat"]`.
5. Klik **Save and Deploy**.

### Opsi B: Lewat Wrangler CLI

```bash
npm run build
npx wrangler pages deploy dist --project-name=putri-sayur
```

---

## Langkah 3 — Atur Environment Variables & Secrets di Cloudflare Pages

Buka **Cloudflare Dashboard (Akun B) → Workers & Pages → `putri-sayur` → Settings → Variables and Secrets**.
Tambahkan variabel berikut (untuk **Production** dan **Preview**):

| Variable | Tipe | Wajib | Contoh / Keterangan |
| :--- | :--- | :---: | :--- |
| `SUPABASE_URL` | Plaintext | **Ya** | `https://xxxx.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | **Secret** | **Ya** | Service role key dari Supabase Project Settings → API |
| `SUPABASE_STORAGE_BUCKET` | Plaintext | **Ya** | `segarledger-uploads` |
| `CORS_ORIGINS` | Plaintext | Opsional | `*` (default) atau daftar domain dipisah koma |
| `BOOTSTRAP_ADMIN_USERNAME` | Plaintext | Opsional | Hanya dipakai jika tabel `app_users` masih kosong |
| `BOOTSTRAP_ADMIN_PASSWORD` | **Secret** | Opsional | Password admin awal jika `app_users` masih kosong |
| `BOOTSTRAP_ADMIN_NAME` | Plaintext | Opsional | `Administrator` |
| `BOOTSTRAP_ADMIN_ROLE` | Plaintext | Opsional | `Owner / Finance Manager` |

> **Penting:**
> - **Jangan isi `VITE_API_BASE_URL`** (biarkan kosong) agar frontend otomatis memanggil `/api/*` di domain yang sedang dibuka (berfungsi otomatis di `*.pages.dev` maupun di subdomain custom).
> - Setelah menambahkan/mengubah Environment Variables, lakukan **Retry deployment** (atau push commit baru) agar deployment memakai env terbaru.

---

## Langkah 4 — Hubungkan Subdomain (Beda Akun Cloudflare via CNAME Proxy OFF)

Misal domain utama `domainutama.com` ada di **Akun Cloudflare A**, sedangkan Pages ada di **Akun Cloudflare B** (`putri-sayur.pages.dev`), dan kamu ingin memakai `putrisayur.domainutama.com`:

### 1. Daftarkan Custom Domain di Akun Cloudflare B (Akun Pages)
1. Buka **Cloudflare Dashboard (Akun B) → Workers & Pages → `putri-sayur` → Custom domains**.
2. Klik **Set up a custom domain**.
3. Masukkan subdomain lengkap, misal: `putrisayur.domainutama.com` → klik **Continue**.
4. Karena domain tidak berada di Akun B, Cloudflare Pages akan menampilkan instruksi pembuatan **CNAME** ke `putri-sayur.pages.dev`.

### 2. Buat CNAME Record (Proxy OFF) di Akun Cloudflare A (Akun Domain Utama)
1. Buka **Cloudflare Dashboard (Akun A) → Pilih `domainutama.com` → DNS → Records → Add record**:
   - **Type**: `CNAME`
   - **Name**: `putrisayur` *(sesuai nama subdomain)*
   - **Target**: `putri-sayur.pages.dev` *(sesuai URL project Pages kamu)*
   - **Proxy status**: **DNS only (OFF / awan abu-abu)** ← **WAJIB OFF!**
   - **TTL**: `Auto`
2. Klik **Save**.

> **Kenapa Proxy di Akun A WAJIB OFF (DNS Only)?**
> - Jika Proxy di Akun A dinyalakan (awan oranye) mengarah ke `*.pages.dev` di Akun B, Cloudflare akan memblokir dengan **Error 1014: CNAME Cross-User Banned**.
> - Dengan Proxy **OFF (awan abu-abu)** di Akun A, DNS akan mengarah langsung ke edge Cloudflare Pages Akun B, sehingga Cloudflare Pages otomatis memvalidasi domain dan menerbitkan sertifikat SSL gratis untuk subdomain kamu (tetap full HTTPS + CDN Cloudflare dari sisi Akun B).

### 3. Tunggu Validasi & SSL Active
- Kembali ke **Akun B → Pages → Custom domains**, tunggu 1–5 menit hingga status berubah menjadi **Active**.
- Jika di Akun A ada DNS record tipe **CAA**, pastikan CA seperti `letsencrypt.org` / `pki.goog` diizinkan agar sertifikat SSL tidak tertahan.

---

## Langkah 5 — Verifikasi

1. Buka `https://putrisayur.domainutama.com/api/health` (atau `https://putri-sayur.pages.dev/api/health`).
2. Pastikan output JSON menunjukkan:
   - `"runtime": "cloudflare-pages-functions"`
   - `"databaseMode": "supabase"`
   - `"storageMode": "supabase-storage"`
   - `"supabase.dbReady": true`
   - `"supabase.storageReady": true`
3. Buka `https://putrisayur.domainutama.com` dan tes login, lihat data, upload foto, serta menu Riwayat Transaksi & Rollback.

---

## Testing Lokal dengan Wrangler (Opsional)

Jika ingin mensimulasikan runtime Cloudflare Pages Functions di laptop sebelum deploy:

1. Salin `.dev.vars.example` menjadi `.dev.vars` lalu isi kredensial Supabase.
2. Jalankan:
   ```bash
   npm run build
   npx wrangler pages dev dist
   ```
