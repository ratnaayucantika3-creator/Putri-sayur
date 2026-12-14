import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { config as sharedServerConfig } from '../../server/config';
import { todayISO } from '../../shared/formatters';
import type { DatabaseState } from '../../shared/types';

export interface WorkerEnv {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_SECRET_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_STORAGE_BUCKET?: string;
  SERVICE_NAME?: string;
  NODE_ENV?: string;
  CORS_ORIGINS?: string;
  DB_CACHE_TTL_MS?: string;
  TX_ARCHIVE_AFTER_DAYS?: string;
  TX_MAX_LOG_MB?: string;
  TX_DISK_THRESHOLD_PERCENT?: string;
  LOG_LEVEL?: string;
  LOG_DB_PAYLOAD?: string;
  LOG_MAX_BODY_CHARS?: string;
  BOOTSTRAP_ADMIN_USERNAME?: string;
  BOOTSTRAP_ADMIN_PASSWORD?: string;
  BOOTSTRAP_ADMIN_NAME?: string;
  BOOTSTRAP_ADMIN_ROLE?: string;
}

export interface RuntimeConfig {
  serviceName: string;
  nodeEnv: string;
  corsOrigins: '*' | string[];
  supabase: {
    url: string;
    serviceKey: string;
    anonKey: string;
    bucket: string;
    isConfigured: boolean;
  };
  db: {
    cacheTtlMs: number;
  };
  tx: {
    archiveAfterDays: number;
    maxLogMb: number;
    diskThresholdPercent: number;
  };
  logging: {
    level: 'debug' | 'info' | 'warn' | 'error';
    logDbPayload: boolean;
    maxBodyChars: number;
  };
  bootstrapAdmin: {
    username: string;
    password: string;
    fullName: string;
    role: string;
  } | null;
}

export interface WorkerSupabaseHealthStatus {
  configured: boolean;
  dbReady: boolean;
  storageReady: boolean;
  txRpcReady: boolean;
  txLogTableReady: boolean;
  bucket: string;
  dbError?: string;
  storageError?: string;
}

function parseNum(raw: string | undefined, fallback: number, min = 0): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= min ? n : fallback;
}

function parseBool(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw.trim() === '') return fallback;
  return /^(1|true|yes|on)$/i.test(raw.trim());
}

export function parseRuntimeEnv(env: WorkerEnv): RuntimeConfig {
  const supabaseUrl = env.SUPABASE_URL?.trim() || '';
  const serviceKey =
    env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    env.SUPABASE_SECRET_KEY?.trim() ||
    '';
  const anonKey =
    env.SUPABASE_ANON_KEY?.trim() ||
    env.SUPABASE_PUBLISHABLE_KEY?.trim() ||
    '';
  const bucket = env.SUPABASE_STORAGE_BUCKET?.trim() || 'segarledger-uploads';

  const corsRaw = env.CORS_ORIGINS?.trim() || '*';
  const corsOrigins: '*' | string[] =
    corsRaw === '*'
      ? '*'
      : corsRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

  const rawLevel = (env.LOG_LEVEL || 'info').trim().toLowerCase();
  const level: 'debug' | 'info' | 'warn' | 'error' =
    rawLevel === 'debug' || rawLevel === 'warn' || rawLevel === 'error' ? rawLevel : 'info';

  const bootUser = env.BOOTSTRAP_ADMIN_USERNAME?.trim() || '';
  const bootPass = env.BOOTSTRAP_ADMIN_PASSWORD?.trim() || '';

  return {
    serviceName: env.SERVICE_NAME?.trim() || 'putri-sayur-api',
    nodeEnv: env.NODE_ENV?.trim() || 'production',
    corsOrigins,
    supabase: {
      url: supabaseUrl,
      serviceKey,
      anonKey,
      bucket,
      isConfigured: Boolean(
        supabaseUrl &&
          serviceKey &&
          !supabaseUrl.includes('YOUR_PROJECT_REF') &&
          !serviceKey.includes('YOUR_SUPABASE')
      ),
    },
    db: {
      // Serverless edge isolates should default to fresh DB reads unless explicitly overridden
      cacheTtlMs: parseNum(env.DB_CACHE_TTL_MS, 0, 0),
    },
    tx: {
      archiveAfterDays: parseNum(env.TX_ARCHIVE_AFTER_DAYS, 30, 1),
      maxLogMb: parseNum(env.TX_MAX_LOG_MB, 25, 1),
      diskThresholdPercent: parseNum(env.TX_DISK_THRESHOLD_PERCENT, 85, 50),
    },
    logging: {
      level,
      logDbPayload: parseBool(env.LOG_DB_PAYLOAD, true),
      maxBodyChars: parseNum(env.LOG_MAX_BODY_CHARS, 4000, 256),
    },
    bootstrapAdmin:
      bootUser && bootPass
        ? {
            username: bootUser,
            password: bootPass,
            fullName: env.BOOTSTRAP_ADMIN_NAME?.trim() || bootUser,
            role: env.BOOTSTRAP_ADMIN_ROLE?.trim() || 'Administrator',
          }
        : null,
  };
}

/**
 * Synchronizes runtime Worker env into the shared server/config.ts object
 * so server/supabaseDb.ts works unmodified inside Cloudflare Pages Functions.
 */
