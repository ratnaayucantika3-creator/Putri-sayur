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
  isMasterRole,
  normalizeProductName,
  type DatabaseState,
  type OrderLineItem,
  type PaymentRecord,
  type StoreProfile,
  type SupplierPaymentRecord,
  type UserAccount,
} from '../shared/types';
import { validateOrderStockAvailability } from '../shared/financeEngine';
import { generateInvoiceNumber, generateSuratJalanNumber } from '../shared/formatters';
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
  getCacheDiagnostics,
  getCachedProfileFromSupabase,
  getCachedUsers,
  getStateEtag,
  getStateVersion,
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
  getServerRealtimeInfo,
  onRealtimeDbChange,
  startServerRealtimeWatcher,
} from './realtimeWatcher';
import { hashPassword, maskPasswordHash, verifyPassword } from './passwordHash';
import {
  checkLoginRateLimit,
  clearLoginFailures,
  extractBearerToken,
  recordLoginFailure,
  resolveAuthSecret,
  scrubSensitiveFields,
  SECURITY_RESPONSE_HEADERS,
  signAuthToken,
  verifyAuthToken,
} from './authToken';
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

const AUTH_SECRET = resolveAuthSecret(config.authSecret, config.supabase.serviceKey);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

app.use((_req, res, next) => {
  for (const [k, v] of Object.entries(SECURITY_RESPONSE_HEADERS)) {
    res.setHeader(k, v);
  }
  next();
});
app.use(
  cors({
    origin: config.corsOrigins,
    exposedHeaders: ['ETag', 'X-State-Version', 'X-State-Etag', 'X-Tx-Id', 'X-Realtime-Status'],
  })
);
app.use(express.json({ limit: config.jsonBodyLimit }));
app.use(requestObservabilityMiddleware);

let lastHealth: SupabaseHealthStatus | null = null;
let lastHealthCheckAt = 0;

async function getActiveSupabase(forceRecheck = false) {
  const sb = getSupabaseAdmin();
  if (!sb) return null;

  const now = Date.now();
  const staleMs = lastHealth?.dbReady ? 600_000 : 15_000;
  if (forceRecheck || !lastHealth || now - lastHealthCheckAt > staleMs) {
    lastHealth = await checkSupabaseHealth();
    lastHealthCheckAt = now;
  }

  return lastHealth.dbReady ? sb : null;
}

function attachStateVersionHeaders(res: express.Response, scope: 'master' | 'admin' = 'master') {
  res.setHeader('X-State-Version', String(getStateVersion()));
  res.setHeader('X-State-Etag', getStateEtag(scope));
  res.setHeader('X-Realtime-Status', getServerRealtimeInfo().status);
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

function sanitizeUserForClient(u: Record<string, unknown>): Record<string, unknown> {
  const rawPw = String(u.password || '');
  return {
    ...u,
    password: '',
    passwordMasked: u.passwordMasked || (rawPw ? maskPasswordHash(rawPw) : 'scrypt$••••'),
    isActive: u.isActive !== false,
  };
}

function sanitizeStateUsers(state: DatabaseState): DatabaseState {
  return {
    ...state,
    users: (state.users || []).map(
      (u) => sanitizeUserForClient(u as unknown as Record<string, unknown>) as unknown as UserAccount
    ),
  };
}

async function isActorMaster(
  sb: ReturnType<typeof getSupabaseAdmin>,
  actorUsername: string | undefined,
  actorId?: string | undefined
): Promise<boolean> {
  const actor = String(actorUsername || '').trim().toLowerCase();
  const cleanId = String(actorId || '').trim();
  const hasValidUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanId);
  if ((!actor || actor === 'anonymous') && !hasValidUuid) return false;

  if (sb) {
    const cachedUsers = getCachedUsers();
    if (cachedUsers) {
      const byId = hasValidUuid ? cachedUsers.find((u) => u.id === cleanId) : undefined;
      const byName =
        actor && actor !== 'anonymous'
          ? cachedUsers.find((u) => u.username.trim().toLowerCase() === actor)
          : undefined;
      const matched = byId || byName;
      if (matched) return matched.isActive !== false && isMasterRole(matched.role);
    }

    if (hasValidUuid) {
      const { data: byIdRow, error: idErr } = await sb
        .from('app_users')
        .select('role, is_active')
        .eq('id', cleanId)
        .maybeSingle();
      if (!idErr && byIdRow) {
        return byIdRow.is_active !== false && isMasterRole(String(byIdRow.role || ''));
      }
    }

    if (actor && actor !== 'anonymous') {
      const { data, error } = await sb
        .from('app_users')
        .select('role, is_active')
        .ilike('username', actor)
        .maybeSingle();
      if (!error && data) {
        return data.is_active !== false && isMasterRole(String(data.role || ''));
      }
    }
    return false;
  }

  const db = loadDatabase();
  const users = db.users || [];
  const byId = cleanId ? users.find((u) => u.id === cleanId) : undefined;
  const byName =
    actor && actor !== 'anonymous'
      ? users.find((u) => u.username.trim().toLowerCase() === actor)
      : undefined;
  const user = byId || byName;
  return Boolean(user && user.isActive !== false && isMasterRole(user.role));
}

