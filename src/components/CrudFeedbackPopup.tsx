import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Sparkles,
  Trash2,
  RotateCcw,
  AlertTriangle,
  Radio,
  X,
} from 'lucide-react';

export type CrudPopupKind = 'create' | 'update' | 'delete' | 'rollback' | 'sync' | 'error';

export interface CrudPopupState {
  id: number;
  kind: CrudPopupKind;
  title: string;
  message: string;
  undoTxId?: string;
  durationMs?: number;
}

const STYLE_MAP: Record<
  CrudPopupKind,
  {
    accentBar: string;
    iconWrap: string;
    badgeBg: string;
    badgeText: string;
    badgeLabel: string;
    progressBar: string;
  }
> = {
  create: {
    accentBar: 'from-[#059669] to-[#34D399]',
    iconWrap: 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]',
    badgeBg: 'bg-[#ECFDF5]',
    badgeText: 'text-[#047857]',
    badgeLabel: 'TERSIMPAN',
    progressBar: 'bg-[#059669]',
  },
  update: {
    accentBar: 'from-[#2563EB] to-[#60A5FA]',
    iconWrap: 'bg-[#EFF6FF] text-[#2563EB] border-[#BFDBFE]',
    badgeBg: 'bg-[#EFF6FF]',
    badgeText: 'text-[#1D4ED8]',
    badgeLabel: 'DIPERBARUI',
    progressBar: 'bg-[#2563EB]',
  },
  delete: {
    accentBar: 'from-[#DC2626] to-[#F87171]',
    iconWrap: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]',
    badgeBg: 'bg-[#FEF2F2]',
    badgeText: 'text-[#DC2626]',
    badgeLabel: 'DIHAPUS',
    progressBar: 'bg-[#DC2626]',
  },
  rollback: {
    accentBar: 'from-[#059669] to-[#10B981]',
    iconWrap: 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]',
    badgeBg: 'bg-[#ECFDF5]',
    badgeText: 'text-[#047857]',
    badgeLabel: 'ROLLBACK',
    progressBar: 'bg-[#059669]',
  },
  sync: {
    accentBar: 'from-[#0D9488] to-[#2DD4BF]',
    iconWrap: 'bg-[#F0FDFA] text-[#0D9488] border-[#99F6E4]',
    badgeBg: 'bg-[#F0FDFA]',
    badgeText: 'text-[#0F766E]',
    badgeLabel: 'REALTIME',
    progressBar: 'bg-[#0D9488]',
  },
  error: {
    accentBar: 'from-[#DC2626] to-[#EF4444]',
    iconWrap: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]',
    badgeBg: 'bg-[#FEF2F2]',
    badgeText: 'text-[#DC2626]',
    badgeLabel: 'GAGAL',
    progressBar: 'bg-[#DC2626]',
  },
};

export function CrudFeedbackPopup({
  popup,
  onClose,
  onRollback,
}: {
  popup: CrudPopupState | null;
  onClose: () => void;
  onRollback?: (txId: string) => void;
}) {
  const [paused, setPaused] = useState(false);

  const duration =
    popup?.durationMs ??
    (popup?.kind === 'error'
      ? 3800
      : popup?.kind === 'delete' && popup?.undoTxId
        ? 3200
        : 2200);

  useEffect(() => {
    if (!popup || paused) return;
    const timer = setTimeout(() => {
      onClose();
    }, duration);
    return () => clearTimeout(timer);
  }, [popup, paused, duration, onClose]);

  if (!popup) return null;

  const theme = STYLE_MAP[popup.kind];
  const badgeText =
    popup.kind === 'create'
      ? 'TERSIMPAN'
      : theme.badgeLabel;

  const Icon =
    popup.kind === 'create'
      ? Sparkles
      : popup.kind === 'update'
        ? CheckCircle2
        : popup.kind === 'delete'
          ? Trash2
          : popup.kind === 'rollback'
            ? RotateCcw
            : popup.kind === 'sync'
              ? Radio
              : AlertTriangle;

  return (
    <div
      key={popup.id}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="fixed top-4 right-4 left-4 sm:left-auto sm:w-[400px] z-[100] no-print animate-popup-in"
    >
      <div className="relative overflow-hidden rounded-2xl bg-white/95 backdrop-blur-xl border border-[#E2E8F0] shadow-[0_20px_50px_rgba(15,23,42,0.14)]">
        <div className={`h-1 w-full bg-gradient-to-r ${theme.accentBar}`} />

        <div className="p-4 flex items-start gap-3.5">
          <div
            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 shadow-xs ${theme.iconWrap}`}
          >
            <Icon className="w-5 h-5" />
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2">
              <span
                className={`px-1.5 py-0.5 rounded-md font-mono text-[9px] font-bold tracking-wider uppercase ${theme.badgeBg} ${theme.badgeText}`}
              >
                {badgeText}
              </span>
              <h4 className="text-sm font-bold text-[#0F172A] truncate">{popup.title}</h4>
            </div>
            <p className="text-xs text-[#475569] leading-relaxed">{popup.message}</p>

            {popup.kind === 'delete' && popup.undoTxId && onRollback && (
              <div className="pt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onRollback(popup.undoTxId!);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0F172A] text-white text-xs font-semibold hover:bg-[#059669] transition cursor-pointer shadow-xs"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Batalkan (Rollback)
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-[#94A3B8] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition cursor-pointer shrink-0"
            title="Tutup notifikasi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="h-[3px] w-full bg-[#F1F5F9] overflow-hidden">
          <div
            className={`h-full origin-left ${theme.progressBar}`}
            style={{
              animation: `popup-countdown ${duration}ms linear forwards`,
              animationPlayState: paused ? 'paused' : 'running',
            }}
          />
        </div>
      </div>
    </div>
  );
}
