import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { config } from './config';
import { logger, requestObservabilityMiddleware } from './logger';
import {
  createEmptyDatabaseState,
  loadDatabase,
  runLocalTransaction,
  saveDatabase,
} from './db';
import {
  normalizeProductName,
  type DatabaseState,
  type PaymentRecord,
  type StoreProfile,
  type SupplierPaymentRecord,
} from '../shared/types';
import { generateInvoiceNumber } from '../shared/formatters';
import {
  checkSupabaseHealth,
  getSupabaseAdmin,
  uploadToSupabaseStorage,
  type SupabaseHealthStatus,
} from './supabase';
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
} from './supabaseDb';
import {
  getBackupFilePath,
  getTransactionById,
  getTransactionSystemStatus,
  listBackupArchives,
  listTransactions,
  markTransactionRolledBack,
  recordTransaction,
  runAutoBackupCheck,
  startBackupScheduler,
} from './txManager';

const app = express();

app.use(cors({ origin: config.corsOrigins }));
app.use(express.json({ limit: config.jsonBodyLimit }));
app.use(requestObservabilityMiddleware);

// Cached Supabase readiness status (auto-rechecked periodically)
let lastHealth: SupabaseHealthStatus | null = null;
let lastHealthCheckAt = 0;

async function getActiveSupabase(forceRecheck = false) {
  const sb = getSupabaseAdmin();
  if (!sb) return null;

  const now = Date.now();
  const staleMs = lastHealth?.dbReady ? 60_000 : 10_000;
  if (forceRecheck || !lastHealth || now - lastHealthCheckAt > staleMs) {
    lastHealth = await checkSupabaseHealth();
    lastHealthCheckAt = now;
  }

  return lastHealth.dbReady ? sb : null;
}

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

function handleApiError(
  req: express.Request,
  res: express.Response,
  err: unknown,
  context: {
    operation: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'ROLLBACK' | 'TX' | 'BACKUP';
    collection: string;
    storageMode: 'supabase' | 'local-json' | 'supabase-storage';
    recordId?: string;
    txId?: string;
    startedAt: number;
  }
) {
  const durationMs = performance.now() - context.startedAt;
  const status = err instanceof HttpApiError ? err.status : 500;
  const message = err instanceof Error ? err.message : 'Internal server error';

  logger.dbError({
    operation: context.operation,
    collection: context.collection,
    storageMode: context.storageMode,
    requestId: req.trace?.requestId,
    cfRay: req.trace?.cfRay,
    actor: req.trace?.actor,
    txId: context.txId,
    recordId: context.recordId,
    durationMs,
    status,
    payload: req.body,
    error: err,
  });

  if (err instanceof HttpApiError) {
    return res.status(err.status).json({ error: err.message, ...(err.extra || {}) });
  }
  return res.status(500).json({ error: message });
}

