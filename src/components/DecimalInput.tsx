import React, { useEffect, useState } from 'react';

export function DecimalInput({
  value,
  onChange,
  min = 0,
  placeholder = '0',
  disabled = false,
  allowBlankZero = false,
  className = '',
}: {
  value: number;
  onChange: (val: number) => void;
  min?: number;
  placeholder?: string;
  disabled?: boolean;
  allowBlankZero?: boolean;
  className?: string;
}) {
  const formatVal = (v: number) => {
    if (!Number.isFinite(v)) return '';
    if (allowBlankZero && v === 0) return '';
    return String(v);
  };

  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState<string>(() => formatVal(value));

  useEffect(() => {
    if (!focused) {
      setDraft(formatVal(value));
    } else {
      const normalized = draft.replace(',', '.');
      const parsed = normalized === '' || normalized === '.' ? 0 : parseFloat(normalized);
      if (!Number.isNaN(parsed) && Math.abs(parsed - value) > 1e-9) {
        setDraft(formatVal(value));
      }
    }
  }, [value, focused, allowBlankZero]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(',', '.');
    if (raw === '' || /^\d*\.?\d*$/.test(raw)) {
      setDraft(raw);
      if (raw === '' || raw === '.') {
        onChange(0);
      } else {
        const parsed = parseFloat(raw);
        if (!Number.isNaN(parsed)) {
          onChange(parsed < min ? min : parsed);
        }
      }
    }
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      disabled={disabled}
      value={draft}
      placeholder={placeholder}
      onFocus={() => {
        setFocused(true);
        if (draft === '0' || value === 0) setDraft('');
      }}
      onBlur={() => {
        setFocused(false);
        const normalized = draft.replace(',', '.');
        const parsed = parseFloat(normalized);
        const finalVal = Number.isNaN(parsed) ? 0 : Math.max(min, parsed);
        setDraft(formatVal(finalVal));
        if (finalVal !== value) onChange(finalVal);
      }}
      onChange={handleChange}
      className={className}
    />
  );
}
