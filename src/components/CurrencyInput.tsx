import React from 'react';

/**
 * Input Rupiah otomatis memformat ribuan dengan titik (contoh: ketik 12000 -> langsung 12.000)
 * Mendukung warna pembeda autoFilled (soft sage) saat nilai sudah terisi otomatis dari katalog/sistem.
 */
export function CurrencyInput({
  value,
  onChange,
  placeholder = '0',
  disabled = false,
  required = false,
  className = '',
  max,
  error = false,
  compact = false,
  autoFilled = false,
}: {
  value: number;
  onChange: (val: number) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  max?: number;
  error?: boolean;
  compact?: boolean;
  autoFilled?: boolean;
}) {
  const formatted =
    value === 0 ? '0' : Number.isFinite(value) ? Math.round(value).toLocaleString('id-ID') : '';

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/[^\d]/g, '');
    if (raw === '') {
      onChange(0);
      return;
    }
    const parsed = parseInt(raw, 10);
    if (Number.isNaN(parsed)) {
      onChange(0);
      return;
    }
    onChange(parsed);
  };

  return (
    <div
      className={`relative flex items-center rounded-xl border transition-colors ${
        error
          ? 'bg-white border-[#9E2A2B] ring-2 ring-[#9E2A2B]/15'
          : autoFilled
            ? 'bg-[#EEF5F0] border-[#BFD7C6] focus-within:bg-white focus-within:border-[#181715] focus-within:ring-2 focus-within:ring-[#181715]/10'
            : 'bg-white border-[#DCD5C9] focus-within:border-[#181715] focus-within:ring-2 focus-within:ring-[#181715]/10'
      } ${disabled ? 'bg-[#F5F2EC] opacity-60' : ''} ${className}`}
    >
      <span
        className={`select-none font-mono font-semibold border-r ${
          autoFilled
            ? 'text-[#2C553A] border-[#D2E4D7]'
            : 'text-[#6C665E] border-[#ECE7DE]'
        } ${compact ? 'px-2 text-xs' : 'px-3 text-xs'}`}
      >
        Rp
      </span>
      <input
        type="text"
        inputMode="numeric"
        required={required}
        disabled={disabled}
        value={formatted}
        onChange={handleChange}
        onFocus={(e) => e.target.select()}
        placeholder={placeholder}
        aria-valuemax={max}
        className={`w-full bg-transparent text-right font-mono font-semibold tabular-nums focus:outline-none ${
          autoFilled ? 'text-[#1B4229]' : 'text-[#181715]'
        } ${compact ? 'px-2 py-1.5 text-xs' : 'px-3 py-2 text-sm'}`}
      />
    </div>
  );
}
