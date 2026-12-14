import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  BackupArchiveInfo,
  TransactionAction,
  TransactionLogEntry,
  TransactionStatus,
  TransactionSystemStatus,
} from '../../shared/types';
import { uploadBytesToSupabaseStorage, type RuntimeConfig } from './env';

const BACKUP_FOLDER = 'backups';
const BACKUP_INDEX_OBJECT = `${BACKUP_FOLDER}/backup-index.json`;

function mapRowToEntry(row: Record<string, unknown>, includeSnapshots = true): TransactionLogEntry {
  const base: TransactionLogEntry = {
    txId: String(row.tx_id),
    timestamp: String(row.created_at || new Date().toISOString()),
    action: String(row.action) as TransactionAction,
    collection: String(row.collection),
    recordId: row.record_id ? String(row.record_id) : undefined,
    actor: String(row.actor || 'anonymous'),
    storageMode: row.storage_mode === 'local-json' ? 'local-json' : 'supabase',
    status: String(row.status) as TransactionStatus,
    durationMs: Number(row.duration_ms) || 0,
    summary: String(row.summary || ''),
    rolledBackAt: row.rolled_back_at ? String(row.rolled_back_at) : undefined,
    rollbackTxId: row.rollback_tx_id ? String(row.rollback_tx_id) : undefined,
    targetTxId: row.target_tx_id ? String(row.target_tx_id) : undefined,
    errorMessage: row.error_message ? String(row.error_message) : undefined,
  };
  if (includeSnapshots) {
    if (row.before_data !== null && row.before_data !== undefined) base.before = row.before_data;
    if (row.after_data !== null && row.after_data !== undefined) base.after = row.after_data;
  }
  return base;
}

function isMissingTableError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    String(err.message || '').includes('db_transaction_logs')
  );
}

async function gzipString(text: string): Promise<Uint8Array<ArrayBuffer>> {
  const input = new TextEncoder().encode(text);
  const cs = new CompressionStream('gzip');
  const writer = cs.writable.getWriter();
  await writer.write(input);
  await writer.close();
  const buf = await new Response(cs.readable).arrayBuffer();
  return new Uint8Array(buf);
}

async function gunzipToString(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const ds = new DecompressionStream('gzip');
  const writer = ds.writable.getWriter();
  await writer.write(bytes);
  await writer.close();
  return new Response(ds.readable).text();
}

export async function recordWorkerTransaction(
  sb: SupabaseClient,
  params: {
    txId?: string;
    action: TransactionAction;
    collection: string;
    recordId?: string;
    actor: string;
    storageMode: 'supabase' | 'local-json';
    status: TransactionStatus;
    durationMs: number;
    summary: string;
    before?: unknown;
    after?: unknown;
    targetTxId?: string;
    errorMessage?: string;
  }
): Promise<TransactionLogEntry> {
  const entry: TransactionLogEntry = {
    txId: params.txId || crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    action: params.action,
    collection: params.collection,
    recordId: params.recordId,
    actor: params.actor || 'anonymous',
    storageMode: params.storageMode,
    status: params.status,
    durationMs: Math.round(params.durationMs * 100) / 100,
    summary: params.summary,
    before: params.before,
    after: params.after,
    targetTxId: params.targetTxId,
    errorMessage: params.errorMessage,
  };

  try {
    const { error } = await sb.from('db_transaction_logs').upsert(
      {
        tx_id: entry.txId,
        action: entry.action,
        collection: entry.collection,
        record_id: entry.recordId || null,
        actor: entry.actor,
        storage_mode: entry.storageMode,
        status: entry.status,
        duration_ms: entry.durationMs,
        summary: entry.summary,
        before_data: entry.before ?? null,
        after_data: entry.after ?? null,
        rolled_back_at: entry.rolledBackAt || null,
        rollback_tx_id: entry.rollbackTxId || null,
        target_tx_id: entry.targetTxId || null,
        error_message: entry.errorMessage || null,
        created_at: entry.timestamp,
      },
      { onConflict: 'tx_id' }
    );
    if (error && !isMissingTableError(error)) {
      console.warn(
        JSON.stringify({
          level: 'warn',
          event: 'tx.supabase_record_warn',
          txId: entry.txId,
          code: error.code,
          message: error.message,
        })
      );
    }
  } catch (err) {
    console.warn(
      JSON.stringify({
        level: 'warn',
        event: 'tx.supabase_record_exception',
        txId: entry.txId,
        message: err instanceof Error ? err.message : String(err),
      })
    );
  }

  return entry;
}