function redactStateForNonMaster(state: DatabaseState): DatabaseState {
  return {
    ...state,
    profile: {
      ...state.profile,
      initialCapital: 0,
      bankInfo: '',
    },
    users: [],
    paymentMethods: (state.paymentMethods || []).map((pm) => ({
      ...pm,
      openingBalance: 0,
    })),
    expenses: [],
  };
}

async function resolveVerifiedActor(
  req: express.Request,
  sb: ReturnType<typeof getSupabaseAdmin>
): Promise<{ id: string; username: string; role: string; isMaster: boolean } | null> {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) return null;
  const claims = verifyAuthToken(token, AUTH_SECRET);
  if (!claims) return null;

  if (sb) {
    const cachedUsers = getCachedUsers();
    if (cachedUsers) {
      const matched = cachedUsers.find((u) => u.id === claims.sub);
      if (matched) {
        if (matched.isActive === false) return null;
        return {
          id: matched.id,
          username: matched.username,
          role: matched.role,
          isMaster: isMasterRole(matched.role),
        };
      }
    }
    const { data, error } = await sb
      .from('app_users')
      .select('id, username, role, is_active')
      .eq('id', claims.sub)
      .maybeSingle();
    if (error || !data || data.is_active === false) return null;
    const role = String(data.role || 'Admin');
    return {
      id: String(data.id),
      username: String(data.username),
      role,
      isMaster: isMasterRole(role),
    };
  }

  const users = loadDatabase().users || [];
  const matched = users.find((u) => u.id === claims.sub);
  if (!matched || matched.isActive === false) return null;
  return {
    id: matched.id,
    username: matched.username,
    role: matched.role,
    isMaster: isMasterRole(matched.role),
  };
}

app.use('/api', async (req, res, next) => {
  const cleanPath = req.path.replace(/\/+$/, '') || '/';
  if (
    req.method === 'OPTIONS' ||
    (req.method === 'GET' && (cleanPath === '/' || cleanPath === '/health' || cleanPath === '/public/profile')) ||
    (req.method === 'POST' && cleanPath === '/auth/login')
  ) {
    return next();
  }

  try {
    const sb = await getActiveSupabase();
    const verified = await resolveVerifiedActor(req, sb);
    if (!verified) {
      return res.status(401).json({
        error: 'Sesi login tidak valid atau sudah kedaluwarsa. Silakan login kembali.',
      });
    }
    if (req.trace) {
      req.trace.actor = verified.username;
      req.trace.actorId = verified.id;
    }
    if (
      (cleanPath.startsWith('/transactions') || cleanPath === '/reset') &&
      !verified.isMaster
    ) {
      return res.status(403).json({
        error: 'Akses ditolak: Menu & aksi ini hanya boleh diakses oleh akun Master.',
      });
    }
    return next();
  } catch {
    return res.status(401).json({
      error: 'Gagal memverifikasi sesi login. Silakan login kembali.',
    });
  }
});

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

