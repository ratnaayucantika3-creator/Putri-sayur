import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  BackupArchiveInfo,
  DiskHealthInfo,
  TransactionAction,
  TransactionLogEntry,
  TransactionStatus,
  TransactionSystemStatus,
} from '../shared/types';
import { config } from './config';
import { logger } from './logger';
import { getSupabaseAdmin, uploadToSupabaseStorage } from './supabase';

const LEDGER_FILENAME = 'tx-ledger.ndjson';
const BACKUP_META_FILENAME = 'backup-index.json';

function ensureDirs(): void {
  if (!fs.existsSync(config.txDir)) fs.mkdirSync(config.txDir, { recursive: true });
  if (!fs.existsSync(config.backupDir)) fs.mkdirSync(config.backupDir, { recursive: true });
}

function getLedgerPath(): string {
  return path.join(config.txDir, LEDGER_FILENAME);
}

function getBackupIndexPath(): string {
  return path.join(config.backupDir, BACKUP_META_FILENAME);
}

// ============================================================================
// DISK MONITORING (Native Node fs.statfsSync)
// ============================================================================

export function getDiskHealth(): DiskHealthInfo {
  ensureDirs();
  try {
    const stat = fs.statfsSync(config.backupDir);
    const totalBytes = Number(stat.blocks) * Number(stat.bsize);
    const freeBytes = Number(stat.bavail) * Number(stat.bsize);
    const usedBytes = Math.max(totalBytes - freeBytes, 0);
    const usedPercent = totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 10000) / 100 : 0;
    return {
      path: config.backupDir,
      totalBytes,
      freeBytes,
      usedBytes,
      usedPercent,
      thresholdPercent: config.tx.diskThresholdPercent,
      isNearFull: usedPercent >= config.tx.diskThresholdPercent,
    };
  } catch (err) {
    logger.warn('tx.disk_stat_failed', {
      path: config.backupDir,
      reason: err instanceof Error ? err.message : String(err),
    });
    return {
      path: config.backupDir,
      totalBytes: 0,
      freeBytes: 0,
      usedBytes: 0,
      usedPercent: 0,
      thresholdPercent: config.tx.diskThresholdPercent,
      isNearFull: false,
    };
  }
}

// ============================================================================
// LEDGER STORAGE (Append-only NDJSON + optional Supabase mirror)
// ============================================================================

let ledgerLock: Promise<unknown> = Promise.resolve();

function serializeLedgerTask<T>(fn: () => Promise<T> | T): Promise<T> {
  const next = ledgerLock.then(fn, fn);
  ledgerLock = next.catch(() => {});
  return next;
}

function readAllLedgerEntriesSync(): TransactionLogEntry[] {
  ensureDirs();
  const ledgerPath = getLedgerPath();
  if (!fs.existsSync(ledgerPath)) return [];

  const content = fs.readFileSync(ledgerPath, 'utf-8');
  const map = new Map<string, TransactionLogEntry>();

  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed) as TransactionLogEntry;
      if (parsed.txId) {
        // Later lines for the same txId override earlier status (e.g. COMMITTED -> ROLLED_BACK)
        map.set(parsed.txId, parsed);
      }
    } catch {
      // Skip malformed line without corrupting rest of ledger
    }
  }

  return Array.from(map.values()).sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}

function rewriteLedgerEntriesSync(entries: TransactionLogEntry[]): void {
  ensureDirs();
  const ledgerPath = getLedgerPath();
  const tmpPath = `${ledgerPath}.${process.pid}.${Date.now()}.tmp`;
  const lines = entries.map((e) => JSON.stringify(e)).join('\n');
  fs.writeFileSync(tmpPath, lines ? `${lines}\n` : '', 'utf-8');
  fs.renameSync(tmpPath, ledgerPath);
}

async function mirrorTransactionToSupabase(
  sb: SupabaseClient | null,
  entry: TransactionLogEntry
): Promise<void> {
  if (!sb) return;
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
    if (error && error.code !== '42P01' && error.code !== 'PGRST205') {
      logger.warn('tx.supabase_mirror_warn', {
        txId: entry.txId,
        code: error.code,
        message: error.message,
      });
    }
  } catch (err) {
    logger.warn('tx.supabase_mirror_exception', {
      txId: entry.txId,
      message: err instanceof Error ? err.message : String(err),
    });
  }
}