// Static folder fallback untuk foto lokal
if (!fs.existsSync(config.uploadsDir)) {
  fs.mkdirSync(config.uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(config.uploadsDir));

// Upload foto barang (prioritas Supabase Storage bucket, fallback ke lokal)
app.post('/api/upload', async (req, res) => {
  const startedAt = performance.now();
  try {
    const { dataUrl, filename } = req.body || {};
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
    const buffer = Buffer.from(match[2], 'base64');

    const supabaseUrl = await uploadToSupabaseStorage(buffer, savedName, contentType, 'uploads');
    if (supabaseUrl) {
      logger.dbOp({
        operation: 'POST',
        collection: 'storage.uploads',
        storageMode: 'supabase-storage',
        requestId: req.trace?.requestId,
        cfRay: req.trace?.cfRay,
        actor: req.trace?.actor,
        durationMs: performance.now() - startedAt,
        status: 200,
        dbData: { filename: savedName, bytes: buffer.length, url: supabaseUrl },
      });
      return res.json({ url: supabaseUrl, storage: 'supabase' });
    }

    fs.writeFileSync(path.join(config.uploadsDir, savedName), buffer);
    const localUrl = `/uploads/${savedName}`;
    logger.dbOp({
      operation: 'POST',
      collection: 'storage.uploads',
      storageMode: 'local-json',
      requestId: req.trace?.requestId,
      cfRay: req.trace?.cfRay,
      actor: req.trace?.actor,
      durationMs: performance.now() - startedAt,
      status: 200,
      dbData: { filename: savedName, bytes: buffer.length, url: localUrl },
    });
    res.json({ url: localUrl, storage: 'local' });
  } catch (err) {
    handleApiError(req, res, err, {
      operation: 'POST',
      collection: 'storage.uploads',
      storageMode: 'supabase-storage',
      startedAt,
    });
  }
});

// Health & Observability Status
app.get('/api/health', async (_req, res) => {
  const health = await checkSupabaseHealth();
  lastHealth = health;
  lastHealthCheckAt = Date.now();
  const txStatus = getTransactionSystemStatus();

  res.json({
    ok: true,
    service: config.serviceName,
    env: config.nodeEnv,
    databaseMode: health.dbReady ? 'supabase' : 'local-json',
    storageMode: health.storageReady ? 'supabase-storage' : 'local-uploads',
    atomicRpcEnabled: health.txRpcReady,
    supabase: health,
    transactions: {
      activeEntryCount: txStatus.activeEntryCount,
      ledgerSizeMb: txStatus.ledgerSizeMb,
      oldestEntryAgeDays: txStatus.oldestEntryAgeDays,
      archiveAfterDays: txStatus.archiveAfterDays,
      diskUsedPercent: txStatus.disk.usedPercent,
      diskNearFull: txStatus.disk.isNearFull,
      backupCount: txStatus.backups.length,
    },
    timestamp: new Date().toISOString(),
  });
});

// Full state GET
app.get('/api/state', async (req, res) => {
  const startedAt = performance.now();
  const sb = await getActiveSupabase();
  const storageMode = sb ? 'supabase' : 'local-json';
  try {
    const state = sb ? await loadStateFromSupabase(sb) : loadDatabase();

    logger.dbOp({
      operation: 'GET',
      collection: 'database_state',
      storageMode,
      requestId: req.trace?.requestId,
      cfRay: req.trace?.cfRay,
      actor: req.trace?.actor,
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

    res.json(state);
  } catch (err) {
    handleApiError(req, res, err, {
      operation: 'GET',
      collection: 'database_state',
      storageMode,
      startedAt,
    });
  }
});

// Login authentication (NO hardcoded credentials; purely DB + optional .env bootstrap when DB empty)
app.post('/api/auth/login', async (req, res) => {
  const startedAt = performance.now();
  const sb = await getActiveSupabase();
  const storageMode = sb ? 'supabase' : 'local-json';
  try {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');

    if (!username || !password) {
      throw new HttpApiError(400, 'Username dan password wajib diisi.');
    }

    let user: { id: string; username: string; fullName: string; role: string } | null = null;

    if (sb) {
      user = await authenticateUserInSupabase(sb, username, password);
    } else {
      const db = loadDatabase();
      const users = db.users || [];
      const matched = users.find(
        (u) => u.username.trim().toLowerCase() === username.toLowerCase() && u.password === password
      );
      if (matched) {
        user = {
          id: matched.id,
          username: matched.username,
          fullName: matched.fullName,
          role: matched.role,
        };
      } else if (users.length === 0 && config.bootstrapAdmin) {
        if (
          config.bootstrapAdmin.username.toLowerCase() === username.toLowerCase() &&
          config.bootstrapAdmin.password === password
        ) {
          const { result: created } = await runLocalTransaction((draft) => {
            const newAdmin = {
              id: crypto.randomUUID(),
              username: config.bootstrapAdmin!.username,
              password: config.bootstrapAdmin!.password,
              fullName: config.bootstrapAdmin!.fullName,
              role: config.bootstrapAdmin!.role,
            };
            draft.users = [newAdmin];
            return newAdmin;
          });
          user = {
            id: created.id,
            username: created.username,
            fullName: created.fullName,
            role: created.role,
          };
        }
      }
    }

    if (!user) {
      throw new HttpApiError(401, 'Username atau password salah. Silakan periksa kembali.');
    }

    logger.dbOp({
      operation: 'POST',
      collection: 'auth.login',
      storageMode,
      requestId: req.trace?.requestId,
      cfRay: req.trace?.cfRay,
      actor: user.username,
      recordId: user.id,
      durationMs: performance.now() - startedAt,
      status: 200,
      dbData: { username: user.username, fullName: user.fullName, role: user.role },
    });

    res.json({ ok: true, user });
  } catch (err) {
    handleApiError(req, res, err, {
      operation: 'POST',
      collection: 'auth.login',
      storageMode,
      startedAt,
    });
  }
});

// Reset database to clean empty state (wrapped in a rollbackable transaction!)
app.post('/api/reset', async (req, res) => {
  const startedAt = performance.now();
  const txId = crypto.randomUUID();
  const sb = await getActiveSupabase();
  const storageMode = sb ? 'supabase' : 'local-json';
  const actor = req.trace?.actor || 'anonymous';

  try {
    let beforeState: DatabaseState;
    let fresh: DatabaseState;

    if (sb) {
      beforeState = await loadStateFromSupabase(sb, true);
      const empty = createEmptyDatabaseState();
      // Preserve existing users so user doesn't lock themselves out
      empty.users = beforeState.users || empty.users;
      await syncDatabaseStateToSupabase(sb, empty, { wipeFirst: true });
      fresh = await loadStateFromSupabase(sb, true);
    } else {
      const txRes = await runLocalTransaction((draft) => {
        const preservedUsers = draft.users || [];
        const empty = createEmptyDatabaseState();
        empty.users = preservedUsers.length > 0 ? preservedUsers : empty.users;
        Object.assign(draft, empty);
        return empty;
      });
      beforeState = txRes.before;
      fresh = txRes.after;
    }

    const durationMs = performance.now() - startedAt;
    await recordTransaction(
      {
        txId,
        action: 'RESET',
        collection: 'database_state',
        actor,
        storageMode,
        status: 'COMMITTED',
        durationMs,
        summary: 'Reset database ke kondisi kosong (akun login dipertahankan)',
        before: { fullState: beforeState },
        after: { resetAt: new Date().toISOString() },
      },
      sb
    );

    logger.dbOp({
      operation: 'POST',
      collection: 'database_state.reset',
      storageMode,
      requestId: req.trace?.requestId,
      cfRay: req.trace?.cfRay,
      actor,
      txId,
      durationMs,
      status: 200,
      dbData: { reset: true, rollbackAvailable: true },
    });

    res.setHeader('x-tx-id', txId);
    res.json(fresh);
  } catch (err) {
    await recordTransaction(
      {
        txId,
        action: 'RESET',
        collection: 'database_state',
        actor,
        storageMode,
        status: 'FAILED',
        durationMs: performance.now() - startedAt,
        summary: 'Reset database gagal',
        errorMessage: err instanceof Error ? err.message : String(err),
      },
      sb
    );
    handleApiError(req, res, err, {
      operation: 'POST',
      collection: 'database_state.reset',
      storageMode,
      txId,
      startedAt,
    });
  }
});

// Profile PUT (transactional + rollbackable)
app.put('/api/profile', async (req, res) => {
  const startedAt = performance.now();
  const txId = crypto.randomUUID();
  const sb = await getActiveSupabase();
  const storageMode = sb ? 'supabase' : 'local-json';
  const actor = req.trace?.actor || 'anonymous';

  try {
    let beforeProfile: StoreProfile;
    let afterProfile: StoreProfile;

    if (sb) {
      const updated = await updateProfileInSupabase(sb, req.body || {});
      beforeProfile = updated.before;
      afterProfile = updated.after;
    } else {
      const txRes = await runLocalTransaction((draft) => {
        draft.profile = { ...draft.profile, ...(req.body || {}) };
        return draft.profile;
      });
      beforeProfile = txRes.before.profile;
      afterProfile = txRes.result;
    }

    const durationMs = performance.now() - startedAt;
    await recordTransaction(
      {
        txId,
        action: 'PROFILE_UPDATE',
        collection: 'profile',
        recordId: 'default',
        actor,
        storageMode,
        status: 'COMMITTED',
        durationMs,
        summary: `Update profil toko: ${afterProfile.storeName || 'Profil'}`,
        before: beforeProfile,
        after: afterProfile,
      },
      sb
    );

    logger.dbOp({
      operation: 'PUT',
      collection: 'profile',
      storageMode,
      requestId: req.trace?.requestId,
      cfRay: req.trace?.cfRay,
      actor,
      txId,
      recordId: 'default',
      durationMs,
      status: 200,
      payload: req.body,
      dbData: afterProfile,
    });

    res.setHeader('x-tx-id', txId);
    res.json(afterProfile);
  } catch (err) {
    await recordTransaction(
      {
        txId,
        action: 'PROFILE_UPDATE',
        collection: 'profile',
        recordId: 'default',
        actor,
        storageMode,
        status: 'FAILED',
        durationMs: performance.now() - startedAt,
        summary: 'Update profil toko gagal',
        errorMessage: err instanceof Error ? err.message : String(err),
      },
      sb
    );
    handleApiError(req, res, err, {
      operation: 'PUT',
      collection: 'profile',
      storageMode,
      recordId: 'default',
      txId,
      startedAt,
    });
  }
});

// ============================================================================
// COLLECTION CRUD ROUTES WITH ATOMIC TRANSACTIONS + OBSERVABILITY LOGGING
// ============================================================================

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

function registerCollectionRoutes(key: CollectionKey) {
  const base = `/api/${key}`;

  // GET collection
  app.get(base, async (req, res) => {
    const startedAt = performance.now();
    const sb = await getActiveSupabase();
    const storageMode = sb ? 'supabase' : 'local-json';
    try {
      const list = sb ? await listCollectionFromSupabase(sb, key) : loadDatabase()[key] || [];

      logger.dbOp({
        operation: 'GET',
        collection: key,
        storageMode,
        requestId: req.trace?.requestId,
        cfRay: req.trace?.cfRay,
        actor: req.trace?.actor,
        durationMs: performance.now() - startedAt,
        status: 200,
        rowCount: list.length,
        dbData: list,
      });

      res.json(list);
    } catch (err) {
      handleApiError(req, res, err, {
        operation: 'GET',
        collection: key,
        storageMode,
        startedAt,
      });
    }
  });

  // POST collection (Transactional Create + Audit Log)
  app.post(base, async (req, res) => {
    const startedAt = performance.now();
    const txId = crypto.randomUUID();
    const sb = await getActiveSupabase();
    const storageMode = sb ? 'supabase' : 'local-json';
    const actor = req.trace?.actor || 'anonymous';
    const payload = (req.body || {}) as Record<string, unknown>;

    try {
      let created: Record<string, unknown>;

      if (sb) {
        created = (await createCollectionItemInSupabase(sb, key, payload)) as Record<string, unknown>;
      } else {
        const txRes = await runLocalTransaction((draft) => {
          if (!draft[key]) (draft as unknown as Record<string, unknown[]>)[key] = [];
          const list = draft[key] as unknown as Array<{ id: string; [k: string]: unknown }>;

          if (key === 'products' && typeof payload.name === 'string') {
            const norm = normalizeProductName(payload.name);
            const existing = draft.products.find((p) => normalizeProductName(p.name) === norm);
            if (existing) {
              throw new HttpApiError(
                409,
                `Barang "${existing.name}" sudah pernah diinput sebelumnya di kategori ${existing.category} (Kode: ${existing.code}, Satuan: ${existing.unit}). Tidak diperbolehkan input ganda!`,
                { duplicate: existing },
                'DUPLICATE_PRODUCT'
              );
            }
          }

          const newItem: Record<string, unknown> = {
            ...payload,
            id: typeof payload.id === 'string' && payload.id ? payload.id : crypto.randomUUID(),
            createdAt: typeof payload.createdAt === 'string' ? payload.createdAt : new Date().toISOString(),
          };

          if (key === 'orders') {
            const maxSeq = draft.orders.reduce((max, o, idx) => Math.max(max, o.invoiceSeq || idx + 1), 0);
            const nextSeq = Number(payload.invoiceSeq) || maxSeq + 1;
            newItem.invoiceSeq = nextSeq;
            newItem.invoiceNumber = generateInvoiceNumber(
              String(payload.customerName || 'UMUM'),
              nextSeq,
              String(payload.orderDate || '')
            );
          }

          list.push(newItem as { id: string; [k: string]: unknown });
          return newItem;
        });
        created = txRes.result;
      }

      const durationMs = performance.now() - startedAt;
      const recordId = String(created.id || '');

      await recordTransaction(
        {
          txId,
          action: 'CREATE',
          collection: key,
          recordId,
          actor,
          storageMode,
          status: 'COMMITTED',
          durationMs,
          summary: `Tambah ${summarizeRecord(key, created)}`,
          after: created,
        },
        sb
      );

      logger.dbOp({
        operation: 'POST',
        collection: key,
        storageMode,
        requestId: req.trace?.requestId,
        cfRay: req.trace?.cfRay,
        actor,
        txId,
        recordId,
        durationMs,
        status: 201,
        rowCount: 1,
        payload,
        dbData: created,
      });

      res.setHeader('x-tx-id', txId);
      res.status(201).json(created);
    } catch (err) {
      await recordTransaction(
        {
          txId,
          action: 'CREATE',
          collection: key,
          actor,
          storageMode,
          status: 'FAILED',
          durationMs: performance.now() - startedAt,
          summary: `Gagal tambah ${key}`,
          after: payload,
          errorMessage: err instanceof Error ? err.message : String(err),
        },
        sb
      );
      handleApiError(req, res, err, {
        operation: 'POST',
        collection: key,
        storageMode,
        txId,
        startedAt,
      });
    }
  });

  // PUT collection/:id (Transactional Update + Before/After Snapshot)
  app.put(`${base}/:id`, async (req, res) => {
    const startedAt = performance.now();
    const txId = crypto.randomUUID();
    const id = req.params.id;
    const sb = await getActiveSupabase();
    const storageMode = sb ? 'supabase' : 'local-json';
    const actor = req.trace?.actor || 'anonymous';
    const payload = (req.body || {}) as Record<string, unknown>;

    try {
      let beforeRec: Record<string, unknown>;
      let afterRec: Record<string, unknown>;

      if (sb) {
        const resUpdate = await updateCollectionItemInSupabase(sb, key, id, payload);
        beforeRec = resUpdate.before;
        afterRec = resUpdate.after;
      } else {
        const txRes = await runLocalTransaction((draft) => {
          if (!draft[key]) (draft as unknown as Record<string, unknown[]>)[key] = [];
          const list = draft[key] as unknown as Array<{ id: string; [k: string]: unknown }>;
          const idx = list.findIndex((item) => item.id === id);
          if (idx === -1) {
            throw new HttpApiError(404, `Item not found in ${key}`);
          }

          if (key === 'products' && typeof payload.name === 'string') {
            const norm = normalizeProductName(payload.name);
            const existing = draft.products.find(
              (p) => p.id !== id && normalizeProductName(p.name) === norm
            );
            if (existing) {
              throw new HttpApiError(
                409,
                `Nama barang "${existing.name}" sudah digunakan di kategori ${existing.category} (Kode: ${existing.code}). Tidak boleh duplikat!`,
                { duplicate: existing },
                'DUPLICATE_PRODUCT'
              );
            }
          }

          const prev = structuredClone(list[idx]);
          const updated = { ...list[idx], ...payload, id };
          list[idx] = updated;

          if (key === 'orders') {
            const ord = updated as unknown as DatabaseState['orders'][number];
            const seq = ord.invoiceSeq || idx + 1;
            ord.invoiceSeq = seq;
            ord.invoiceNumber = generateInvoiceNumber(ord.customerName, seq, ord.orderDate);
            for (const pay of draft.payments) {
              if (pay.orderId === ord.id) {
                pay.noPr = ord.noPr;
                pay.noPo = ord.noPo;
                pay.customerName = ord.customerName;
              }
            }
          }

          if (key === 'purchases') {
            const pur = updated as unknown as DatabaseState['purchases'][number];
            for (const sp of draft.supplierPayments || []) {
              if (sp.purchaseId === pur.id) {
                sp.invoiceNumber = pur.invoiceNumber;
                sp.supplierName = pur.supplierName;
              }
            }
          }

          return { before: prev, after: updated };
        });
        beforeRec = txRes.result.before;
        afterRec = txRes.result.after;
      }

      const durationMs = performance.now() - startedAt;

      await recordTransaction(
        {
          txId,
          action: 'UPDATE',
          collection: key,
          recordId: id,
          actor,
          storageMode,
          status: 'COMMITTED',
          durationMs,
          summary: `Update ${summarizeRecord(key, afterRec)}`,
          before: beforeRec,
          after: afterRec,
        },
        sb
      );

      logger.dbOp({
        operation: 'PUT',
        collection: key,
        storageMode,
        requestId: req.trace?.requestId,
        cfRay: req.trace?.cfRay,
        actor,
        txId,
        recordId: id,
        durationMs,
        status: 200,
        rowCount: 1,
        payload,
        dbData: { before: beforeRec, after: afterRec },
      });

      res.setHeader('x-tx-id', txId);
      res.json(afterRec);
    } catch (err) {
      await recordTransaction(
        {
          txId,
          action: 'UPDATE',
          collection: key,
          recordId: id,
          actor,
          storageMode,
          status: 'FAILED',
          durationMs: performance.now() - startedAt,
          summary: `Gagal update ${key} (${id})`,
          after: payload,
          errorMessage: err instanceof Error ? err.message : String(err),
        },
        sb
      );
      handleApiError(req, res, err, {
        operation: 'PUT',
        collection: key,
        storageMode,
        recordId: id,
        txId,
        startedAt,
      });
    }
  });

  // DELETE collection/:id (Transactional Delete + Full Cascade Snapshot for Rollback!)
  app.delete(`${base}/:id`, async (req, res) => {
    const startedAt = performance.now();
    const txId = crypto.randomUUID();
    const id = req.params.id;
    const sb = await getActiveSupabase();
    const storageMode = sb ? 'supabase' : 'local-json';
    const actor = req.trace?.actor || 'anonymous';

    try {
      let snapshot: DeleteSnapshot;

      if (sb) {
        const delRes = await deleteCollectionItemInSupabase(sb, key, id);
        snapshot = delRes.snapshot;
      } else {
        const txRes = await runLocalTransaction((draft) => {
          if (!draft[key]) (draft as unknown as Record<string, unknown[]>)[key] = [];
          const list = draft[key] as unknown as Array<{ id: string; [k: string]: unknown }>;
          const idx = list.findIndex((item) => item.id === id);
          if (idx === -1) {
            throw new HttpApiError(404, `Item not found in ${key}`);
          }
          const [removed] = list.splice(idx, 1);

          let cascadedPayments: PaymentRecord[] | undefined;
          let cascadedSupplierPayments: SupplierPaymentRecord[] | undefined;

          if (key === 'orders') {
            cascadedPayments = draft.payments.filter((p) => p.orderId === id);
            draft.payments = draft.payments.filter((p) => p.orderId !== id);
          }

          if (key === 'purchases') {
            cascadedSupplierPayments = (draft.supplierPayments || []).filter(
              (sp) => sp.purchaseId === id
            );
            draft.supplierPayments = (draft.supplierPayments || []).filter(
              (sp) => sp.purchaseId !== id
            );
          }

          return {
            record: removed,
            cascadedPayments,
            cascadedSupplierPayments,
          } satisfies DeleteSnapshot;
        });
        snapshot = txRes.result;
      }

      const durationMs = performance.now() - startedAt;
      const cascadeNote =
        snapshot.cascadedPayments?.length
          ? ` (+ ${snapshot.cascadedPayments.length} pembayaran)`
          : snapshot.cascadedSupplierPayments?.length
            ? ` (+ ${snapshot.cascadedSupplierPayments.length} bayar supplier)`
            : '';

      await recordTransaction(
        {
          txId,
          action: 'DELETE',
          collection: key,
          recordId: id,
          actor,
          storageMode,
          status: 'COMMITTED',
          durationMs,
          summary: `Hapus ${summarizeRecord(key, snapshot.record)}${cascadeNote}`,
          before: snapshot,
        },
        sb
      );

      logger.dbOp({
        operation: 'DELETE',
        collection: key,
        storageMode,
        requestId: req.trace?.requestId,
        cfRay: req.trace?.cfRay,
        actor,
        txId,
        recordId: id,
        durationMs,
        status: 200,
        rowCount: 1,
        dbData: snapshot,
      });

      res.setHeader('x-tx-id', txId);
      res.json({ deleted: true, txId, item: snapshot.record });
    } catch (err) {
      await recordTransaction(
        {
          txId,
          action: 'DELETE',
          collection: key,
          recordId: id,
          actor,
          storageMode,
          status: 'FAILED',
          durationMs: performance.now() - startedAt,
          summary: `Gagal hapus ${key} (${id})`,
          errorMessage: err instanceof Error ? err.message : String(err),
        },
        sb
      );
      handleApiError(req, res, err, {
        operation: 'DELETE',
        collection: key,
        storageMode,
        recordId: id,
        txId,
        startedAt,
      });
    }
  });
}

COLLECTIONS.forEach(registerCollectionRoutes);

// ============================================================================
// TRANSACTION LEDGER, ROLLBACK & AUTO-BACKUP API ENDPOINTS
// ============================================================================

app.get('/api/transactions/status', (_req, res) => {
  res.json(getTransactionSystemStatus());
});

app.get('/api/transactions/backups', (_req, res) => {
  res.json({ backups: listBackupArchives() });
});

app.get('/api/transactions/backups/:filename', (req, res) => {
  const filePath = getBackupFilePath(req.params.filename);
  if (!filePath) {
    return res.status(404).json({ error: 'File backup tidak ditemukan.' });
  }
  res.setHeader('Content-Type', 'application/gzip');
  res.setHeader('Content-Disposition', `attachment; filename="${path.basename(filePath)}"`);
  fs.createReadStream(filePath).pipe(res);
});

app.post('/api/transactions/backup', async (req, res) => {
  const startedAt = performance.now();
  try {
    const pruneAfterManual = Boolean(req.body?.pruneAfterManual);
    const result = await runAutoBackupCheck({ manual: true, pruneAfterManual });
    res.json(result);
  } catch (err) {
    handleApiError(req, res, err, {
      operation: 'BACKUP',
      collection: 'db_transaction_logs',
      storageMode: 'local-json',
      startedAt,
    });
  }
});

app.get('/api/transactions', (req, res) => {
  const startedAt = performance.now();
  const list = listTransactions({
    collection: typeof req.query.collection === 'string' ? req.query.collection : undefined,
    action: typeof req.query.action === 'string' ? req.query.action : undefined,
    status: typeof req.query.status === 'string' ? req.query.status : undefined,
    limit: req.query.limit ? Number(req.query.limit) : 100,
    includeSnapshots: req.query.includeSnapshots === 'true',
  });
  logger.dbOp({
    operation: 'GET',
    collection: 'db_transaction_logs',
    storageMode: 'local-json',
    requestId: req.trace?.requestId,
    cfRay: req.trace?.cfRay,
    actor: req.trace?.actor,
    durationMs: performance.now() - startedAt,
    rowCount: list.length,
  });
  res.json({ transactions: list, status: getTransactionSystemStatus() });
});

app.get('/api/transactions/:txId', (req, res) => {
  const entry = getTransactionById(req.params.txId);
  if (!entry) {
    return res.status(404).json({ error: 'Transaksi tidak ditemukan.' });
  }
  res.json(entry);
});

app.post('/api/transactions/:txId/rollback', async (req, res) => {
  const startedAt = performance.now();
  const targetTxId = req.params.txId;
  const rollbackTxId = crypto.randomUUID();
  const sb = await getActiveSupabase();
  const storageMode = sb ? 'supabase' : 'local-json';
  const actor = req.trace?.actor || 'anonymous';

  try {
    const target = getTransactionById(targetTxId);
    if (!target) {
      throw new HttpApiError(404, `Transaksi ${targetTxId} tidak ditemukan di ledger maupun arsip backup.`);
    }
    if (target.status === 'ROLLED_BACK') {
      throw new HttpApiError(409, 'Transaksi ini sudah pernah di-rollback sebelumnya.');
    }
    if (target.status !== 'COMMITTED') {
      throw new HttpApiError(400, `Transaksi berstatus ${target.status} tidak dapat di-rollback.`);
    }
    if (target.action === 'ROLLBACK') {
      throw new HttpApiError(400, 'Transaksi ROLLBACK tidak bisa di-rollback ulang.');
    }

    let restoredData: unknown = null;

    if (target.action === 'PROFILE_UPDATE') {
      const prevProfile = target.before as StoreProfile;
      if (!prevProfile) throw new HttpApiError(400, 'Snapshot profil sebelum perubahan tidak tersedia.');
      if (sb) {
        const r = await updateProfileInSupabase(sb, prevProfile);
        restoredData = r.after;
      } else {
        const txRes = await runLocalTransaction((draft) => {
          draft.profile = prevProfile;
          return draft.profile;
        });
        restoredData = txRes.result;
      }
    } else if (target.action === 'RESET') {
      const snap = target.before as { fullState?: DatabaseState } | undefined;
      if (!snap?.fullState) throw new HttpApiError(400, 'Snapshot penuh sebelum reset tidak tersedia.');
      if (sb) {
        await syncDatabaseStateToSupabase(sb, snap.fullState, { wipeFirst: true });
        restoredData = await loadStateFromSupabase(sb, true);
      } else {
        saveDatabase(snap.fullState);
        restoredData = snap.fullState;
      }
    } else {
      const col = target.collection as CollectionKey;
      if (!COLLECTIONS.includes(col)) {
        throw new HttpApiError(400, `Collection "${target.collection}" tidak mendukung rollback.`);
      }

      if (target.action === 'DELETE') {
        const snap = target.before as DeleteSnapshot | undefined;
        if (!snap?.record) {
          throw new HttpApiError(400, 'Snapshot data sebelum delete tidak tersedia.');
        }

        if (sb) {
          restoredData = await restoreSnapshotInSupabase(sb, col, snap);
        } else {
          const txRes = await runLocalTransaction((draft) => {
            if (!draft[col]) (draft as unknown as Record<string, unknown[]>)[col] = [];
            const list = draft[col] as unknown as Array<{ id: string; [k: string]: unknown }>;
            const recId = String(snap.record.id);
            const existsIdx = list.findIndex((x) => x.id === recId);
            if (existsIdx >= 0) {
              list[existsIdx] = snap.record as { id: string; [k: string]: unknown };
            } else {
              list.push(snap.record as { id: string; [k: string]: unknown });
            }

            if (col === 'orders' && snap.cascadedPayments?.length) {
              for (const pay of snap.cascadedPayments) {
                if (!draft.payments.some((p) => p.id === pay.id)) {
                  draft.payments.push(pay);
                }
              }
            }
            if (col === 'purchases' && snap.cascadedSupplierPayments?.length) {
              if (!draft.supplierPayments) draft.supplierPayments = [];
              for (const sp of snap.cascadedSupplierPayments) {
                if (!draft.supplierPayments.some((p) => p.id === sp.id)) {
                  draft.supplierPayments.push(sp);
                }
              }
            }

            return snap.record;
          });
          restoredData = txRes.result;
        }
      } else if (target.action === 'UPDATE') {
        const prevRec = target.before as Record<string, unknown> | undefined;
        const recId = target.recordId || String(prevRec?.id || '');
        if (!prevRec || !recId) {
          throw new HttpApiError(400, 'Snapshot sebelum update tidak tersedia.');
        }

        if (sb) {
          const r = await updateCollectionItemInSupabase(sb, col, recId, prevRec);
          restoredData = r.after;
        } else {
          const txRes = await runLocalTransaction((draft) => {
            const list = (draft[col] || []) as unknown as Array<{ id: string; [k: string]: unknown }>;
            const idx = list.findIndex((x) => x.id === recId);
            if (idx === -1) {
              list.push(prevRec as { id: string; [k: string]: unknown });
            } else {
              list[idx] = prevRec as { id: string; [k: string]: unknown };
            }
            return prevRec;
          });
          restoredData = txRes.result;
        }
      } else if (target.action === 'CREATE') {
        const recId = target.recordId || String((target.after as Record<string, unknown> | undefined)?.id || '');
        if (!recId) {
          throw new HttpApiError(400, 'ID record hasil create tidak ditemukan untuk rollback.');
        }

        if (sb) {
          restoredData = await deleteCollectionItemInSupabase(sb, col, recId);
        } else {
          const txRes = await runLocalTransaction((draft) => {
            const list = (draft[col] || []) as unknown as Array<{ id: string; [k: string]: unknown }>;
            const idx = list.findIndex((x) => x.id === recId);
            if (idx === -1) throw new HttpApiError(404, `Record ${recId} sudah tidak ada di ${col}.`);
            const [removed] = list.splice(idx, 1);
            if (col === 'orders') draft.payments = draft.payments.filter((p) => p.orderId !== recId);
            if (col === 'purchases') {
              draft.supplierPayments = (draft.supplierPayments || []).filter((sp) => sp.purchaseId !== recId);
            }
            return removed;
          });
          restoredData = txRes.result;
        }
      }
    }

    if (sb) invalidateSupabaseCache();

    const durationMs = performance.now() - startedAt;
    await markTransactionRolledBack(targetTxId, rollbackTxId, sb);
    const rollbackEntry = await recordTransaction(
      {
        txId: rollbackTxId,
        action: 'ROLLBACK',
        collection: target.collection,
        recordId: target.recordId,
        actor,
        storageMode,
        status: 'COMMITTED',
        durationMs,
        summary: `Rollback [${target.action}] ${target.summary}`,
        before: target.after,
        after: restoredData,
        targetTxId,
      },
      sb
    );

    logger.dbOp({
      operation: 'ROLLBACK',
      collection: target.collection,
      storageMode,
      requestId: req.trace?.requestId,
      cfRay: req.trace?.cfRay,
      actor,
      txId: rollbackTxId,
      recordId: target.recordId,
      durationMs,
      status: 200,
      dbData: restoredData,
      meta: { rolledBackTargetTxId: targetTxId, originalAction: target.action },
    });

    res.setHeader('x-tx-id', rollbackTxId);
    res.json({
      ok: true,
      rollbackTx: rollbackEntry,
      restored: restoredData,
    });
  } catch (err) {
    handleApiError(req, res, err, {
      operation: 'ROLLBACK',
      collection: 'db_transaction_logs',
      storageMode,
      txId: rollbackTxId,
      recordId: targetTxId,
      startedAt,
    });
  }
});

// Global Express Error Handler
app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  logger.error('http.unhandled_error', err, {
    requestId: req.trace?.requestId,
    cfRay: req.trace?.cfRay,
    method: req.method,
    path: req.originalUrl,
  });
  res.status(500).json({ error: err instanceof Error ? err.message : 'Unexpected server error' });
});

// Serve built SPA in production
const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

process.on('unhandledRejection', (reason) => {
  logger.error('process.unhandled_rejection', reason);
});

process.on('uncaughtException', (err) => {
  logger.error('process.uncaught_exception', err);
});

app.listen(config.port, config.host, async () => {
  startBackupScheduler();

  const health = await checkSupabaseHealth();
  lastHealth = health;
  lastHealthCheckAt = Date.now();
  const txStatus = getTransactionSystemStatus();

  logger.info('server.started', {
    host: config.host,
    port: config.port,
    databaseMode: health.dbReady ? 'supabase' : 'local-json',
    storageMode: health.storageReady ? 'supabase-storage' : 'local-uploads',
    atomicRpcReady: health.txRpcReady,
    txLogTableReady: health.txLogTableReady,
    archiveAfterDays: txStatus.archiveAfterDays,
    diskUsedPercent: txStatus.disk.usedPercent,
    diskThresholdPercent: txStatus.disk.thresholdPercent,
    dbError: health.dbError,
  });
});
