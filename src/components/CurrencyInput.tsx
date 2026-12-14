import React, { useEffect, useRef, useState } from 'react';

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
  allowBlankZero = false,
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
  allowBlankZero?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState<string>(() =>
    Number.isFinite(value) && value !== 0 ? Math.round(value).toLocaleString('id-ID') : ''
  );

  useEffect(() => {
    if (!focused) {
      setDraft(
        Number.isFinite(value) && value !== 0 ? Math.round(value).toLocaleString('id-ID') : ''
      );
    } else {
      const currentNum = parseInt(draft.replace(/[^\d]/g, ''), 10) || 0;
      const incoming = Number.isFinite(value) ? Math.round(value) : 0;
      if (currentNum !== incoming) {
        setDraft(incoming === 0 ? '' : incoming.toLocaleString('id-ID'));
      }
    }
  }, [value, focused]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const el = e.target;
    const rawText = el.value;
    const caretPos = el.selectionStart ?? rawText.length;
    const digitsBeforeCaret = rawText.slice(0, caretPos).replace(/[^\d]/g, '').length;

    const digitsOnly = rawText.replace(/[^\d]/g, '');
    if (digitsOnly === '') {
      setDraft('');
      onChange(0);
      return;
    }

    const parsed = parseInt(digitsOnly, 10);
    if (Number.isNaN(parsed)) {
      setDraft('');
      onChange(0);
      return;
    }

    const formatted = parsed.toLocaleString('id-ID');
    setDraft(formatted);
    onChange(parsed);

    requestAnimationFrame(() => {
      const target = inputRef.current;
      if (!target || document.activeElement !== target) return;
      let seenDigits = 0;
      let newPos = formatted.length;
      for (let i = 0; i < formatted.length; i++) {
        if (/\d/.test(formatted[i])) seenDigits++;
        if (seenDigits >= digitsBeforeCaret) {
          newPos = i + 1;
          break;
        }
      }
      if (digitsBeforeCaret === 0) newPos = 0;
      target.setSelectionRange(newPos, newPos);
    });
  };

  return (
    <div
      className={`relative flex items-center rounded-xl border transition-colors ${
        error
          ? 'bg-white border-[#DC2626] ring-2 ring-[#DC2626]/15'
          : autoFilled
            ? 'bg-[#ECFDF5] border-[#A7F3D0] focus-within:bg-white focus-within:border-[#059669] focus-within:ring-2 focus-within:ring-[#10B981]/10'
            : 'bg-white border-[#CBD5E1] focus-within:border-[#059669] focus-within:ring-2 focus-within:ring-[#10B981]/10'
      } ${disabled ? 'bg-[#F8FAFC] opacity-60' : ''} ${className}`}
    >
      <span
        className={`select-none font-mono font-semibold border-r ${
          autoFilled
            ? 'text-[#059669] border-[#D2E4D7]'
            : 'text-[#64748B] border-[#F1F5F9]'
        } ${compact ? 'px-2 text-xs' : 'px-3 text-xs'}`}
      >
        Rp
      </span>
      <input
        ref={inputRef}
        type="text"
        inputMode="numeric"
        required={required}
        disabled={disabled}
        value={focused ? draft : draft || (allowBlankZero ? '' : '0')}
        onChange={handleChange}
        onFocus={() => {
          setFocused(true);
          if (value === 0) setDraft('');
        }}
        onBlur={() => {
          setFocused(false);
          setDraft(
            Number.isFinite(value) && value !== 0 ? Math.round(value).toLocaleString('id-ID') : ''
          );
        }}
        placeholder={placeholder}
        aria-valuemax={max}
        className={`w-full bg-transparent text-right font-mono font-semibold tabular-nums focus:outline-none ${
          autoFilled ? 'text-[#065F46]' : 'text-[#0F172A]'
        } ${compact ? 'px-2 py-1.5 text-xs' : 'px-3 py-2 text-sm'}`}
      />
    </div>
  );
}
