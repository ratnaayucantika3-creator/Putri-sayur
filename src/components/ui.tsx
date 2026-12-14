import React, { useEffect, useRef } from 'react';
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
      className={`relative flex items-center rounded-xl border border-[#CBD5E1] bg-white focus-within:border-[#059669] focus-within:ring-2 focus-within:ring-[#059669]/15 transition-all ${className}`}
    >
      <Search className="w-4 h-4 text-[#94A3B8] absolute left-3.5 pointer-events-none" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full bg-transparent pl-10 pr-9 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          className="absolute right-2.5 p-1 rounded-md text-[#94A3B8] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition cursor-pointer"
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
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const activeEl = document.activeElement;
    const isTypingInInput =
      activeEl instanceof HTMLInputElement ||
      activeEl instanceof HTMLTextAreaElement ||
      activeEl instanceof HTMLSelectElement;
    if (!isTypingInInput) {
      try {
        window.getSelection()?.removeAllRanges();
      } catch {
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  const sizeClass = {
    sm: 'max-w-md',
    md: 'max-w-xl',
    lg: 'max-w-3xl',
    xl: 'max-w-5xl',
    '2xl': 'max-w-[1260px]',
  }[size];

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/55 backdrop-blur-[3px] p-4 overflow-y-auto select-none"
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className={`relative w-full ${sizeClass} bg-white rounded-3xl shadow-[0_24px_70px_rgba(15,23,42,0.22)] border border-[#E2E8F0] flex flex-col max-h-[92vh] select-text`}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#F1F5F9] no-print select-none">
          <div>
            <h3 className="text-lg font-bold text-[#0F172A] tracking-tight">{title}</h3>
            {subtitle && <p className="text-xs text-[#64748B] mt-0.5">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition cursor-pointer"
            title="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="px-6 py-5 overflow-y-auto flex-1">{children}</div>
        {footer && (
          <div className="px-6 py-4 border-t border-[#F1F5F9] bg-[#F8FAFC] rounded-b-3xl flex items-center justify-end gap-2.5 no-print select-none">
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
            className="px-4 py-2 text-sm font-medium rounded-xl border border-[#CBD5E1] text-[#334155] hover:bg-[#F1F5F9] transition cursor-pointer"
          >
            Batal
          </button>
          <button
            onClick={onConfirm}
            className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#DC2626] text-white hover:bg-[#B91C1C] transition cursor-pointer"
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        <div className="p-2.5 rounded-xl bg-[#FEF2F2] text-[#DC2626] shrink-0">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <p className="text-sm text-[#334155] leading-relaxed">{message}</p>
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
    emerald: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]',
    amber: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
    orange: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
    rose: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]',
    blue: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
    indigo: 'bg-[#F1F5F9] text-[#334155] border-[#CBD5E1]',
    slate: 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]',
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
          className="p-1.5 rounded-lg text-[#64748B] hover:text-[#059669] hover:bg-[#ECFDF5] transition cursor-pointer"
          title="Lihat Detail"
        >
          <Eye className="w-4 h-4" />
        </button>
      )}
      {onEdit && (
        <button
          onClick={onEdit}
          className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition cursor-pointer"
          title="Edit Data"
        >
          <Pencil className="w-4 h-4" />
        </button>
      )}
      {onDelete && (
        <button
          onClick={onDelete}
          className="p-1.5 rounded-lg text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition cursor-pointer"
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
    emerald: 'bg-[#ECFDF5] text-[#059669]',
    blue: 'bg-[#EFF6FF] text-[#2563EB]',
    amber: 'bg-[#FFFBEB] text-[#D97706]',
    rose: 'bg-[#FEF2F2] text-[#DC2626]',
    indigo: 'bg-[#F1F5F9] text-[#334155]',
  }[accent];

  return (
    <div className="bg-white rounded-2xl border border-[#E2E8F0] p-5 transition-all hover:border-[#CBD5E1] shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] truncate">
            {label}
          </p>
          <p className="text-2xl font-bold text-[#0F172A] mt-2 tabular-nums tracking-tight truncate">
            {value}
          </p>
          {subtext && <p className="text-xs text-[#64748B] mt-1.5 truncate">{subtext}</p>}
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
      <p className="text-base font-semibold text-[#0F172A]">{title}</p>
      <p className="text-sm text-[#64748B] mt-1 max-w-md mx-auto">{description}</p>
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
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-[#E2E8F0] mb-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-[#64748B] mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}
