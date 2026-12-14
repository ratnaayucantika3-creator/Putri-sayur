import type { SupabaseClient } from '@supabase/supabase-js';
import {
  authenticateUserInSupabase,
  createCollectionItemInSupabase,
  deleteCollectionItemInSupabase,
  HttpApiError,
  invalidateSupabaseCache,
  listCollectionFromSupabase,
  loadStateFromSupabase,
  restoreSnapshotInSupabase,
  syncDatabaseStateToSupabase,
  updateCollectionItemInSupabase,
  updateProfileInSupabase,
  type CollectionKey,
  type DeleteSnapshot,
} from '../../server/supabaseDb';
import type { DatabaseState, StoreProfile } from '../../shared/types';
import {
  checkWorkerSupabaseHealth,
  createEmptyWorkerDatabaseState,
  getWorkerSupabaseClient,
  parseRuntimeEnv,
  syncSharedServerConfig,
  uploadBytesToSupabaseStorage,
  type RuntimeConfig,
  type WorkerEnv,
} from '../_lib/env';
import { createWorkerLogger, type WorkerTraceContext } from '../_lib/logger';
import {
  downloadWorkerBackupArchive,
  getWorkerTransactionById,
  getWorkerTransactionSystemStatus,
  listWorkerBackupArchives,
  listWorkerTransactions,
  markWorkerTransactionRolledBack,
  recordWorkerTransaction,
  runWorkerTransactionBackup,
} from '../_lib/txSupabase';

interface PagesEventContext<E = WorkerEnv> {
  request: Request;
  env: E;
  params: Record<string, string | string[]>;
  waitUntil(promise: Promise<unknown>): void;
  next(): Promise<Response>;
}

const COLLECTIONS: CollectionKey[] = [
  'units',
  'products',
  'departments',
  'customers',
  'suppliers',
  'users',
  'pics',
  'paymentMethods',
  'orders',
  'payments',
  'purchases',
  'supplierPayments',
  'expenses',
  'opnames',
];

const COLLECTION_SET = new Set<string>(COLLECTIONS);

function summarizeRecord(collection: string, rec: Record<string, unknown> | undefined): string {
  if (!rec) return collection;
  const label =
    rec.name ||
    rec.invoiceNumber ||
    rec.noPr ||
    rec.receiptNumber ||
    rec.voucherNumber ||
    rec.opnameNumber ||
    rec.username ||
    rec.storeName ||
    rec.id ||
    '';
  return label ? `${collection}: ${String(label)}` : collection;
}

function buildCorsHeaders(request: Request, runtime: RuntimeConfig): Headers {
  const headers = new Headers();
  const origin = request.headers.get('origin');

  if (runtime.corsOrigins === '*') {
    headers.set('Access-Control-Allow-Origin', '*');
  } else if (origin && runtime.corsOrigins.includes(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Vary', 'Origin');
  }

  headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Content-Type, x-actor, x-request-id, Authorization');
  headers.set('Access-Control-Expose-Headers', 'x-request-id, x-tx-id');
  return headers;
}

function jsonResponse(
  data: unknown,
  status: number,
  corsHeaders: Headers,
  trace: WorkerTraceContext,
  extraHeaders?: Record<string, string>
): Response {
  const headers = new Headers(corsHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  headers.set('x-request-id', trace.requestId);
  headers.set('x-runtime', 'cloudflare-pages-functions');
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headers.set(k, v);
    }
  }
  return new Response(JSON.stringify(data), { status, headers });
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (!text || !text.trim()) return {};
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    throw new HttpApiError(400, 'Body request bukan JSON yang valid.');
  }
}

function decodeBase64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function requireSupabase(runtime: RuntimeConfig): SupabaseClient {
  const sb = getWorkerSupabaseClient(runtime);
  if (!sb) {
    throw new HttpApiError(
      503,
      'Supabase belum dikonfigurasi pada Cloudflare Pages Environment Variables (SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY wajib diisi).'
    );
  }
  return sb;
}