export async function recordTransaction(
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
  },
  supabaseClient?: SupabaseClient | null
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

  await serializeLedgerTask(() => {
    ensureDirs();
    fs.appendFileSync(getLedgerPath(), `${JSON.stringify(entry)}\n`, 'utf-8');
  });

  // Non-blocking mirror to Supabase transaction table if available
  void mirrorTransactionToSupabase(supabaseClient ?? getSupabaseAdmin(), entry);

  // Trigger throttled auto-backup check (monthly retention or disk pressure)
  scheduleThrottledBackupCheck();

  return entry;
}

export async function markTransactionRolledBack(
  txId: string,
  rollbackTxId: string,
  supabaseClient?: SupabaseClient | null
): Promise<TransactionLogEntry | null> {
  const updated = await serializeLedgerTask(() => {
    const entries = readAllLedgerEntriesSync();
    const target = entries.find((e) => e.txId === txId);
    if (!target) return null;
    target.status = 'ROLLED_BACK';
    target.rolledBackAt = new Date().toISOString();
    target.rollbackTxId = rollbackTxId;
    fs.appendFileSync(getLedgerPath(), `${JSON.stringify(target)}\n`, 'utf-8');
    return target;
  });

  if (updated) {
    void mirrorTransactionToSupabase(supabaseClient ?? getSupabaseAdmin(), updated);
  }
  return updated;
}

export function listTransactions(filters?: {
  collection?: string;
  action?: string;
  status?: string;
  limit?: number;
  includeSnapshots?: boolean;
}): TransactionLogEntry[] {
  const entries = readAllLedgerEntriesSync();
  const limit = Math.min(Math.max(filters?.limit || 100, 1), 1000);

  const filtered = entries
    .filter((e) => {
      if (filters?.collection && filters.collection !== 'ALL' && e.collection !== filters.collection) {
        return false;
      }
      if (filters?.action && filters.action !== 'ALL' && e.action !== filters.action) {
        return false;
      }
      if (filters?.status && filters.status !== 'ALL' && e.status !== filters.status) {
        return false;
      }
      return true;
    })
    .reverse()
    .slice(0, limit);

  if (filters?.includeSnapshots) return filtered;
  return filtered.map(({ before, after, ...rest }) => rest);
}

export function getTransactionById(txId: string): TransactionLogEntry | null {
  const entries = readAllLedgerEntriesSync();
  const found = entries.find((e) => e.txId === txId);
  if (found) return found;

  // Fallback: also search inside archived gzip backups so even archived deletes can be rolled back!
  const backups = listBackupArchives();
  for (const b of backups) {
    const archivePath = path.join(config.backupDir, b.filename);
    if (!fs.existsSync(archivePath)) continue;
    try {
      const gunzipped = zlib.gunzipSync(fs.readFileSync(archivePath)).toString('utf-8');
      const payload = JSON.parse(gunzipped) as { entries?: TransactionLogEntry[] };
      const inArchive = (payload.entries || []).find((e) => e.txId === txId);
      if (inArchive) return inArchive;
    } catch {
      // ignore corrupted archive
    }
  }
  return null;
}

// ============================================================================
// BACKUP ARCHIVES (1-MONTH RETENTION + DISK PRESSURE AUTO-ARCHIVING)
// ============================================================================

function readBackupIndexSync(): Record<string, BackupArchiveInfo> {
  ensureDirs();
  const idxPath = getBackupIndexPath();
  if (!fs.existsSync(idxPath)) return {};
  try {
    return JSON.parse(fs.readFileSync(idxPath, 'utf-8')) as Record<string, BackupArchiveInfo>;
  } catch {
    return {};
  }
}

