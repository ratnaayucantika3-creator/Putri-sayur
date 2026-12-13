import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Download,
  HardDrive,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../api';
import { Badge, ConfirmDialog } from './ui';
import type { TransactionLogEntry, TransactionSystemStatus } from '../../shared/types';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = bytes;
  let i = 0;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i++;
  }
  return `${val.toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function TransactionHistoryPanel({
  onAfterRollback,
}: {
  onAfterRollback: (message: string, type?: 'ok' | 'err') => Promise<void> | void;
}) {
  const [transactions, setTransactions] = useState<TransactionLogEntry[]>([]);
  const [status, setStatus] = useState<TransactionSystemStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState('ALL');
  const [rollbackTarget, setRollbackTarget] = useState<TransactionLogEntry | null>(null);
  const [rollingBack, setRollingBack] = useState(false);
  const [backingUp, setBackingUp] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getTransactions({
        action: actionFilter !== 'ALL' ? actionFilter : undefined,
        limit: 120,
      });
      setTransactions(res.transactions);
      setStatus(res.status);
    } catch (err) {
      await onAfterRollback(
        err instanceof Error ? err.message : 'Gagal memuat riwayat transaksi.',
        'err'
      );
    } finally {
      setLoading(false);
    }
  }, [actionFilter, onAfterRollback]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleConfirmRollback = async () => {
    if (!rollbackTarget) return;
    setRollingBack(true);
    try {
      await api.rollbackTransaction(rollbackTarget.txId);
      setRollbackTarget(null);
      await loadData();
      await onAfterRollback(`Rollback berhasil: ${rollbackTarget.summary}`, 'ok');
    } catch (err) {
      await onAfterRollback(
        err instanceof Error ? err.message : 'Gagal melakukan rollback transaksi.',
        'err'
      );
    } finally {
      setRollingBack(false);
    }
  };

  const handleManualBackup = async (pruneAfterManual: boolean) => {
    setBackingUp(true);
    try {
      const res = await api.triggerTransactionBackup(pruneAfterManual);
      await loadData();
      if (res.archived && res.backup) {
        await onAfterRollback(
          `Backup transaksi tersimpan: ${res.backup.filename} (${res.entryCount} transaksi)`,
          'ok'
        );
      } else {
        await onAfterRollback('Belum ada transaksi aktif untuk dibackup.', 'ok');
      }
    } catch (err) {
      await onAfterRollback(
        err instanceof Error ? err.message : 'Gagal membuat file backup transaksi.',
        'err'
      );
    } finally {
      setBackingUp(false);
    }
  };

  const actionColor = (action: string): 'rose' | 'emerald' | 'amber' | 'blue' | 'slate' => {
    if (action === 'DELETE' || action === 'RESET') return 'rose';
    if (action === 'CREATE') return 'emerald';
    if (action === 'UPDATE' || action === 'PROFILE_UPDATE') return 'blue';
    if (action === 'ROLLBACK') return 'amber';
    return 'slate';
  };

  return (
    <div className="space-y-4">
      {/* Status Disk & Auto-Backup Policy Cards */}
      {status && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <div className="bg-[#181715] text-white rounded-2xl p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-[#A8A298]">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <HardDrive className="w-3.5 h-3.5 text-[#A3D9B1]" /> Kapasitas Disk Backup
              </span>
              <span className="font-mono font-bold text-white">{status.disk.usedPercent}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
              <div
                className={`h-full transition-all ${
                  status.disk.isNearFull ? 'bg-[#E56B6F]' : 'bg-[#86B896]'
                }`}
                style={{ width: `${Math.min(status.disk.usedPercent, 100)}%` }}
              />
            </div>
            <p className="text-[11px] text-[#CFC8BC]">
              Sisa kosong: <strong>{formatBytes(status.disk.freeBytes)}</strong> • Auto-backup aktif
              saat disk ≥ {status.disk.thresholdPercent}% atau log ≥ {status.maxLogMb} MB.
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-[#E2DCD2] p-4 space-y-1.5">
            <p className="text-xs font-semibold text-[#6C665E] flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#2C553A]" /> Retensi Transaksi Aktif
            </p>
            <p className="text-xl font-mono font-bold text-[#181715]">
              {status.activeEntryCount}{' '}
              <span className="text-xs font-sans font-normal text-[#6C665E]">
                transaksi ({formatBytes(status.ledgerSizeBytes)})
              </span>
            </p>
            <p className="text-[11px] text-[#6C665E]">
              Umur log tertua: <strong>{status.oldestEntryAgeDays} hari</strong> • Arsip otomatis
              ke file <code className="font-mono">.json.gz</code> setiap{' '}
              <strong>{status.archiveAfterDays} hari</strong> (1 bulan).
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-[#E2DCD2] p-4 flex flex-col justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[#6C665E] flex items-center gap-1.5">
                <Archive className="w-3.5 h-3.5 text-[#181715]" /> Arsip File Backup (
                {status.backups.length})
              </p>
              <p className="text-[11px] text-[#6C665E] mt-1">
                Snapshot transaksi terkompresi (.json.gz) lokal & Supabase Storage.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={backingUp}
                onClick={() => handleManualBackup(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-[#181715] text-white hover:bg-[#2F2C28] disabled:opacity-50 cursor-pointer"
              >
                <Archive className="w-3.5 h-3.5" /> {backingUp ? 'Membackup...' : 'Backup Sekarang'}
              </button>
              <button
                type="button"
                onClick={loadData}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-[#DCD5C9] text-[#47423B] hover:bg-[#F5F2EC] cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Muat Ulang
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transaction Table with 1-Click Rollback */}
      <div className="bg-white rounded-2xl border border-[#E2DCD2] overflow-hidden">
        <div className="p-4 border-b border-[#ECE7DE] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#181715]">
              Log Transaksi Database & Rollback (Anti Salah Hapus)
            </h3>
            <p className="text-xs text-[#6C665E]">
              Setiap DELETE, UPDATE, CREATE, dan RESET tercatat atomik. Klik Rollback untuk
              mengembalikan data beserta relasinya.
            </p>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {['ALL', 'DELETE', 'CREATE', 'UPDATE', 'ROLLBACK'].map((act) => (
              <button
                key={act}
                type="button"
                onClick={() => setActionFilter(act)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition cursor-pointer ${
                  actionFilter === act
                    ? 'bg-[#181715] text-white border-[#181715]'
                    : 'bg-[#F9F7F3] text-[#47423B] border-[#E2DCD2] hover:border-[#181715]'
                }`}
              >
                {act === 'ALL' ? 'Semua' : act}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#FAF8F4] text-[11px] uppercase tracking-wider text-[#6C665E] border-b border-[#ECE7DE]">
                <th className="py-3 px-4 text-left">Waktu</th>
                <th className="py-3 px-4 text-left">Aksi</th>
                <th className="py-3 px-4 text-left">Tabel & Ringkasan</th>
                <th className="py-3 px-4 text-left">Aktor / Mode</th>
                <th className="py-3 px-4 text-left">Status</th>
                <th className="py-3 px-4 text-right">Rollback</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE7DE]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-[#6C665E]">
                    Memuat riwayat transaksi...
                  </td>
                </tr>
              ) : transactions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-[#6C665E]">
                    Belum ada catatan transaksi yang sesuai filter.
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => {
                  const canRollback = tx.status === 'COMMITTED' && tx.action !== 'ROLLBACK';
                  return (
                    <tr key={tx.txId} className="hover:bg-[#FAF8F4]">
                      <td className="py-2.5 px-4 text-xs font-mono text-[#6C665E] whitespace-nowrap">
                        {formatDateTime(tx.timestamp)}
                        <div className="text-[10px] text-[#9A9489]">{tx.durationMs} ms</div>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <Badge color={actionColor(tx.action)}>{tx.action}</Badge>
                      </td>
                      <td className="py-2.5 px-4">
                        <p className="font-semibold text-[#181715] text-xs">{tx.summary}</p>
                        <p className="text-[11px] font-mono text-[#8A8379]">
                          {tx.collection} • tx:{tx.txId.slice(0, 8)}
                        </p>
                        {tx.errorMessage && (
                          <p className="text-[11px] text-[#9E2A2B] mt-0.5 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3 shrink-0" /> {tx.errorMessage}
                          </p>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-[#47423B] whitespace-nowrap">
                        <div className="font-semibold">{tx.actor}</div>
                        <div className="text-[10px] font-mono text-[#8A8379]">{tx.storageMode}</div>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <Badge
                          color={
                            tx.status === 'COMMITTED'
                              ? 'emerald'
                              : tx.status === 'ROLLED_BACK'
                                ? 'amber'
                                : 'rose'
                          }
                        >
                          {tx.status}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        {canRollback ? (
                          <button
                            type="button"
                            onClick={() => setRollbackTarget(tx)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-[#FDF4E7] text-[#8F520B] border border-[#EED3AC] hover:bg-[#fae8ce] cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Rollback
                          </button>
                        ) : (
                          <span className="text-xs text-[#9A9489]">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Daftar File Backup Terkompresi */}
      {status && status.backups.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#E2DCD2] overflow-hidden">
          <div className="p-4 border-b border-[#ECE7DE]">
            <h3 className="text-sm font-bold text-[#181715]">
              File Arsip Backup Transaksi (.json.gz)
            </h3>
          </div>
          <div className="divide-y divide-[#ECE7DE]">
            {status.backups.map((b) => (
              <div
                key={b.filename}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[#FAF8F4]"
              >
                <div>
                  <p className="text-xs font-mono font-bold text-[#181715]">{b.filename}</p>
                  <p className="text-[11px] text-[#6C665E]">
                    {formatDateTime(b.createdAt)} • {b.entryCount} transaksi •{' '}
                    {formatBytes(b.sizeBytes)} • Pemicu: <strong>{b.reason}</strong>
                  </p>
                </div>
                <a
                  href={api.getBackupDownloadUrl(b.filename)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-[#DCD5C9] text-[#181715] hover:bg-[#F5F2EC]"
                >
                  <Download className="w-3.5 h-3.5" /> Download
                </a>
              </div>
            ))}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!rollbackTarget}
        title="Konfirmasi Rollback Transaksi"
        confirmLabel="Ya, Rollback"
        message={
          rollbackTarget
            ? `Yakin ingin rollback [${rollbackTarget.action}] "${rollbackTarget.summary}"? Data akan dikembalikan persis seperti sebelum transaksi tersebut dijalankan.`
            : ''
        }
        onCancel={() => !rollingBack && setRollbackTarget(null)}
        onConfirm={handleConfirmRollback}
      />
    </div>
  );
}