export async function markWorkerTransactionRolledBack(
  sb: SupabaseClient,
  txId: string,
  rollbackTxId: string
): Promise<void> {
  try {
    await sb
      .from('db_transaction_logs')
      .update({
        status: 'ROLLED_BACK',
        rolled_back_at: new Date().toISOString(),
        rollback_tx_id: rollbackTxId,
      })
      .eq('tx_id', txId);
  } catch {
    // Non-fatal if audit table not yet installed
  }
}

export async function listWorkerTransactions(
  sb: SupabaseClient,
  filters?: {
    collection?: string;
    action?: string;
    status?: string;
    limit?: number;
    includeSnapshots?: boolean;
  }
): Promise<TransactionLogEntry[]> {
  const limit = Math.min(Math.max(filters?.limit || 100, 1), 1000);
  const columns = filters?.includeSnapshots
    ? '*'
    : 'tx_id,action,collection,record_id,actor,storage_mode,status,duration_ms,summary,rolled_back_at,rollback_tx_id,target_tx_id,error_message,created_at';

  let query = sb
    .from('db_transaction_logs')
    .select(columns)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (filters?.collection && filters.collection !== 'ALL') {
    query = query.eq('collection', filters.collection);
  }
  if (filters?.action && filters.action !== 'ALL') {
    query = query.eq('action', filters.action);
  }
  if (filters?.status && filters.status !== 'ALL') {
    query = query.eq('status', filters.status);
  }

  const { data, error } = await query;
  if (error) {
    if (isMissingTableError(error)) return [];
    throw new Error(`Load db_transaction_logs failed: ${error.message}`);
  }

  return (data || []).map((row) =>
    mapRowToEntry(row as unknown as Record<string, unknown>, Boolean(filters?.includeSnapshots))
  );
}

async function readBackupIndexFromStorage(
  sb: SupabaseClient,
  bucket: string
): Promise<Record<string, BackupArchiveInfo>> {
  if (!bucket) return {};
  try {
    const { data, error } = await sb.storage.from(bucket).download(BACKUP_INDEX_OBJECT);
    if (error || !data) return {};
    const text = await data.text();
    return JSON.parse(text) as Record<string, BackupArchiveInfo>;
  } catch {
    return {};
  }
}

async function writeBackupIndexToStorage(
  sb: SupabaseClient,
  bucket: string,
  index: Record<string, BackupArchiveInfo>
): Promise<void> {
  if (!bucket) return;
  const bytes = new TextEncoder().encode(JSON.stringify(index, null, 2));
  await sb.storage.from(bucket).upload(BACKUP_INDEX_OBJECT, bytes, {
    contentType: 'application/json',
    upsert: true,
  });
}

export async function listWorkerBackupArchives(
  sb: SupabaseClient,
  runtime: RuntimeConfig
): Promise<BackupArchiveInfo[]> {
  const bucket = runtime.supabase.bucket;
  if (!bucket) return [];

  try {
    const [listRes, index] = await Promise.all([
      sb.storage.from(bucket).list(BACKUP_FOLDER, {
        limit: 100,
        sortBy: { column: 'created_at', order: 'desc' },
      }),
      readBackupIndexFromStorage(sb, bucket),
    ]);

    if (listRes.error || !listRes.data) return [];

    return listRes.data
      .filter((f) => f.name.endsWith('.json.gz'))
      .sort((a, b) => b.name.localeCompare(a.name))
      .map((f) => {
        const meta = index[f.name];
        const sizeFromStorage = Number((f.metadata as { size?: number } | null)?.size || 0);
        const { data: pub } = sb.storage.from(bucket).getPublicUrl(`${BACKUP_FOLDER}/${f.name}`);
        return {
          filename: f.name,
          sizeBytes: meta?.sizeBytes ?? sizeFromStorage,
          createdAt: meta?.createdAt || f.created_at || new Date().toISOString(),
          reason: meta?.reason || 'archive',
          entryCount: meta?.entryCount ?? 0,
          supabaseUrl: meta?.supabaseUrl || pub.publicUrl,
        };
      });
  } catch {
    return [];
  }
}

