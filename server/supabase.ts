import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { config } from './config';
import { logger } from './logger';

let cachedClient: SupabaseClient | null = null;

export function getSupabaseConfig() {
  return config.supabase;
}

export function getSupabaseAdmin(): SupabaseClient | null {
  const cfg = config.supabase;
  if (!cfg.isConfigured) return null;
  if (!cachedClient) {
    cachedClient = createClient(cfg.url, cfg.serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return cachedClient;
}

export interface SupabaseHealthStatus {
  configured: boolean;
  dbReady: boolean;
  storageReady: boolean;
  txRpcReady: boolean;
  txLogTableReady: boolean;
  bucket: string;
  dbError?: string;
  storageError?: string;
}

export async function checkSupabaseHealth(): Promise<SupabaseHealthStatus> {
  const cfg = config.supabase;
  if (!cfg.isConfigured) {
    return {
      configured: false,
      dbReady: false,
      storageReady: false,
      txRpcReady: false,
      txLogTableReady: false,
      bucket: cfg.bucket,
      dbError: 'SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum diisi di .env',
    };
  }

  const client = getSupabaseAdmin()!;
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
      // Lightweight probe to check if atomic RPC functions from transactions_and_audit.sql exist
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
    storageError = 'SUPABASE_STORAGE_BUCKET belum dikonfigurasi di .env';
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

export async function uploadToSupabaseStorage(
  buffer: Buffer,
  fileName: string,
  contentType: string,
  folder = 'uploads'
): Promise<string | null> {
  const client = getSupabaseAdmin();
  const { bucket } = config.supabase;
  if (!client || !bucket) return null;

  const objectPath = `${folder}/${fileName}`;

  const { error } = await client.storage.from(bucket).upload(objectPath, buffer, {
    contentType,
    upsert: true,
  });

  if (error) {
    logger.warn('supabase.storage.upload_fallback', {
      bucket,
      objectPath,
      reason: error.message,
    });
    return null;
  }

  const { data } = client.storage.from(bucket).getPublicUrl(objectPath);
  return data.publicUrl;
}