export function syncSharedServerConfig(runtime: RuntimeConfig): void {
  sharedServerConfig.db.cacheTtlMs = runtime.db.cacheTtlMs;
  sharedServerConfig.bootstrapAdmin = runtime.bootstrapAdmin;
  sharedServerConfig.supabase.url = runtime.supabase.url;
  sharedServerConfig.supabase.serviceKey = runtime.supabase.serviceKey;
  sharedServerConfig.supabase.anonKey = runtime.supabase.anonKey;
  sharedServerConfig.supabase.bucket = runtime.supabase.bucket;
  sharedServerConfig.supabase.isConfigured = runtime.supabase.isConfigured;
}

let cachedClientKey = '';
let cachedClient: SupabaseClient | null = null;

export function getWorkerSupabaseClient(runtime: RuntimeConfig): SupabaseClient | null {
  if (!runtime.supabase.isConfigured) return null;
  const key = `${runtime.supabase.url}::${runtime.supabase.serviceKey.slice(0, 12)}::${runtime.supabase.serviceKey.length}`;
  if (!cachedClient || cachedClientKey !== key) {
    cachedClient = createClient(runtime.supabase.url, runtime.supabase.serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    cachedClientKey = key;
  }
  return cachedClient;
}

export async function checkWorkerSupabaseHealth(
  runtime: RuntimeConfig
): Promise<WorkerSupabaseHealthStatus> {
  const cfg = runtime.supabase;
  if (!cfg.isConfigured) {
    return {
      configured: false,
      dbReady: false,
      storageReady: false,
      txRpcReady: false,
      txLogTableReady: false,
      bucket: cfg.bucket,
      dbError: 'SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum diatur di Cloudflare Pages Environment Variables',
    };
  }

  const client = getWorkerSupabaseClient(runtime)!;
  let dbReady = false;
  let dbError: string | undefined;
  let storageReady = false;
  let storageError: string | undefined;
  let txLogTableReady = false;
  let txRpcReady = false;

  try {
    const { error } = await client.from('store_profile').select('id').limit(1);
    if (error) {
      dbError = `${error.code || 'ERR'}: ${error.message}${error.hint ? ` (${error.hint})` : ''}`;
    } else {
      dbReady = true;
    }
  } catch (err) {
    dbError = err instanceof Error ? err.message : String(err);
  }

  if (dbReady) {
    try {
      const { error: txTblErr } = await client.from('db_transaction_logs').select('tx_id').limit(1);
      txLogTableReady = !txTblErr;
    } catch {
      txLogTableReady = false;
    }

    try {
      const { error: rpcErr } = await client.rpc('tx_health_ping');
      txRpcReady = !rpcErr;
    } catch {
      txRpcReady = false;
    }
  }

  if (cfg.bucket) {
    try {
      const { data, error } = await client.storage.listBuckets();
      if (error) {
        storageError = error.message;
      } else {
        storageReady = (data || []).some((b) => b.name === cfg.bucket || b.id === cfg.bucket);
        if (!storageReady) {
          storageError = `Bucket "${cfg.bucket}" belum ditemukan di Supabase Storage`;
        }
      }
    } catch (err) {
      storageError = err instanceof Error ? err.message : String(err);
    }
  } else {
    storageError = 'SUPABASE_STORAGE_BUCKET belum dikonfigurasi';
  }

  return {
    configured: true,
    dbReady,
    storageReady,
    txRpcReady,
    txLogTableReady,
    bucket: cfg.bucket,
    dbError,
    storageError,
  };
}

export async function uploadBytesToSupabaseStorage(
  sb: SupabaseClient,
  bucket: string,
  bytes: Uint8Array,
  fileName: string,
  contentType: string,
  folder = 'uploads'
): Promise<{ url: string; objectPath: string }> {
  const objectPath = `${folder}/${fileName}`;
  const { error } = await sb.storage.from(bucket).upload(objectPath, bytes, {
    contentType,
    upsert: true,
  });

  if (error) {
    throw new Error(`Upload ke Supabase Storage (${bucket}/${objectPath}) gagal: ${error.message}`);
  }

  const { data } = sb.storage.from(bucket).getPublicUrl(objectPath);
  return { url: data.publicUrl, objectPath };
}

export function createEmptyWorkerDatabaseState(runtime: RuntimeConfig): DatabaseState {
  const users = runtime.bootstrapAdmin
    ? [
        {
          id: crypto.randomUUID(),
          username: runtime.bootstrapAdmin.username,
          password: runtime.bootstrapAdmin.password,
          fullName: runtime.bootstrapAdmin.fullName,
          role: runtime.bootstrapAdmin.role,
        },
      ]
    : [];

  return {
    profile: {
      storeName: '',
      tagline: '',
      logoUrl: '',
      address: '',
      phone: '',
      email: '',
      bankInfo: '',
      signerName: '',
      signerTitle: '',
      initialCapital: 0,
      initialCapitalDate: todayISO(),
    },
    users,
    units: [],
    products: [],
    departments: [],
    customers: [],
    suppliers: [],
    pics: [],
    paymentMethods: [],
    orders: [],
    payments: [],
    purchases: [],
    supplierPayments: [],
    expenses: [],
    opnames: [],
  };
}
