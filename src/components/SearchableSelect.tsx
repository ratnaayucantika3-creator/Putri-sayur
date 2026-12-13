import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search, Check, X } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  sublabel?: string;
  badge?: string;
  imageUrl?: string;
  searchText?: string;
  group?: string;
}

export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = 'Pilih opsi...',
  searchPlaceholder = 'Ketik untuk mencari...',
  disabled = false,
  className = '',
  compact = false,
  allowClear = false,
  searchable,
  autoFilled = false,
}: {
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  className?: string;
  compact?: boolean;
  allowClear?: boolean;
  searchable?: boolean;
  autoFilled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    flipUp: boolean;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const showSearch = searchable !== undefined ? searchable : options.length > 6;

  const selected = useMemo(
    () => options.find((o) => o.value === value) || null,
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options.slice(0, 90);
    return options
      .filter((o) => {
        const hay = `${o.label} ${o.sublabel || ''} ${o.badge || ''} ${o.group || ''} ${o.searchText || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 90);
  }, [options, query]);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const minW = Math.max(rect.width, showSearch ? 260 : 185);
    const spaceBelow = window.innerHeight - rect.bottom;
    const flipUp = spaceBelow < 270 && rect.top > 280;
    const left = Math.min(
      Math.max(8, rect.left),
      Math.max(8, window.innerWidth - minW - 8)
    );
    setCoords({
      top: flipUp ? rect.top - 6 : rect.bottom + 6,
      left,
      width: minW,
      flipUp,
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (showSearch) {
      setTimeout(() => inputRef.current?.focus(), 15);
    }

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleScrollOrResize = () => updatePosition();

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open, showSearch]);

  // Group items neatly if group property is provided
  const groupedItems = useMemo(() => {
    const hasGroups = filtered.some((o) => o.group);
    if (!hasGroups) return [{ group: '', items: filtered }];
    const map = new Map<string, SelectOption[]>();
    for (const item of filtered) {
      const g = item.group || 'Lainnya';
      const arr = map.get(g) || [];
      arr.push(item);
      map.set(g, arr);
    }
    return Array.from(map.entries()).map(([group, items]) => ({ group, items }));
  }, [filtered]);

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => {
          if (!disabled) {
            setQuery('');
            setOpen((prev) => !prev);
          }
        }}
        className={`w-full flex items-center justify-between gap-2 rounded-xl border text-left transition-all cursor-pointer select-none ${
          autoFilled
            ? 'bg-[#EEF5F0] border-[#BFD7C6] text-[#1B4229] hover:border-[#8FB79C]'
            : 'bg-white border-[#DCD5C9] text-[#181715] hover:border-[#B3ABA0]'
        } ${
          open ? 'border-[#181715] ring-2 ring-[#181715]/10' : ''
        } ${disabled ? 'bg-[#F5F2EC] opacity-60 cursor-not-allowed' : ''} ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-sm'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {selected?.imageUrl && (
            <img
              src={selected.imageUrl}
              alt=""
              className="w-6 h-6 rounded-lg object-cover border border-[#E2DCD2] shrink-0"
            />
          )}
          <div className="min-w-0 flex-1">
            {selected ? (
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-semibold truncate">{selected.label}</span>
                {selected.badge && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#ECE7DE] text-[#524C44] text-[10px] font-semibold shrink-0">
                    {selected.badge}
                  </span>
                )}
              </div>
            ) : (
              <span className="text-[#9A9489] truncate">{placeholder}</span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {allowClear && value && (
            <span
              role="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              className="p-0.5 rounded-full hover:bg-[#ECE7DE] text-[#6C665E]"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-[#6C665E] transition-transform duration-150 ${
              open ? 'rotate-180 text-[#181715]' : ''
            }`}
          />
        </div>
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={popoverRef}
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: coords.width,
              transform: coords.flipUp ? 'translateY(-100%)' : undefined,
              zIndex: 9999,
            }}
            className="bg-white border border-[#DCD5C9] rounded-2xl shadow-2xl overflow-hidden animate-in fade-in duration-100"
          >
            {showSearch && (
              <div className="p-2.5 border-b border-[#ECE7DE] bg-[#F9F7F3]">
                <div className="relative flex items-center">
                  <Search className="w-3.5 h-3.5 text-[#8A8379] absolute left-3 pointer-events-none" />
                  <input
                    ref={inputRef}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={searchPlaceholder}
                    className="w-full pl-8 pr-7 py-1.5 text-xs rounded-xl border border-[#DCD5C9] bg-white text-[#181715] placeholder:text-[#9A9489] focus:outline-none focus:border-[#181715]"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      className="absolute right-2.5 text-[#8A8379] hover:text-[#181715] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="max-h-64 overflow-y-auto p-1.5 space-y-0.5">
              {filtered.length === 0 ? (
                <div className="px-3.5 py-6 text-center text-xs text-[#8A8379]">
                  Tidak ditemukan "{query}"
                </div>
              ) : (
                groupedItems.map((section) => (
                  <div key={section.group || 'default'}>
                    {section.group && (
                      <p className="px-2.5 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#8A8379]">
                        {section.group}
                      </p>
                    )}
                    {section.items.map((opt) => {
                      const active = opt.value === value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => {
                            onChange(opt.value);
                            setOpen(false);
                          }}
                          className={`w-full px-3 py-2 rounded-xl text-left flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#E8F0EA] text-[#1D3E29]'
                              : 'hover:bg-[#F5F2EC] text-[#181715]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            {opt.imageUrl && (
                              <img
                                src={opt.imageUrl}
                                alt=""
                                className="w-8 h-8 rounded-lg object-cover border border-[#E2DCD2] shrink-0"
                              />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-semibold truncate">{opt.label}</span>
                                {opt.badge && (
                                  <span className="px-2 py-0.5 rounded-full bg-[#ECE7DE] text-[#524C44] text-[10px] font-semibold shrink-0">
                                    {opt.badge}
                                  </span>
                                )}
                              </div>
                              {opt.sublabel && (
                                <p className="text-[11px] text-[#6C665E] truncate mt-0.5">
                                  {opt.sublabel}
                                </p>
                              )}
                            </div>
                          </div>
                          {active && <Check className="w-4 h-4 text-[#2C553A] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                ))
              )}
            </div>

            {options.length > 90 && !query && (
              <div className="px-3 py-1.5 bg-[#F9F7F3] border-t border-[#ECE7DE] text-[10px] text-[#6C665E] text-center">
                Menampilkan 90 dari {options.length} data — ketik untuk mencari cepat
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