export async function onRequest(context: PagesEventContext<WorkerEnv>): Promise<Response> {
  const { request, env } = context;
  const runtime = parseRuntimeEnv(env);
  syncSharedServerConfig(runtime);
  const logger = createWorkerLogger(runtime);
  const corsHeaders = buildCorsHeaders(request, runtime);

  const cfRay = request.headers.get('cf-ray') || undefined;
  const cfConnectingIp = request.headers.get('cf-connecting-ip') || undefined;
  const requestId = request.headers.get('x-request-id') || cfRay || crypto.randomUUID();
  const actor = request.headers.get('x-actor') || 'anonymous';
  const startedAt = performance.now();
  const trace: WorkerTraceContext = {
    requestId,
    cfRay,
    cfConnectingIp,
    actor,
    startedAt,
  };

  if (request.method === 'OPTIONS') {
    const headers = new Headers(corsHeaders);
    headers.set('x-request-id', requestId);
    return new Response(null, { status: 204, headers });
  }

  const url = new URL(request.url);
  const rawPathname = url.pathname.replace(/\/+$/, '') || '/';
  const subpath = rawPathname.startsWith('/api') ? rawPathname.slice(4) || '/' : rawPathname;
  const segments = subpath
    .split('/')
    .filter(Boolean)
    .map((s) => decodeURIComponent(s));
  const method = request.method.toUpperCase();

  let response: Response;

  try {
    // ------------------------------------------------------------------------
    // ROOT /api & /api/health
    // ------------------------------------------------------------------------
    if (segments.length === 0 && method === 'GET') {
      response = jsonResponse(
        {
          ok: true,
          service: runtime.serviceName,
          runtime: 'cloudflare-pages-functions',
          timestamp: new Date().toISOString(),
        },
        200,
        corsHeaders,
        trace
      );
    } else if (segments.length === 1 && segments[0] === 'health' && method === 'GET') {
      const health = await checkWorkerSupabaseHealth(runtime);
      const sb = getWorkerSupabaseClient(runtime);
      const txStatus =
        sb && health.dbReady ? await getWorkerTransactionSystemStatus(sb, runtime) : null;

      response = jsonResponse(
        {
          ok: true,
          service: runtime.serviceName,
          env: runtime.nodeEnv,
          runtime: 'cloudflare-pages-functions',
          databaseMode: health.dbReady ? 'supabase' : 'unconfigured',
          storageMode: health.storageReady ? 'supabase-storage' : 'unconfigured',
          atomicRpcEnabled: health.txRpcReady,
          supabase: health,
          transactions: txStatus
            ? {
                activeEntryCount: txStatus.activeEntryCount,
                ledgerSizeMb: txStatus.ledgerSizeMb,
                oldestEntryAgeDays: txStatus.oldestEntryAgeDays,
                archiveAfterDays: txStatus.archiveAfterDays,
                diskUsedPercent: txStatus.disk.usedPercent,
                diskNearFull: txStatus.disk.isNearFull,
                backupCount: txStatus.backups.length,
              }
            : null,
          timestamp: new Date().toISOString(),
        },
        200,
        corsHeaders,
        trace
      );
    }

    // ------------------------------------------------------------------------
    // GET /api/state
    // ------------------------------------------------------------------------
    else if (segments.length === 1 && segments[0] === 'state' && method === 'GET') {
      const sb = requireSupabase(runtime);
      const state = await loadStateFromSupabase(sb, runtime.db.cacheTtlMs === 0);

      logger.dbOp({
        operation: 'GET',
        collection: 'database_state',
        storageMode: 'supabase',
        trace,
        durationMs: performance.now() - startedAt,
        status: 200,
        dbData: {
          counts: {
            users: state.users?.length || 0,
            units: state.units.length,
            products: state.products.length,
            departments: state.departments.length,
            customers: state.customers.length,
            suppliers: state.suppliers?.length || 0,
            pics: state.pics.length,
            paymentMethods: state.paymentMethods.length,
            orders: state.orders.length,
            payments: state.payments.length,
            purchases: state.purchases.length,
            supplierPayments: state.supplierPayments.length,
            expenses: state.expenses.length,
            opnames: state.opnames.length,
          },
          storeName: state.profile.storeName,
        },
      });

      response = jsonResponse(state, 200, corsHeaders, trace);
    }

    // ------------------------------------------------------------------------
    // POST /api/auth/login
    // ------------------------------------------------------------------------
    else if (
      segments.length === 2 &&
      segments[0] === 'auth' &&
      segments[1] === 'login' &&
      method === 'POST'
    ) {
      const sb = requireSupabase(runtime);
      const body = await readJsonBody(request);
      const username = String(body.username || '').trim();
      const password = String(body.password || '');

      if (!username || !password) {
        throw new HttpApiError(400, 'Username dan password wajib diisi.');
      }

      const user = await authenticateUserInSupabase(sb, username, password);
      if (!user) {
        throw new HttpApiError(401, 'Username atau password salah. Silakan periksa kembali.');
      }

      logger.dbOp({
        operation: 'POST',
        collection: 'auth.login',
        storageMode: 'supabase',
        trace: { ...trace, actor: user.username },
        recordId: user.id,
        durationMs: performance.now() - startedAt,
        status: 200,
        dbData: { username: user.username, fullName: user.fullName, role: user.role },
      });

      response = jsonResponse({ ok: true, user }, 200, corsHeaders, trace);
    }

    // ------------------------------------------------------------------------
    // POST /api/upload
    // ------------------------------------------------------------------------
    else if (segments.length === 1 && segments[0] === 'upload' && method === 'POST') {
      const sb = requireSupabase(runtime);
      const bucket = runtime.supabase.bucket;
      if (!bucket) {
        throw new HttpApiError(
          500,
          'SUPABASE_STORAGE_BUCKET belum diatur di Cloudflare Pages Environment Variables.'
        );
      }

      const body = await readJsonBody(request);
      const { dataUrl, filename } = body;
      if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
        throw new HttpApiError(400, 'Format file tidak valid. Unggah gambar JPG, PNG, atau WEBP.');
      }

      const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,(.+)$/i);
      if (!match) {
        throw new HttpApiError(400, 'Data gambar tidak valid.');
      }

      const rawExt = match[1].toLowerCase();
      const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
      const contentType = rawExt === 'jpg' ? 'image/jpeg' : `image/${rawExt}`;
      const baseName = String(filename || 'produk')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 32);
      const savedName = `${baseName}_${Date.now()}.${ext}`;
      const bytes = decodeBase64ToBytes(match[2]);

      const { url: publicUrl } = await uploadBytesToSupabaseStorage(
        sb,
        bucket,
        bytes,
        savedName,
        contentType,
        'uploads'
      );

      logger.dbOp({
        operation: 'POST',
        collection: 'storage.uploads',
        storageMode: 'supabase-storage',
        trace,
        durationMs: performance.now() - startedAt,
        status: 200,
        dbData: { filename: savedName, bytes: bytes.byteLength, url: publicUrl },
      });

      response = jsonResponse({ url: publicUrl, storage: 'supabase' }, 200, corsHeaders, trace);
    }

    // ------------------------------------------------------------------------
    // POST /api/reset
    // ------------------------------------------------------------------------
    else if (segments.length === 1 && segments[0] === 'reset' && method === 'POST') {
      const sb = requireSupabase(runtime);
      const txId = crypto.randomUUID();
      try {
        const beforeState = await loadStateFromSupabase(sb, true);
        const empty = createEmptyWorkerDatabaseState(runtime);
        empty.users = beforeState.users || empty.users;
        await syncDatabaseStateToSupabase(sb, empty, { wipeFirst: true });
        const fresh = await loadStateFromSupabase(sb, true);

        const durationMs = performance.now() - startedAt;
        await recordWorkerTransaction(sb, {
          txId,
          action: 'RESET',
          collection: 'database_state',
          actor,
          storageMode: 'supabase',
          status: 'COMMITTED',
          durationMs,
          summary: 'Reset database ke kondisi kosong (akun login dipertahankan)',
          before: { fullState: beforeState },
          after: { resetAt: new Date().toISOString() },
        });

        logger.dbOp({
          operation: 'POST',
          collection: 'database_state.reset',
          storageMode: 'supabase',
          trace,
          txId,
          durationMs,
          status: 200,
          dbData: { reset: true, rollbackAvailable: true },
        });

        response = jsonResponse(fresh, 200, corsHeaders, trace, { 'x-tx-id': txId });
      } catch (err) {
        await recordWorkerTransaction(sb, {
          txId,
          action: 'RESET',
          collection: 'database_state',
          actor,
          storageMode: 'supabase',
          status: 'FAILED',
          durationMs: performance.now() - startedAt,
          summary: 'Reset database gagal',
          errorMessage: err instanceof Error ? err.message : String(err),
        });
        throw err;
      }
    }

    // ------------------------------------------------------------------------
    // PUT /api/profile
    // ------------------------------------------------------------------------
    else if (segments.length === 1 && segments[0] === 'profile' && method === 'PUT') {
      const sb = requireSupabase(runtime);
      const txId = crypto.randomUUID();
      const body = (await readJsonBody(request)) as Partial<StoreProfile>;

      try {
        const { before: beforeProfile, after: afterProfile } = await updateProfileInSupabase(
          sb,
          body
        );
        const durationMs = performance.now() - startedAt;

        await recordWorkerTransaction(sb, {
          txId,
          action: 'PROFILE_UPDATE',
          collection: 'profile',
          recordId: 'default',
          actor,
          storageMode: 'supabase',
          status: 'COMMITTED',
          durationMs,
          summary: `Update profil toko: ${afterProfile.storeName || 'Profil'}`,
          before: beforeProfile,
          after: afterProfile,
        });

        logger.dbOp({
          operation: 'PUT',
          collection: 'profile',
          storageMode: 'supabase',
          trace,
          txId,
          recordId: 'default',
          durationMs,
          status: 200,
          payload: body,
          dbData: afterProfile,
        });

        response = jsonResponse(afterProfile, 200, corsHeaders, trace, { 'x-tx-id': txId });
      } catch (err) {
        await recordWorkerTransaction(sb, {
          txId,
          action: 'PROFILE_UPDATE',
          collection: 'profile',
          recordId: 'default',
          actor,
          storageMode: 'supabase',
          status: 'FAILED',
          durationMs: performance.now() - startedAt,
          summary: 'Update profil toko gagal',
          errorMessage: err instanceof Error ? err.message : String(err),
        });
        throw err;
      }
    }

    // ------------------------------------------------------------------------
    // TRANSACTION LEDGER, BACKUP & ROLLBACK ENDPOINTS
    // ------------------------------------------------------------------------
    else if (segments[0] === 'transactions') {
      const sb = requireSupabase(runtime);

      if (segments.length === 2 && segments[1] === 'status' && method === 'GET') {
        const status = await getWorkerTransactionSystemStatus(sb, runtime);
        response = jsonResponse(status, 200, corsHeaders, trace);
      } else if (segments.length === 2 && segments[1] === 'backups' && method === 'GET') {
        const backups = await listWorkerBackupArchives(sb, runtime);
        response = jsonResponse({ backups }, 200, corsHeaders, trace);
      } else if (segments.length === 3 && segments[1] === 'backups' && method === 'GET') {
        const filename = segments[2];
        const file = await downloadWorkerBackupArchive(sb, runtime, filename);
        if (!file) {
          throw new HttpApiError(404, 'File backup tidak ditemukan.');
        }
        const headers = new Headers(corsHeaders);
        headers.set('Content-Type', 'application/gzip');
        headers.set('Content-Disposition', `attachment; filename="${file.safeName}"`);
        headers.set('x-request-id', trace.requestId);
        headers.set('x-runtime', 'cloudflare-pages-functions');
        response = new Response(file.bytes, { status: 200, headers });
      } else if (segments.length === 2 && segments[1] === 'backup' && method === 'POST') {
        const body = await readJsonBody(request);
        const result = await runWorkerTransactionBackup(sb, runtime, {
          pruneAfterManual: Boolean(body.pruneAfterManual),
        });
        response = jsonResponse(result, 200, corsHeaders, trace);
      } else if (segments.length === 1 && method === 'GET') {
        const limitParam = url.searchParams.get('limit');
        const [transactions, status] = await Promise.all([
          listWorkerTransactions(sb, {
            collection: url.searchParams.get('collection') || undefined,
            action: url.searchParams.get('action') || undefined,
            status: url.searchParams.get('status') || undefined,
            limit: limitParam ? Number(limitParam) : 100,
            includeSnapshots: url.searchParams.get('includeSnapshots') === 'true',
          }),
          getWorkerTransactionSystemStatus(sb, runtime),
        ]);

        logger.dbOp({
          operation: 'GET',
          collection: 'db_transaction_logs',
          storageMode: 'supabase',
          trace,
          durationMs: performance.now() - startedAt,
          rowCount: transactions.length,
        });

        response = jsonResponse({ transactions, status }, 200, corsHeaders, trace);
      } else if (segments.length === 2 && method === 'GET') {
        const entry = await getWorkerTransactionById(sb, runtime, segments[1]);
        if (!entry) {
          throw new HttpApiError(404, 'Transaksi tidak ditemukan.');
        }
        response = jsonResponse(entry, 200, corsHeaders, trace);
      } else if (segments.length === 3 && segments[2] === 'rollback' && method === 'POST') {
        const targetTxId = segments[1];
        const rollbackTxId = crypto.randomUUID();
        const target = await getWorkerTransactionById(sb, runtime, targetTxId);

        if (!target) {
          throw new HttpApiError(
            404,
            `Transaksi ${targetTxId} tidak ditemukan di ledger maupun arsip backup.`
          );
        }
        if (target.status === 'ROLLED_BACK') {
          throw new HttpApiError(409, 'Transaksi ini sudah pernah di-rollback sebelumnya.');
        }
        if (target.status !== 'COMMITTED') {
          throw new HttpApiError(
            400,
            `Transaksi berstatus ${target.status} tidak dapat di-rollback.`
          );
        }
        if (target.action === 'ROLLBACK') {
          throw new HttpApiError(400, 'Transaksi ROLLBACK tidak bisa di-rollback ulang.');
        }

        let restoredData: unknown = null;

        if (target.action === 'PROFILE_UPDATE') {
          const prevProfile = target.before as StoreProfile;
          if (!prevProfile) {
            throw new HttpApiError(400, 'Snapshot profil sebelum perubahan tidak tersedia.');
          }
          const r = await updateProfileInSupabase(sb, prevProfile);
          restoredData = r.after;
        } else if (target.action === 'RESET') {
          const snap = target.before as { fullState?: DatabaseState } | undefined;
          if (!snap?.fullState) {
            throw new HttpApiError(400, 'Snapshot penuh sebelum reset tidak tersedia.');
          }
          await syncDatabaseStateToSupabase(sb, snap.fullState, { wipeFirst: true });
          restoredData = await loadStateFromSupabase(sb, true);
        } else {
          const col = target.collection as CollectionKey;
          if (!COLLECTION_SET.has(col)) {
            throw new HttpApiError(400, `Collection "${target.collection}" tidak mendukung rollback.`);
          }

          if (target.action === 'DELETE') {
            const snap = target.before as DeleteSnapshot | undefined;
            if (!snap?.record) {
              throw new HttpApiError(400, 'Snapshot data sebelum delete tidak tersedia.');
            }
            restoredData = await restoreSnapshotInSupabase(sb, col, snap);
          } else if (target.action === 'UPDATE') {
            const prevRec = target.before as Record<string, unknown> | undefined;
            const recId = target.recordId || String(prevRec?.id || '');
            if (!prevRec || !recId) {
              throw new HttpApiError(400, 'Snapshot sebelum update tidak tersedia.');
            }
            const r = await updateCollectionItemInSupabase(sb, col, recId, prevRec);
            restoredData = r.after;
          } else if (target.action === 'CREATE') {
            const recId =
              target.recordId || String((target.after as Record<string, unknown> | undefined)?.id || '');
            if (!recId) {
              throw new HttpApiError(400, 'ID record hasil create tidak ditemukan untuk rollback.');
            }
            restoredData = await deleteCollectionItemInSupabase(sb, col, recId);
          }
        }

        invalidateSupabaseCache();

        const durationMs = performance.now() - startedAt;
        await markWorkerTransactionRolledBack(sb, targetTxId, rollbackTxId);
        const rollbackEntry = await recordWorkerTransaction(sb, {
          txId: rollbackTxId,
          action: 'ROLLBACK',
          collection: target.collection,
          recordId: target.recordId,
          actor,
          storageMode: 'supabase',
          status: 'COMMITTED',
          durationMs,
          summary: `Rollback [${target.action}] ${target.summary}`,
          before: target.after,
          after: restoredData,
          targetTxId,
        });

        logger.dbOp({
          operation: 'ROLLBACK',
          collection: target.collection,
          storageMode: 'supabase',
          trace,
          txId: rollbackTxId,
          recordId: target.recordId,
          durationMs,
          status: 200,
          dbData: restoredData,
          meta: { rolledBackTargetTxId: targetTxId, originalAction: target.action },
        });

        response = jsonResponse(
          {
            ok: true,
            rollbackTx: rollbackEntry,
            restored: restoredData,
          },
          200,
          corsHeaders,
          trace,
          { 'x-tx-id': rollbackTxId }
        );
      } else {
        throw new HttpApiError(404, 'Endpoint transaksi tidak ditemukan.');
      }
    }

    // ------------------------------------------------------------------------
    // COLLECTION CRUD ROUTES: /api/:collection & /api/:collection/:id
    // ------------------------------------------------------------------------
    else if (segments.length >= 1 && segments.length <= 2 && COLLECTION_SET.has(segments[0])) {
      const sb = requireSupabase(runtime);
      const key = segments[0] as CollectionKey;

      if (segments.length === 1 && method === 'GET') {
        const list = await listCollectionFromSupabase(sb, key);
        logger.dbOp({
          operation: 'GET',
          collection: key,
          storageMode: 'supabase',
          trace,
          durationMs: performance.now() - startedAt,
          status: 200,
          rowCount: list.length,
          dbData: list,
        });
        response = jsonResponse(list, 200, corsHeaders, trace);
      } else if (segments.length === 1 && method === 'POST') {
        const txId = crypto.randomUUID();
        const payload = await readJsonBody(request);
        try {
          const created = (await createCollectionItemInSupabase(
            sb,
            key,
            payload
          )) as Record<string, unknown>;
          const durationMs = performance.now() - startedAt;
          const recordId = String(created.id || '');

          await recordWorkerTransaction(sb, {
            txId,
            action: 'CREATE',
            collection: key,
            recordId,
            actor,
            storageMode: 'supabase',
            status: 'COMMITTED',
            durationMs,
            summary: `Tambah ${summarizeRecord(key, created)}`,
            after: created,
          });

          logger.dbOp({
            operation: 'POST',
            collection: key,
            storageMode: 'supabase',
            trace,
            txId,
            recordId,
            durationMs,
            status: 201,
            rowCount: 1,
            payload,
            dbData: created,
          });

          response = jsonResponse(created, 201, corsHeaders, trace, { 'x-tx-id': txId });
        } catch (err) {
          await recordWorkerTransaction(sb, {
            txId,
            action: 'CREATE',
            collection: key,
            actor,
            storageMode: 'supabase',
            status: 'FAILED',
            durationMs: performance.now() - startedAt,
            summary: `Gagal tambah ${key}`,
            after: payload,
            errorMessage: err instanceof Error ? err.message : String(err),
          });
          throw err;
        }
      } else if (segments.length === 2 && method === 'PUT') {
        const txId = crypto.randomUUID();
        const id = segments[1];
        const payload = await readJsonBody(request);
        try {
          const { before: beforeRec, after: afterRec } = await updateCollectionItemInSupabase(
            sb,
            key,
            id,
            payload
          );
          const durationMs = performance.now() - startedAt;

          await recordWorkerTransaction(sb, {
            txId,
            action: 'UPDATE',
            collection: key,
            recordId: id,
            actor,
            storageMode: 'supabase',
            status: 'COMMITTED',
            durationMs,
            summary: `Update ${summarizeRecord(key, afterRec)}`,
            before: beforeRec,
            after: afterRec,
          });

          logger.dbOp({
            operation: 'PUT',
            collection: key,
            storageMode: 'supabase',
            trace,
            txId,
            recordId: id,
            durationMs,
            status: 200,
            rowCount: 1,
            payload,
            dbData: { before: beforeRec, after: afterRec },
          });

          response = jsonResponse(afterRec, 200, corsHeaders, trace, { 'x-tx-id': txId });
        } catch (err) {
          await recordWorkerTransaction(sb, {
            txId,
            action: 'UPDATE',
            collection: key,
            recordId: id,
            actor,
            storageMode: 'supabase',
            status: 'FAILED',
            durationMs: performance.now() - startedAt,
            summary: `Gagal update ${key} (${id})`,
            after: payload,
            errorMessage: err instanceof Error ? err.message : String(err),
          });
          throw err;
        }
      } else if (segments.length === 2 && method === 'DELETE') {
        const txId = crypto.randomUUID();
        const id = segments[1];
        try {
          const { snapshot } = await deleteCollectionItemInSupabase(sb, key, id);
          const durationMs = performance.now() - startedAt;
          const cascadeNote = snapshot.cascadedPayments?.length
            ? ` (+ ${snapshot.cascadedPayments.length} pembayaran)`
            : snapshot.cascadedSupplierPayments?.length
              ? ` (+ ${snapshot.cascadedSupplierPayments.length} bayar supplier)`
              : '';

          await recordWorkerTransaction(sb, {
            txId,
            action: 'DELETE',
            collection: key,
            recordId: id,
            actor,
            storageMode: 'supabase',
            status: 'COMMITTED',
            durationMs,
            summary: `Hapus ${summarizeRecord(key, snapshot.record)}${cascadeNote}`,
            before: snapshot,
          });

          logger.dbOp({
            operation: 'DELETE',
            collection: key,
            storageMode: 'supabase',
            trace,
            txId,
            recordId: id,
            durationMs,
            status: 200,
            rowCount: 1,
            dbData: snapshot,
          });

          response = jsonResponse(
            { deleted: true, txId, item: snapshot.record },
            200,
            corsHeaders,
            trace,
            { 'x-tx-id': txId }
          );
        } catch (err) {
          await recordWorkerTransaction(sb, {
            txId,
            action: 'DELETE',
            collection: key,
            recordId: id,
            actor,
            storageMode: 'supabase',
            status: 'FAILED',
            durationMs: performance.now() - startedAt,
            summary: `Gagal hapus ${key} (${id})`,
            errorMessage: err instanceof Error ? err.message : String(err),
          });
          throw err;
        }
      } else {
        throw new HttpApiError(405, `Method ${method} tidak didukung untuk /api/${key}.`);
      }
    } else {
      throw new HttpApiError(404, `Endpoint ${method} ${url.pathname} tidak ditemukan.`);
    }
  } catch (err) {
    const durationMs = performance.now() - startedAt;
    const status = err instanceof HttpApiError ? err.status : 500;
    const message = err instanceof Error ? err.message : 'Internal server error';

    logger.dbError({
      operation:
        method === 'POST'
          ? 'POST'
          : method === 'PUT'
            ? 'PUT'
            : method === 'DELETE'
              ? 'DELETE'
              : 'GET',
      collection: segments[0] || 'api',
      storageMode: 'supabase',
      trace,
      durationMs,
      status,
      error: err,
    });

    const body =
      err instanceof HttpApiError
        ? { error: err.message, ...(err.extra || {}) }
        : { error: message };

    response = jsonResponse(body, status, corsHeaders, trace);
  }

  const totalMs = Math.round((performance.now() - startedAt) * 100) / 100;
  logger.info('http.request', {
    requestId,
    cfRay,
    cfConnectingIp,
    actor,
    method,
    path: `${url.pathname}${url.search}`,
    status: response.status,
    durationMs: totalMs,
    userAgent: request.headers.get('user-agent')?.slice(0, 120) || undefined,
  });

  return response;
}
