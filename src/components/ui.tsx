import React, { useEffect } from 'react';
import { Eye, Pencil, Trash2, X, AlertTriangle, Search } from 'lucide-react';

export function SearchInput({
  value,
  onChange,
  placeholder = 'Cari data...',
  className = '',
}: {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div
      className={`relative flex items-center rounded-xl border border-[#DCD5C9] bg-[#F9F7F3] focus-within:bg-white focus-within:border-[#181715] focus-within:ring-2 focus-within:ring-[#181715]/10 transition-all ${className}`}
    >
      <Search className="w-4 h-4 text-[#8A8379] absolute left-3.5 pointer-events-none" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full bg-transparent pl-10 pr-9 py-2 text-sm text-[#181715] placeholder:text-[#9A9489] focus:outline-none"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          className="absolute right-2.5 p-1 rounded-md text-[#8A8379] hover:text-[#181715] hover:bg-[#ECE7DE] transition cursor-pointer"
          title="Hapus pencarian"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  size = 'lg',
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    // Bersihkan sisa sorotan teks browser agar modal tidak pernah muncul tersorot biru
    try {
      window.getSelection()?.removeAllRanges();
    } catch {
      // ignore
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const sizeClass = {
    sm: 'max-w-md',
    md: 'max-w-xl',
    lg: 'max-w-3xl',
    xl: 'max-w-5xl',
    '2xl': 'max-w-6xl',
  }[size];

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#181715]/55 backdrop-blur-[2px] p-4 overflow-y-auto select-none"
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className={`relative w-full ${sizeClass} bg-white rounded-3xl shadow-2xl border border-[#DDD7CD] flex flex-col max-h-[92vh] select-text`}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#ECE7DE] no-print select-none">
          <div>
            <h3 className="text-lg font-bold text-[#181715] tracking-tight">{title}</h3>
            {subtitle && <p className="text-xs text-[#6C665E] mt-0.5">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#8A8379] hover:text-[#181715] hover:bg-[#F5F2EC] transition cursor-pointer"
            title="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="px-6 py-5 overflow-y-auto flex-1">{children}</div>
        {footer && (
          <div className="px-6 py-4 border-t border-[#ECE7DE] bg-[#F9F7F3] rounded-b-3xl flex items-center justify-end gap-2.5 no-print select-none">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title = 'Konfirmasi Hapus Data',
  confirmLabel = 'Ya, Hapus',
  message,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title?: string;
  confirmLabel?: string;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      size="sm"
      footer={
        <>
          <button
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium rounded-xl border border-[#DCD5C9] text-[#47423B] hover:bg-[#ECE7DE] transition cursor-pointer"
          >
            Batal
          </button>
          <button
            onClick={onConfirm}
            className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#9E2A2B] text-white hover:bg-[#822122] transition cursor-pointer"
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        <div className="p-2.5 rounded-xl bg-[#FCECEC] text-[#9E2A2B] shrink-0">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <p className="text-sm text-[#47423B] leading-relaxed">{message}</p>
      </div>
    </Modal>
  );
}

export type BadgeColor = 'emerald' | 'amber' | 'rose' | 'blue' | 'indigo' | 'slate' | 'orange';

export function Badge({
  children,
  color = 'slate',
}: {
  children: React.ReactNode;
  color?: BadgeColor;
}) {
  const styles: Record<BadgeColor, string> = {
    emerald: 'bg-[#E8F0EA] text-[#234B31] border-[#CBE0D1]',
    amber: 'bg-[#FBF0E6] text-[#9A4D1A] border-[#F0D5BC]',
    orange: 'bg-[#FBF0E6] text-[#9A4D1A] border-[#F0D5BC]',
    rose: 'bg-[#FCECEC] text-[#9E2A2B] border-[#F2C9C9]',
    blue: 'bg-[#EEF2F6] text-[#2F4858] border-[#D5DFE8]',
    indigo: 'bg-[#EFECE6] text-[#3E3933] border-[#DCD5C9]',
    slate: 'bg-[#F3EFE8] text-[#524C44] border-[#E2DCD2]',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold border whitespace-nowrap ${styles[color]}`}
    >
      {children}
    </span>
  );
}

export function ActionButtons({
  onView,
  onEdit,
  onDelete,
  extra,
}: {
  onView?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  extra?: React.ReactNode;
}) {
  return (
    <div className="inline-flex items-center gap-1">
      {extra}
      {onView && (
        <button
          onClick={onView}
          className="p-1.5 rounded-lg text-[#6C665E] hover:text-[#2C553A] hover:bg-[#E8F0EA] transition cursor-pointer"
          title="Lihat Detail"
        >
          <Eye className="w-4 h-4" />
        </button>
      )}
      {onEdit && (
        <button
          onClick={onEdit}
          className="p-1.5 rounded-lg text-[#6C665E] hover:text-[#181715] hover:bg-[#ECE7DE] transition cursor-pointer"
          title="Edit Data"
        >
          <Pencil className="w-4 h-4" />
        </button>
      )}
      {onDelete && (
        <button
          onClick={onDelete}
          className="p-1.5 rounded-lg text-[#6C665E] hover:text-[#9E2A2B] hover:bg-[#FCECEC] transition cursor-pointer"
          title="Hapus Data"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export function StatCard({
  label,
  value,
  subtext,
  icon,
  accent = 'emerald',
}: {
  label: string;
  value: string;
  subtext?: string;
  icon: React.ReactNode;
  accent?: 'emerald' | 'blue' | 'amber' | 'rose' | 'indigo';
}) {
  const accentBg = {
    emerald: 'bg-[#E8F0EA] text-[#2C553A]',
    blue: 'bg-[#EEF2F6] text-[#2F4858]',
    amber: 'bg-[#FBF0E6] text-[#9A4D1A]',
    rose: 'bg-[#FCECEC] text-[#9E2A2B]',
    indigo: 'bg-[#ECE7DE] text-[#181715]',
  }[accent];

  return (
    <div className="bg-white rounded-2xl border border-[#E2DCD2] p-5 transition-colors hover:border-[#CFC8BC]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6C665E] truncate">
            {label}
          </p>
          <p className="text-2xl font-bold text-[#181715] mt-2 tabular-nums tracking-tight truncate">
            {value}
          </p>
          {subtext && <p className="text-xs text-[#6C665E] mt-1.5 truncate">{subtext}</p>}
        </div>
        <div className={`p-2.5 rounded-xl shrink-0 ${accentBg}`}>{icon}</div>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="text-center py-12 px-4">
      <p className="text-base font-semibold text-[#181715]">{title}</p>
      <p className="text-sm text-[#6C665E] mt-1 max-w-md mx-auto">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SectionHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-[#E2DCD2] mb-6">
      <div>
        <h1 className="text-2xl font-bold text-[#181715] tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-[#6C665E] mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}