export async function getWorkerTransactionById(
  sb: SupabaseClient,
  runtime: RuntimeConfig,
  txId: string
): Promise<TransactionLogEntry | null> {
  const { data, error } = await sb
    .from('db_transaction_logs')
    .select('*')
    .eq('tx_id', txId)
    .maybeSingle();

  if (!error && data) {
    return mapRowToEntry(data as Record<string, unknown>, true);
  }

  // Fallback: search archived gzip backups in Supabase Storage so archived deletes can still be rolled back
  const bucket = runtime.supabase.bucket;
  if (!bucket) return null;
  const backups = await listWorkerBackupArchives(sb, runtime);
  for (const b of backups) {
    try {
      const { data: blob, error: dlErr } = await sb.storage
        .from(bucket)
        .download(`${BACKUP_FOLDER}/${b.filename}`);
      if (dlErr || !blob) continue;
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const jsonText = await gunzipToString(bytes);
      const parsed = JSON.parse(jsonText) as { entries?: TransactionLogEntry[] };
      const found = (parsed.entries || []).find((e) => e.txId === txId);
      if (found) return found;
    } catch {
      // Ignore unreadable archive
    }
  }

  return null;
}

export async function getWorkerTransactionSystemStatus(
  sb: SupabaseClient,
  runtime: RuntimeConfig
): Promise<TransactionSystemStatus> {
  let activeEntryCount = 0;
  let oldestEntryTimestamp: string | null = null;
  let estimatedLedgerBytes = 0;

  try {
    const [countRes, oldestRes] = await Promise.all([
      sb.from('db_transaction_logs').select('tx_id', { count: 'exact', head: true }),
      sb
        .from('db_transaction_logs')
        .select('created_at')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle(),
    ]);

    if (!countRes.error && typeof countRes.count === 'number') {
      activeEntryCount = countRes.count;
      // Approximate JSON row footprint (~1.4 KB average with snapshots)
      estimatedLedgerBytes = activeEntryCount * 1400;
    }
    if (!oldestRes.error && oldestRes.data?.created_at) {
      oldestEntryTimestamp = String(oldestRes.data.created_at);
    }
  } catch {
    // Table may not exist yet
  }

  const oldestEntryAgeDays = oldestEntryTimestamp
    ? Math.round(
        ((Date.now() - new Date(oldestEntryTimestamp).getTime()) / (1000 * 60 * 60 * 24)) * 100
      ) / 100
    : 0;

  const ledgerSizeMb = Math.round((estimatedLedgerBytes / (1024 * 1024)) * 1000) / 1000;
  const backups = await listWorkerBackupArchives(sb, runtime);
  const totalBackupBytes = backups.reduce((acc, b) => acc + (b.sizeBytes || 0), 0);

  // Supabase Free Storage quota reference (1 GB) for visual indicator on serverless runtime
  const cloudQuotaBytes = 1024 * 1024 * 1024;
  const usedBytes = estimatedLedgerBytes + totalBackupBytes;
  const usedPercent = Math.min(Math.round((usedBytes / cloudQuotaBytes) * 10000) / 100, 100);

  return {
    activeEntryCount,
    ledgerSizeBytes: estimatedLedgerBytes,
    ledgerSizeMb,
    maxLogMb: runtime.tx.maxLogMb,
    oldestEntryTimestamp,
    oldestEntryAgeDays,
    archiveAfterDays: runtime.tx.archiveAfterDays,
    disk: {
      path: `supabase://${runtime.supabase.bucket || 'segarledger-uploads'}/${BACKUP_FOLDER}`,
      totalBytes: cloudQuotaBytes,
      freeBytes: Math.max(cloudQuotaBytes - usedBytes, 0),
      usedBytes,
      usedPercent,
      thresholdPercent: runtime.tx.diskThresholdPercent,
      isNearFull: usedPercent >= runtime.tx.diskThresholdPercent,
    },
    backups,
  };
}