function writeBackupIndexSync(idx: Record<string, BackupArchiveInfo>): void {
  ensureDirs();
  const idxPath = getBackupIndexPath();
  const tmpPath = `${idxPath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(idx, null, 2), 'utf-8');
  fs.renameSync(tmpPath, idxPath);
}

export function listBackupArchives(): BackupArchiveInfo[] {
  ensureDirs();
  const index = readBackupIndexSync();
  const files = fs
    .readdirSync(config.backupDir)
    .filter((f) => f.endsWith('.json.gz'))
    .sort()
    .reverse();

  return files.map((filename) => {
    const fullPath = path.join(config.backupDir, filename);
    const stat = fs.statSync(fullPath);
    const meta = index[filename];
    return {
      filename,
      sizeBytes: stat.size,
      createdAt: meta?.createdAt || stat.mtime.toISOString(),
      reason: meta?.reason || 'archive',
      entryCount: meta?.entryCount ?? 0,
      supabaseUrl: meta?.supabaseUrl,
    };
  });
}

export function getBackupFilePath(filename: string): string | null {
  // Prevent path traversal
  const safeName = path.basename(filename);
  if (!safeName.endsWith('.json.gz') || safeName !== filename) return null;
  const fullPath = path.join(config.backupDir, safeName);
  return fs.existsSync(fullPath) ? fullPath : null;
}

export function getTransactionSystemStatus(): TransactionSystemStatus {
  ensureDirs();
  const entries = readAllLedgerEntriesSync();
  const ledgerPath = getLedgerPath();
  const ledgerSizeBytes = fs.existsSync(ledgerPath) ? fs.statSync(ledgerPath).size : 0;
  const ledgerSizeMb = Math.round((ledgerSizeBytes / (1024 * 1024)) * 1000) / 1000;

  const oldestEntryTimestamp = entries.length > 0 ? entries[0].timestamp : null;
  const oldestEntryAgeDays = oldestEntryTimestamp
    ? Math.round(((Date.now() - new Date(oldestEntryTimestamp).getTime()) / (1000 * 60 * 60 * 24)) * 100) /
      100
    : 0;

  return {
    activeEntryCount: entries.length,
    ledgerSizeBytes,
    ledgerSizeMb,
    maxLogMb: config.tx.maxLogMb,
    oldestEntryTimestamp,
    oldestEntryAgeDays,
    archiveAfterDays: config.tx.archiveAfterDays,
    disk: getDiskHealth(),
    backups: listBackupArchives(),
  };
}

export interface BackupRunResult {
  archived: boolean;
  reason: string;
  entryCount: number;
  remainingActiveCount: number;
  backup?: BackupArchiveInfo;
}

async function archiveEntriesToFile(
  toArchive: TransactionLogEntry[],
  remaining: TransactionLogEntry[],
  reason: string,
  pruneActive: boolean
): Promise<BackupRunResult> {
  if (toArchive.length === 0) {
    return {
      archived: false,
      reason,
      entryCount: 0,
      remainingActiveCount: remaining.length,
    };
  }

  const now = new Date();
  const stamp = now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace('T', '-')
    .slice(0, 15);
  const safeReason = reason.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `tx-backup-${stamp}-${safeReason}.json.gz`;
  const fullPath = path.join(config.backupDir, filename);

  const archivePayload = {
    version: 1,
    service: config.serviceName,
    archivedAt: now.toISOString(),
    reason,
    entryCount: toArchive.length,
    fromTimestamp: toArchive[0]?.timestamp,
    toTimestamp: toArchive[toArchive.length - 1]?.timestamp,
    entries: toArchive,
  };

  const compressed = zlib.gzipSync(Buffer.from(JSON.stringify(archivePayload), 'utf-8'), {
    level: zlib.constants.Z_BEST_COMPRESSION,
  });

  ensureDirs();
  fs.writeFileSync(fullPath, compressed);

  let supabaseUrl: string | undefined;
  if (config.tx.uploadBackupToSupabase) {
    const uploaded = await uploadToSupabaseStorage(
      compressed,
      filename,
      'application/gzip',
      'backups'
    );
    if (uploaded) supabaseUrl = uploaded;
  }

  const info: BackupArchiveInfo = {
    filename,
    sizeBytes: compressed.length,
    createdAt: now.toISOString(),
    reason,
    entryCount: toArchive.length,
    supabaseUrl,
  };

  const idx = readBackupIndexSync();
  idx[filename] = info;
  writeBackupIndexSync(idx);

  if (pruneActive) {
    rewriteLedgerEntriesSync(remaining);

    // Also prune archived txIds from Supabase db_transaction_logs to keep DB lean
    const sb = getSupabaseAdmin();
    if (sb) {
      const archivedIds = toArchive.map((e) => e.txId);
      const chunkSize = 200;
      for (let i = 0; i < archivedIds.length; i += chunkSize) {
        const chunk = archivedIds.slice(i, i + chunkSize);
        await sb.from('db_transaction_logs').delete().in('tx_id', chunk);
      }
    }
  }

  logger.dbOp({
    operation: 'BACKUP',
    collection: 'db_transaction_logs',
    storageMode: supabaseUrl ? 'supabase-storage' : 'local-json',
    durationMs: 0,
    rowCount: toArchive.length,
    meta: {
      reason,
      filename,
      compressedBytes: compressed.length,
      prunedFromActive: pruneActive,
      remainingActiveCount: pruneActive ? remaining.length : toArchive.length + remaining.length,
      supabaseUrl,
    },
  });

  return {
    archived: true,
    reason,
    entryCount: toArchive.length,
    remainingActiveCount: pruneActive ? remaining.length : toArchive.length + remaining.length,
    backup: info,
  };
}

export async function runAutoBackupCheck(options?: {
  manual?: boolean;
  pruneAfterManual?: boolean;
}): Promise<BackupRunResult> {
  return serializeLedgerTask(async () => {
    const entries = readAllLedgerEntriesSync();
    if (entries.length === 0) {
      return {
        archived: false,
        reason: options?.manual ? 'manual_empty' : 'no_entries',
        entryCount: 0,
        remainingActiveCount: 0,
      };
    }

    // Manual backup archives all current entries
    if (options?.manual) {
      const prune = Boolean(options.pruneAfterManual);
      return archiveEntriesToFile(entries, prune ? [] : entries, 'manual', prune);
    }

    const disk = getDiskHealth();
    const ledgerPath = getLedgerPath();
    const ledgerSizeMb = fs.existsSync(ledgerPath)
      ? fs.statSync(ledgerPath).size / (1024 * 1024)
      : 0;

    // Trigger 1: Disk nearing capacity (>= TX_DISK_THRESHOLD_PERCENT) or ledger file too large (>= TX_MAX_LOG_MB)
    if (disk.isNearFull || ledgerSizeMb >= config.tx.maxLogMb) {
      const reason = disk.isNearFull ? 'disk_pressure' : 'log_size_limit';
      const cutIndex = Math.max(1, Math.floor(entries.length * 0.8));
      const toArchive = entries.slice(0, cutIndex);
      const remaining = entries.slice(cutIndex);
      logger.warn('tx.auto_backup_triggered', {
        reason,
        diskUsedPercent: disk.usedPercent,
        diskThresholdPercent: disk.thresholdPercent,
        ledgerSizeMb: Math.round(ledgerSizeMb * 100) / 100,
        maxLogMb: config.tx.maxLogMb,
        archivingCount: toArchive.length,
      });
      return archiveEntriesToFile(toArchive, remaining, reason, true);
    }

    // Trigger 2: Entries older than 1 month (TX_ARCHIVE_AFTER_DAYS, default 30 days)
    const cutoffMs = Date.now() - config.tx.archiveAfterDays * 24 * 60 * 60 * 1000;
    const expired = entries.filter((e) => new Date(e.timestamp).getTime() <= cutoffMs);
    if (expired.length > 0) {
      const remaining = entries.filter((e) => new Date(e.timestamp).getTime() > cutoffMs);
      logger.info('tx.auto_backup_triggered', {
        reason: 'monthly_retention',
        archiveAfterDays: config.tx.archiveAfterDays,
        archivingCount: expired.length,
        remainingCount: remaining.length,
      });
      return archiveEntriesToFile(expired, remaining, 'monthly_retention', true);
    }

    return {
      archived: false,
      reason: 'within_policy',
      entryCount: 0,
      remainingActiveCount: entries.length,
    };
  });
}

let lastThrottledCheckAt = 0;

function scheduleThrottledBackupCheck(): void {
  const now = Date.now();
  const minIntervalMs = 5 * 60 * 1000; // Check at most every 5 minutes on write bursts
  if (now - lastThrottledCheckAt < minIntervalMs) return;
  lastThrottledCheckAt = now;
  void runAutoBackupCheck().catch((err) => {
    logger.error('tx.auto_backup_failed', err);
  });
}

let backupIntervalHandle: NodeJS.Timeout | null = null;

export function startBackupScheduler(): void {
  if (backupIntervalHandle) return;
  const intervalMs = config.tx.backupCheckIntervalMinutes * 60 * 1000;
  // Run an initial non-blocking check at startup
  void runAutoBackupCheck().catch((err) => {
    logger.error('tx.startup_backup_check_failed', err);
  });
  backupIntervalHandle = setInterval(() => {
    void runAutoBackupCheck().catch((err) => {
      logger.error('tx.scheduled_backup_check_failed', err);
    });
  }, intervalMs);
  backupIntervalHandle.unref();
}