if (!fs.existsSync(config.uploadsDir)) {
  fs.mkdirSync(config.uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(config.uploadsDir));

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
    if (buffer.length > MAX_UPLOAD_BYTES) {
      throw new HttpApiError(413, 'Ukuran file gambar terlalu besar (maksimal 5 MB).');
    }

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

app.get('/api/health', async (req, res) => {
  const health = await checkSupabaseHealth();
  lastHealth = health;
  lastHealthCheckAt = Date.now();
  const sb = health.dbReady ? getSupabaseAdmin() : null;
  const verified = await resolveVerifiedActor(req, sb);

  if (verified?.isMaster) {
    const txStatus = getTransactionSystemStatus();
    return res.json({
      ok: true,
      service: config.serviceName,
      env: config.nodeEnv,
      databaseMode: health.dbReady ? 'supabase' : 'local-json',
      storageMode: health.storageReady ? 'supabase-storage' : 'local-uploads',
      atomicRpcEnabled: health.txRpcReady,
      supabase: health,
      cache: getCacheDiagnostics(),
      realtime: getServerRealtimeInfo(),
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
  }

  res.json({
    ok: true,
    service: config.serviceName,
    databaseMode: health.dbReady ? 'supabase' : 'local-json',
    storageMode: health.storageReady ? 'supabase-storage' : 'local-uploads',
    atomicRpcEnabled: health.txRpcReady,
    supabase: {
      configured: health.configured,
      dbReady: health.dbReady,
      storageReady: health.storageReady,
      txRpcReady: health.txRpcReady,
      txLogTableReady: health.txLogTableReady,
    },
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/public/profile', async (req, res) => {
  const startedAt = performance.now();
  const sb = await getActiveSupabase();
  const storageMode = sb ? 'supabase' : 'local-json';
  try {
    const etag = getStateEtag('profile');
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('X-State-Version', String(getStateVersion()));
    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }

    const rawProfile = sb ? await getCachedProfileFromSupabase(sb) : loadDatabase().profile;
    const publicProfile: StoreProfile = {
      storeName: rawProfile.storeName || '',
      tagline: rawProfile.tagline || '',
      logoUrl: rawProfile.logoUrl || undefined,
      address: rawProfile.address || '',
      phone: '',
      email: '',
      bankInfo: '',
      signerName: '',
      signerTitle: '',
      initialCapital: 0,
      initialCapitalDate: '',
    };

    logger.dbOp({
      operation: 'GET',
      collection: 'store_profile.public',
      storageMode,
      requestId: req.trace?.requestId,
      cfRay: req.trace?.cfRay,
      actor: req.trace?.actor,
      durationMs: performance.now() - startedAt,
      status: 200,
    });

    res.json(publicProfile);
  } catch (err) {
    handleApiError(req, res, err, {
      operation: 'GET',
      collection: 'store_profile.public',
      storageMode,
      startedAt,
    });
  }
});

app.get('/api/state', async (req, res) => {
  const startedAt = performance.now();
  const sb = await getActiveSupabase();
  const storageMode = sb ? 'supabase' : 'local-json';
  try {
    const forceRefresh = req.query.force === '1' || req.query.force === 'true';
    if (sb && forceRefresh) {
      invalidateSupabaseCache('force-refresh');
    }
    const actor = req.trace?.actor;
    const isMaster = await isActorMaster(sb, actor, req.trace?.actorId);
    const scope: 'master' | 'admin' = isMaster ? 'master' : 'admin';
    const etag = getStateEtag(scope);

    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'no-cache');
    attachStateVersionHeaders(res, scope);

    if (!forceRefresh && req.headers['if-none-match'] === etag) {
      logger.dbOp({
        operation: 'GET',
        collection: 'database_state',
        storageMode,
        requestId: req.trace?.requestId,
        cfRay: req.trace?.cfRay,
        actor,
        durationMs: performance.now() - startedAt,
        status: 304,
        meta: { cacheHit: 'etag-304', stateVersion: getStateVersion() },
      });
      return res.status(304).end();
    }

    const rawState = sb ? await loadStateFromSupabase(sb, forceRefresh) : loadDatabase();
    const safeRaw = sanitizeStateUsers(rawState);
    const state = isMaster ? safeRaw : redactStateForNonMaster(safeRaw);

    logger.dbOp({
      operation: 'GET',
      collection: 'database_state',
      storageMode,
      requestId: req.trace?.requestId,
      cfRay: req.trace?.cfRay,
      actor,
      durationMs: performance.now() - startedAt,
      status: 200,
      meta: { financeAccess: scope, stateVersion: getStateVersion() },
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

    const clientIp = req.trace?.cfConnectingIp || req.ip || 'local';
    const rateKey = `${clientIp}:${username.toLowerCase()}`;
    const rateCheck = checkLoginRateLimit(rateKey);
    if (!rateCheck.allowed) {
      res.setHeader('Retry-After', String(rateCheck.retryAfterSec));
      throw new HttpApiError(
        429,
        `Terlalu banyak percobaan login gagal. Coba lagi dalam ${rateCheck.retryAfterSec} detik.`
      );
    }

    let user: { id: string; username: string; fullName: string; role: string } | null = null;

    if (sb) {
      user = await authenticateUserInSupabase(sb, username, password);
    } else {
      const db = loadDatabase();
      const users = db.users || [];
      const candidate = users.find(
        (u) => u.username.trim().toLowerCase() === username.toLowerCase()
      );
      if (candidate && candidate.isActive === false) {
        throw new HttpApiError(403, 'Akun Anda telah dinonaktifkan oleh Master.');
      }
      const matched = candidate && verifyPassword(password, candidate.password) ? candidate : null;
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
              password: hashPassword(config.bootstrapAdmin!.password),
              fullName: config.bootstrapAdmin!.fullName,
              role: config.bootstrapAdmin!.role,
              isActive: true,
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
      recordLoginFailure(rateKey);
      throw new HttpApiError(401, 'Username atau password salah. Silakan periksa kembali.');
    }

    clearLoginFailures(rateKey);
    const token = signAuthToken(user, AUTH_SECRET);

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

    res.json({ ok: true, user, token });
  } catch (err) {
    handleApiError(req, res, err, {
      operation: 'POST',
      collection: 'auth.login',
      storageMode,
      startedAt,
    });
  }
});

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

    if (!sb) invalidateSupabaseCache('local-reset');
    const resetMaster = await isActorMaster(sb, actor, req.trace?.actorId);
    res.setHeader('x-tx-id', txId);
    attachStateVersionHeaders(res, resetMaster ? 'master' : 'admin');
    res.json(sanitizeStateUsers(fresh));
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

app.put('/api/profile', async (req, res) => {
  const startedAt = performance.now();
  const txId = crypto.randomUUID();
  const sb = await getActiveSupabase();
  const storageMode = sb ? 'supabase' : 'local-json';
  const actor = req.trace?.actor || 'anonymous';

  try {
    const profIsMaster = await isActorMaster(sb, actor, req.trace?.actorId);
    const profilePatch = { ...(req.body || {}) } as Partial<StoreProfile>;
    if (!profIsMaster) {
      delete profilePatch.initialCapital;
      delete profilePatch.initialCapitalDate;
      delete profilePatch.bankInfo;
    }

    let beforeProfile: StoreProfile;
    let afterProfile: StoreProfile;

    if (sb) {
      const updated = await updateProfileInSupabase(sb, profilePatch);
      beforeProfile = updated.before;
      afterProfile = updated.after;
    } else {
      const txRes = await runLocalTransaction((draft) => {
        draft.profile = { ...draft.profile, ...profilePatch };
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

    if (!sb) invalidateSupabaseCache('local-profile');
    res.setHeader('x-tx-id', txId);
    attachStateVersionHeaders(res, profIsMaster ? 'master' : 'admin');
    res.json(
      profIsMaster
        ? afterProfile
        : { ...afterProfile, initialCapital: 0, bankInfo: '' }
    );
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

const COLLECTIONS: CollectionKey[] = [
  'units',
  'products',
  'departments',
  'customers',
  'customerPrices',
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

async function enforceSingleMasterUserRules(
  sb: ReturnType<typeof getSupabaseAdmin>,
  actor: string,
  actorId: string | undefined,
  op: 'create' | 'update' | 'delete',
  targetId?: string,
  payload?: Record<string, unknown>
): Promise<void> {
  const actorIsMaster = await isActorMaster(sb, actor, actorId);
  if (!actorIsMaster) {
    throw new HttpApiError(
      403,
      'Akses ditolak: Pendaftaran akun karyawan, perubahan password, dan pengelolaan akun hanya boleh dilakukan melalui akun Master.'
    );
  }

  const users = (
    sb ? await listCollectionFromSupabase(sb, 'users') : loadDatabase().users || []
  ) as Array<{ id: string; role: string; username: string; isActive?: boolean }>;
  const existingMasters = users.filter((u) => isMasterRole(u.role));

  if (op === 'create') {
    const requestedRole = String(payload?.role || 'Admin');
    if (isMasterRole(requestedRole) && existingMasters.length >= 1) {
      throw new HttpApiError(
        409,
        'Hanya diperbolehkan 1 akun Master di sistem! Pendaftaran karyawan baru wajib menggunakan role Admin.'
      );
    }
    if (payload) {
      payload.role = isMasterRole(requestedRole) ? 'Master' : 'Admin';
      if (payload.isActive === undefined) payload.isActive = true;
    }
  } else if (op === 'update' && targetId) {
    const target = users.find((u) => u.id === targetId);
    if (!target) throw new HttpApiError(404, 'Akun pengguna tidak ditemukan.');
    const targetIsMaster = isMasterRole(target.role);
    const nextRole = payload?.role !== undefined ? String(payload.role) : target.role;

    if (targetIsMaster && !isMasterRole(nextRole) && existingMasters.length <= 1) {
      throw new HttpApiError(
        400,
        'Akun Master tunggal tidak dapat diturunkan rolenya. Sistem wajib memiliki 1 Master.'
      );
    }
    if (targetIsMaster && payload?.isActive === false) {
      throw new HttpApiError(
        400,
        'Akun Master tunggal tidak dapat dinonaktifkan.'
      );
    }
    if (!targetIsMaster && isMasterRole(nextRole) && existingMasters.length >= 1) {
      throw new HttpApiError(
        409,
        'Hanya diperbolehkan 1 akun Master di sistem! Tidak bisa menjadikan akun lain sebagai Master.'
      );
    }
  } else if (op === 'delete' && targetId) {
    const target = users.find((u) => u.id === targetId);
    if (target && isMasterRole(target.role) && existingMasters.length <= 1) {
      throw new HttpApiError(400, 'Akun Master tunggal tidak boleh dihapus.');
    }
  }
}

function registerCollectionRoutes(key: CollectionKey) {
  const base = `/api/${key}`;

  app.get(base, async (req, res) => {
    const startedAt = performance.now();
    const sb = await getActiveSupabase();
    const storageMode = sb ? 'supabase' : 'local-json';
    try {
      if (key === 'expenses' || key === 'users') {
        const master = await isActorMaster(sb, req.trace?.actor, req.trace?.actorId);
        if (!master) {
          throw new HttpApiError(
            403,
            'Akses ditolak: Data keuangan & akun pengguna hanya dapat diakses oleh role Master.'
          );
        }
      }

      let list = sb ? await listCollectionFromSupabase(sb, key) : loadDatabase()[key] || [];
      if (key === 'users') {
        list = (list as Array<Record<string, unknown>>).map(sanitizeUserForClient);
      }
      if (key === 'paymentMethods') {
        const master = await isActorMaster(sb, req.trace?.actor, req.trace?.actorId);
        if (!master) {
          list = (list as Array<Record<string, unknown>>).map((pm) => ({
            ...pm,
            openingBalance: 0,
          }));
        }
      }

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

  app.post(base, async (req, res) => {
    const startedAt = performance.now();
    const txId = crypto.randomUUID();
    const sb = await getActiveSupabase();
    const storageMode = sb ? 'supabase' : 'local-json';
    const actor = req.trace?.actor || 'anonymous';
    const payload = (req.body || {}) as Record<string, unknown>;

    try {
      if (key === 'expenses' || key === 'paymentMethods') {
        const master = await isActorMaster(sb, actor, req.trace?.actorId);
        if (!master) {
          throw new HttpApiError(403, 'Akses ditolak: Data & laporan keuangan hanya untuk role Master.');
        }
      }
      if (key === 'users') {
        await enforceSingleMasterUserRules(sb, actor, req.trace?.actorId, 'create', undefined, payload);
      }
      if (key === 'orders') {
        const checkState = sb ? await loadStateFromSupabase(sb) : loadDatabase();
        const stockCheck = validateOrderStockAvailability(checkState, {
          items: Array.isArray(payload.items) ? (payload.items as OrderLineItem[]) : [],
        });
        if (!stockCheck.ok) {
          throw new HttpApiError(400, stockCheck.message, { shortages: stockCheck.shortages }, 'INSUFFICIENT_STOCK');
        }
      }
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
            if (!String(payload.noPr || '').trim()) {
              newItem.noPr = `NO-PR-${nextSeq}`;
            }
            newItem.invoiceNumber = generateInvoiceNumber(
              String(payload.customerName || 'UMUM'),
              nextSeq,
              String(payload.orderDate || '')
            );
            if (!newItem.deliveryStatus) newItem.deliveryStatus = 'DRAFT';
            if (newItem.deliveryStatus === 'SHIPPED' && !newItem.suratJalanNumber) {
              newItem.suratJalanNumber = generateSuratJalanNumber(
                String(payload.customerName || 'UMUM'),
                nextSeq,
                String(payload.deliveryDate || payload.orderDate || '')
              );
            }
          }

          if (key === 'users') {
            const rawPw = String(payload.password || '').trim();
            if (!rawPw) {
              throw new HttpApiError(400, 'Password wajib diisi saat mendaftarkan akun baru.');
            }
            newItem.password = hashPassword(rawPw);
            newItem.isActive = payload.isActive !== false;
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

      if (!sb) invalidateSupabaseCache(`local-create:${key}`);
      const actorIsMaster = await isActorMaster(sb, actor, req.trace?.actorId);
      res.setHeader('x-tx-id', txId);
      attachStateVersionHeaders(res, actorIsMaster ? 'master' : 'admin');
      res.status(201).json(key === 'users' ? sanitizeUserForClient(created) : created);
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
          after: scrubSensitiveFields(payload),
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

  app.put(`${base}/:id`, async (req, res) => {
    const startedAt = performance.now();
    const txId = crypto.randomUUID();
    const id = req.params.id;
    const sb = await getActiveSupabase();
    const storageMode = sb ? 'supabase' : 'local-json';
    const actor = req.trace?.actor || 'anonymous';
    const payload = (req.body || {}) as Record<string, unknown>;

    try {
      if (key === 'expenses' || key === 'paymentMethods') {
        const master = await isActorMaster(sb, actor, req.trace?.actorId);
        if (!master) {
          throw new HttpApiError(403, 'Akses ditolak: Data & laporan keuangan hanya untuk role Master.');
        }
      }
      if (key === 'users') {
        await enforceSingleMasterUserRules(sb, actor, req.trace?.actorId, 'update', id, payload);
      }
      if (key === 'orders') {
        const checkState = sb ? await loadStateFromSupabase(sb) : loadDatabase();
        const prevOrder = checkState.orders.find((o) => o.id === id);
        const nextStatus =
          payload.deliveryStatus !== undefined
            ? String(payload.deliveryStatus)
            : prevOrder?.deliveryStatus || 'DRAFT';
        const nextItems = Array.isArray(payload.items)
          ? (payload.items as OrderLineItem[])
          : prevOrder?.items || [];
        const isShipping = nextStatus === 'SHIPPED';
        const prevQtyByProd = new Map<string, number>();
        for (const it of prevOrder?.items || []) {
          if (it.fulfillmentStatus === 'CANCELED') continue;
          prevQtyByProd.set(it.productId, (prevQtyByProd.get(it.productId) || 0) + (Number(it.qty) || 0));
        }
        const nextQtyByProd = new Map<string, number>();
        for (const it of nextItems) {
          if (it.fulfillmentStatus === 'CANCELED') continue;
          nextQtyByProd.set(it.productId, (nextQtyByProd.get(it.productId) || 0) + (Number(it.qty) || 0));
        }
        let qtyIncreased = false;
        for (const [pid, nq] of nextQtyByProd) {
          if (nq > (prevQtyByProd.get(pid) || 0) + 1e-6) {
            qtyIncreased = true;
            break;
          }
        }
        if (isShipping || qtyIncreased) {
          const stockCheck = validateOrderStockAvailability(checkState, {
            id,
            items: nextItems,
          });
          if (!stockCheck.ok) {
            throw new HttpApiError(400, stockCheck.message, { shortages: stockCheck.shortages }, 'INSUFFICIENT_STOCK');
          }
        }
      }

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
          const nextPayload = { ...payload };
          if (key === 'users') {
            if (typeof nextPayload.password === 'string' && nextPayload.password.trim().length > 0) {
              nextPayload.password = hashPassword(nextPayload.password.trim());
            } else {
              delete nextPayload.password;
            }
          }
          const updated = { ...list[idx], ...nextPayload, id };
          list[idx] = updated;

          if (key === 'orders') {
            const ord = updated as unknown as DatabaseState['orders'][number];
            const seq = ord.invoiceSeq || idx + 1;
            ord.invoiceSeq = seq;
            if (!String(ord.noPr || '').trim()) {
              ord.noPr = `NO-PR-${seq}`;
            }
            ord.invoiceNumber = generateInvoiceNumber(ord.customerName, seq, ord.orderDate);
            if (ord.deliveryStatus === 'SHIPPED' && !ord.suratJalanNumber) {
              ord.suratJalanNumber = generateSuratJalanNumber(
                ord.customerName,
                seq,
                ord.deliveryDate || ord.orderDate
              );
            }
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

      if (!sb) invalidateSupabaseCache(`local-update:${key}`);
      const actorIsMaster = await isActorMaster(sb, actor, req.trace?.actorId);
      res.setHeader('x-tx-id', txId);
      attachStateVersionHeaders(res, actorIsMaster ? 'master' : 'admin');
      res.json(key === 'users' ? sanitizeUserForClient(afterRec) : afterRec);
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
          after: scrubSensitiveFields(payload),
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

  app.delete(`${base}/:id`, async (req, res) => {
    const startedAt = performance.now();
    const txId = crypto.randomUUID();
    const id = req.params.id;
    const sb = await getActiveSupabase();
    const storageMode = sb ? 'supabase' : 'local-json';
    const actor = req.trace?.actor || 'anonymous';

    try {
      if (key === 'expenses' || key === 'paymentMethods') {
        const master = await isActorMaster(sb, actor, req.trace?.actorId);
        if (!master) {
          throw new HttpApiError(403, 'Akses ditolak: Data & laporan keuangan hanya untuk role Master.');
        }
      }
      if (key === 'users') {
        await enforceSingleMasterUserRules(sb, actor, req.trace?.actorId, 'delete', id);
      }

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

      if (!sb) invalidateSupabaseCache(`local-delete:${key}`);
      const actorIsMaster = await isActorMaster(sb, actor, req.trace?.actorId);
      res.setHeader('x-tx-id', txId);
      attachStateVersionHeaders(res, actorIsMaster ? 'master' : 'admin');
      res.json({
        deleted: true,
        txId,
        item: key === 'users' ? sanitizeUserForClient(snapshot.record) : snapshot.record,
      });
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
  const safeList = list.map((e) => ({
    ...e,
    before: e.before !== undefined ? scrubSensitiveFields(e.before) : undefined,
    after: e.after !== undefined ? scrubSensitiveFields(e.after) : undefined,
  }));
  res.json({ transactions: safeList, status: getTransactionSystemStatus() });
});

app.get('/api/transactions/:txId', (req, res) => {
  const entry = getTransactionById(req.params.txId);
  if (!entry) {
    return res.status(404).json({ error: 'Transaksi tidak ditemukan.' });
  }
  res.json({
    ...entry,
    before: entry.before !== undefined ? scrubSensitiveFields(entry.before) : undefined,
    after: entry.after !== undefined ? scrubSensitiveFields(entry.after) : undefined,
  });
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

    if (!sb) invalidateSupabaseCache('local-rollback');
    const rbMaster = await isActorMaster(sb, actor, req.trace?.actorId);
    res.setHeader('x-tx-id', rollbackTxId);
    attachStateVersionHeaders(res, rbMaster ? 'master' : 'admin');
    res.json({
      ok: true,
      rollbackTx: {
        ...rollbackEntry,
        before:
          rollbackEntry.before !== undefined
            ? scrubSensitiveFields(rollbackEntry.before)
            : undefined,
        after:
          rollbackEntry.after !== undefined
            ? scrubSensitiveFields(rollbackEntry.after)
            : undefined,
      },
      restored: scrubSensitiveFields(restoredData),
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

app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  logger.error('http.unhandled_error', err, {
    requestId: req.trace?.requestId,
    cfRay: req.trace?.cfRay,
    method: req.method,
    path: req.originalUrl,
  });
  res.status(500).json({ error: err instanceof Error ? err.message : 'Unexpected server error' });
});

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

  onRealtimeDbChange((evt) => {
    invalidateSupabaseCache(`realtime:${evt.table}:${evt.eventType}`);
  });
  startServerRealtimeWatcher();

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