export async function runWorkerTransactionBackup(
  sb: SupabaseClient,
  runtime: RuntimeConfig,
  options?: { pruneAfterManual?: boolean }
): Promise<{
  archived: boolean;
  reason: string;
  entryCount: number;
  remainingActiveCount: number;
  backup?: BackupArchiveInfo;
}> {
  const bucket = runtime.supabase.bucket;
  if (!bucket) {
    throw new Error('SUPABASE_STORAGE_BUCKET belum dikonfigurasi untuk menyimpan arsip backup.');
  }

  const { data, error } = await sb
    .from('db_transaction_logs')
    .select('*')
    .order('created_at', { ascending: true })
    .limit(5000);

  if (error) {
    if (isMissingTableError(error)) {
      return {
        archived: false,
        reason: 'table_not_initialized',
        entryCount: 0,
        remainingActiveCount: 0,
      };
    }
    throw new Error(`Gagal membaca db_transaction_logs: ${error.message}`);
  }

  const entries = (data || []).map((row) => mapRowToEntry(row as Record<string, unknown>, true));
  if (entries.length === 0) {
    return {
      archived: false,
      reason: 'manual_empty',
      entryCount: 0,
      remainingActiveCount: 0,
    };
  }

  const now = new Date();
  const stamp = now.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const filename = `tx-backup-${stamp}-manual.json.gz`;

  const archivePayload = {
    version: 1,
    service: runtime.serviceName,
    archivedAt: now.toISOString(),
    reason: 'manual',
    entryCount: entries.length,
    fromTimestamp: entries[0]?.timestamp,
    toTimestamp: entries[entries.length - 1]?.timestamp,
    entries,
  };

  const compressed = await gzipString(JSON.stringify(archivePayload));
  const { url } = await uploadBytesToSupabaseStorage(
    sb,
    bucket,
    compressed,
    filename,
    'application/gzip',
    BACKUP_FOLDER
  );

  const info: BackupArchiveInfo = {
    filename,
    sizeBytes: compressed.byteLength,
    createdAt: now.toISOString(),
    reason: 'manual',
    entryCount: entries.length,
    supabaseUrl: url,
  };

  try {
    const idx = await readBackupIndexFromStorage(sb, bucket);
    idx[filename] = info;
    await writeBackupIndexToStorage(sb, bucket, idx);
  } catch {
    // Non-fatal if metadata index fails
  }

  const prune = Boolean(options?.pruneAfterManual);
  if (prune) {
    const ids = entries.map((e) => e.txId);
    const chunkSize = 200;
    for (let i = 0; i < ids.length; i += chunkSize) {
      await sb.from('db_transaction_logs').delete().in('tx_id', ids.slice(i, i + chunkSize));
    }
  }

  return {
    archived: true,
    reason: 'manual',
    entryCount: entries.length,
    remainingActiveCount: prune ? 0 : entries.length,
    backup: info,
  };
}

export async function downloadWorkerBackupArchive(
  sb: SupabaseClient,
  runtime: RuntimeConfig,
  filename: string
): Promise<{ bytes: Uint8Array<ArrayBuffer>; safeName: string } | null> {
  const bucket = runtime.supabase.bucket;
  if (!bucket) return null;

  // Strict filename validation to prevent path traversal
  if (!/^[a-zA-Z0-9._-]+\.json\.gz$/.test(filename) || filename.includes('..')) {
    return null;
  }

  const { data, error } = await sb.storage
    .from(bucket)
    .download(`${BACKUP_FOLDER}/${filename}`);

  if (error || !data) return null;
  return {
    bytes: new Uint8Array(await data.arrayBuffer()),
    safeName: filename,
  };
}
