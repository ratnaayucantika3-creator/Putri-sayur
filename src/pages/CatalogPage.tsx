import React, { useMemo, useRef, useState } from 'react';
import {
  Leaf,
  Apple,
  Package,
  AlertTriangle,
  Info,
  Camera,
  X,
  Image as ImageIcon,
  Building2,
  Tags,
} from 'lucide-react';
import {
  ActionButtons,
  Badge,
  ConfirmDialog,
  Modal,
  SearchInput,
  SectionHeader,
  type BadgeColor,
} from '../components/ui';
import { CurrencyInput } from '../components/CurrencyInput';
import { DecimalInput } from '../components/DecimalInput';
import { SearchableSelect, type SelectOption } from '../components/SearchableSelect';
import { api } from '../api';
import {
  normalizeProductName,
  PRODUCT_CATEGORY_PRESETS,
  type CustomerProductPrice,
  type DatabaseState,
  type Product,
  type ProductCategory,
} from '../../shared/types';
import { formatRupiah } from '../../shared/formatters';

export interface CatalogCustomerPriceEdit {
  existingId?: string;
  customerName: string;
  unit: string;
  sellPrice: number;
  deleted?: boolean;
}

interface EditableCustomerPriceRow {
  existingId?: string;
  customerName: string;
  enabled: boolean;
  unit: string;
  sellPrice: number;
  origEnabled: boolean;
  origUnit: string;
  origPrice: number;
}

function getCategoryBadgeColor(cat: string): BadgeColor {
  if (cat === 'Sayur') return 'emerald';
  if (cat === 'Buah') return 'orange';
  return 'blue';
}

function compressImageToDataUrl(file: File, maxSize = 480): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = reject;
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function CatalogPage({
  db,
  onCreateProduct,
  onUpdateProduct,
  onDeleteProduct,
}: {
  db: DatabaseState;
  onCreateProduct: (
    p: Partial<Product>,
    customerPriceEdits?: CatalogCustomerPriceEdit[]
  ) => Promise<void>;
  onUpdateProduct: (
    id: string,
    p: Partial<Product>,
    customerPriceEdits?: CatalogCustomerPriceEdit[]
  ) => Promise<void>;
  onDeleteProduct: (id: string) => Promise<void>;
}) {
  const [tab, setTab] = useState<'ALL' | ProductCategory>('ALL');
  const [selectedCustomer, setSelectedCustomer] = useState<string>('ALL');
  const [onlyCustomerItems, setOnlyCustomerItems] = useState<boolean>(true);
  const [search, setSearch] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [viewItem, setViewItem] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ProductCategory>('Sayur');
  const [customCategory, setCustomCategory] = useState('');
  const [unit, setUnit] = useState(db.units[0]?.name || '');
  const [catalogPrice, setCatalogPrice] = useState(0);
  const [referenceBuyPrice, setReferenceBuyPrice] = useState(0);
  const [minStock, setMinStock] = useState(0);
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [notes, setNotes] = useState('');
  const [customerPriceRows, setCustomerPriceRows] = useState<EditableCustomerPriceRow[]>([]);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const allCategories = useMemo(() => {
    const set = new Set<string>(PRODUCT_CATEGORY_PRESETS);
    db.products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [db.products]);

  const activeCategories = useMemo(() => {
    const counts = new Map<string, number>();
    PRODUCT_CATEGORY_PRESETS.forEach((c) => counts.set(c, 0));
    db.products.forEach((p) => {
      const c = p.category || 'Lainnya';
      counts.set(c, (counts.get(c) || 0) + 1);
    });
    return Array.from(counts.entries());
  }, [db.products]);

  const allCustomerNames = useMemo(() => {
    const set = new Set<string>();
    (db.customers || []).forEach((c) => c.name && set.add(c.name));
    (db.customerPrices || []).forEach((cp) => cp.customerName && set.add(cp.customerName));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [db.customers, db.customerPrices]);

  const pricesByProductKey = useMemo(() => {
    const byId = new Map<string, CustomerProductPrice[]>();
    const byName = new Map<string, CustomerProductPrice[]>();
    for (const cp of db.customerPrices || []) {
      if (cp.productId) {
        const arr = byId.get(cp.productId) || [];
        arr.push(cp);
        byId.set(cp.productId, arr);
      }
      const norm = normalizeProductName(cp.productName);
      if (norm) {
        const arr = byName.get(norm) || [];
        arr.push(cp);
        byName.set(norm, arr);
      }
    }
    return { byId, byName };
  }, [db.customerPrices]);

  const getProductCustomerPrices = (p: Product): CustomerProductPrice[] => {
    const map = new Map<string, CustomerProductPrice>();
    const byIdList = pricesByProductKey.byId.get(p.id) || [];
    const byNameList = pricesByProductKey.byName.get(normalizeProductName(p.name)) || [];
    for (const cp of [...byNameList, ...byIdList]) {
      map.set(cp.customerName.trim().toUpperCase(), cp);
    }
    return Array.from(map.values()).sort((a, b) =>
      a.customerName.localeCompare(b.customerName)
    );
  };

  const customerFilterOptions = useMemo<SelectOption[]>(() => {
    const counts = new Map<string, number>();
    for (const cp of db.customerPrices || []) {
      const key = cp.customerName.trim().toUpperCase();
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return [
      {
        value: 'ALL',
        label: 'Semua Customer',
        badge: `${(db.customerPrices || []).length} harga`,
      },
      ...allCustomerNames.map((cn) => {
        const cnt = counts.get(cn.trim().toUpperCase()) || 0;
        return {
          value: cn,
          label: cn,
          badge: cnt > 0 ? `${cnt} barang` : '0 harga',
        };
      }),
    ];
  }, [allCustomerNames, db.customerPrices]);

  const unitSelectOptions = useMemo<SelectOption[]>(
    () => db.units.map((u) => ({ value: u.name, label: u.name, sublabel: u.description })),
    [db.units]
  );

  const buildCustomerPriceRows = (
    product: Product | null,
    defaultUnit: string
  ): EditableCustomerPriceRow[] => {
    const existingList = product ? getProductCustomerPrices(product) : [];
    const existingByUpper = new Map<string, CustomerProductPrice>();
    for (const cp of existingList) {
      existingByUpper.set(cp.customerName.trim().toUpperCase(), cp);
    }
    return allCustomerNames.map((cn) => {
      const match = existingByUpper.get(cn.trim().toUpperCase());
      const preselectCurrent =
        !product &&
        selectedCustomer !== 'ALL' &&
        cn.trim().toUpperCase() === selectedCustomer.trim().toUpperCase();
      return {
        existingId: match?.id,
        customerName: match?.customerName || cn,
        enabled: Boolean(match) || preselectCurrent,
        unit: match?.unit || defaultUnit,
        sellPrice: match ? match.sellPrice : 0,
        origEnabled: Boolean(match),
        origUnit: match?.unit || defaultUnit,
        origPrice: match ? match.sellPrice : 0,
      };
    });
  };

  const openCreate = (defaultCat?: ProductCategory) => {
    const targetCat = defaultCat || allCategories[0] || 'Sayur';
    setEditing(null);
    const count = db.products.filter((p) => p.category === targetCat).length + 1;
    const prefix =
      targetCat === 'Sayur'
        ? 'SYR'
        : targetCat === 'Buah'
          ? 'BH'
          : targetCat === 'Lainnya'
            ? 'LN'
            : targetCat.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'BRG';
    const defaultUnit = '';
    setCode(`${prefix}-${String(count).padStart(3, '0')}`);
    setName('');
    setCategory(targetCat);
    setCustomCategory('');
    setUnit(defaultUnit);
    setCatalogPrice(0);
    setReferenceBuyPrice(0);
    setMinStock(0);
    setImageUrl('');
    setNotes('');
    setCustomerPriceRows(buildCustomerPriceRows(null, defaultUnit));
    setFormOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setCode(p.code);
    setName(p.name);
    setCategory(p.category);
    setCustomCategory('');
    setUnit(p.unit);
    setCatalogPrice(p.catalogPrice);
    setReferenceBuyPrice(p.referenceBuyPrice);
    setMinStock(p.minStock);
    setImageUrl(p.imageUrl || '');
    setNotes(p.notes || '');
    setCustomerPriceRows(buildCustomerPriceRows(p, p.unit));
    setFormOpen(true);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      const res = await api.uploadImage(dataUrl, name || code || 'barang');
      setImageUrl(res.url);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Gagal mengunggah foto barang.');
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const exactDuplicate = useMemo(() => {
    const norm = normalizeProductName(name);
    if (!norm) return null;
    return (
      db.products.find(
        (p) => p.id !== editing?.id && normalizeProductName(p.name) === norm
      ) || null
    );
  }, [db.products, name, editing]);

  const similarProducts = useMemo(() => {
    const norm = normalizeProductName(name);
    if (!norm || norm.length < 3 || exactDuplicate) return [];
    return db.products
      .filter((p) => {
        if (p.id === editing?.id) return false;
        const pNorm = normalizeProductName(p.name);
        return pNorm.includes(norm) || norm.includes(pNorm);
      })
      .slice(0, 5);
  }, [db.products, name, editing, exactDuplicate]);

  const updateCustPriceRow = (
    idx: number,
    patch: Partial<EditableCustomerPriceRow>
  ) => {
    setCustomerPriceRows((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row))
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (exactDuplicate) {
      alert(
        `PERINGATAN DUPLIKAT!\nBarang "${exactDuplicate.name}" sudah pernah diinput sebelumnya di kategori ${exactDuplicate.category} (Kode: ${exactDuplicate.code}, Satuan: ${exactDuplicate.unit}).`
      );
      return;
    }

    setSaving(true);
    try {
      const finalCategory =
        category === '__CUSTOM__' ? customCategory.trim() || 'Lainnya' : category;

      const enabledPrices = customerPriceRows.filter((r) => r.enabled);
      const firstActivePrice = enabledPrices.find((r) => r.sellPrice > 0)?.sellPrice || 0;
      const effectiveCatalogPrice = Number(catalogPrice) || firstActivePrice;

      const payload: Partial<Product> = {
        code: code.trim(),
        name: normalizeProductName(name),
        category: finalCategory,
        unit,
        catalogPrice: effectiveCatalogPrice,
        referenceBuyPrice: Number(referenceBuyPrice) || 0,
        minStock: Number(minStock) || 0,
        imageUrl: imageUrl || undefined,
        notes: notes.trim(),
      };

      const priceEdits: CatalogCustomerPriceEdit[] = [];
      for (const row of customerPriceRows) {
        if (!row.enabled && row.origEnabled && row.existingId) {
          priceEdits.push({
            existingId: row.existingId,
            customerName: row.customerName,
            unit: row.unit || unit,
            sellPrice: 0,
            deleted: true,
          });
        } else if (row.enabled) {
          const changed =
            !row.origEnabled ||
            row.sellPrice !== row.origPrice ||
            (row.unit || unit) !== row.origUnit ||
            (editing &&
              (normalizeProductName(name) !== normalizeProductName(editing.name) ||
                finalCategory !== editing.category));
          if (changed) {
            priceEdits.push({
              existingId: row.existingId,
              customerName: row.customerName,
              unit: row.unit || unit,
              sellPrice: Number(row.sellPrice) || 0,
            });
          }
        }
      }

      if (editing) await onUpdateProduct(editing.id, payload, priceEdits);
      else await onCreateProduct(payload, priceEdits);
      setFormOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    const custUpper = selectedCustomer.trim().toUpperCase();
    return db.products.filter((p) => {
      if (tab !== 'ALL' && p.category !== tab) return false;
      if (selectedCustomer !== 'ALL' && onlyCustomerItems) {
        const custPrices = getProductCustomerPrices(p);
        const hasCust = custPrices.some(
          (cp) => cp.customerName.trim().toUpperCase() === custUpper
        );
        if (!hasCust) return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.unit.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [db.products, db.customerPrices, tab, selectedCustomer, onlyCustomerItems, search]);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Katalog Barang (Sayur, Buah & Lainnya)"
        subtitle="1 barang memiliki 1 harga beli global, sedangkan harga jual diatur khusus per masing-masing customer."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => openCreate('Sayur')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-[#059669] text-white hover:bg-[#047857] cursor-pointer"
            >
              <Leaf className="w-4 h-4" /> + Sayur
            </button>
            <button
              onClick={() => openCreate('Buah')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-[#B45309] text-white hover:bg-[#7F3D13] cursor-pointer"
            >
              <Apple className="w-4 h-4" /> + Buah
            </button>
            <button
              onClick={() => openCreate('Lainnya')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-[#059669] text-white hover:bg-[#047857] cursor-pointer"
            >
              <Package className="w-4 h-4" /> + Lainnya
            </button>
          </div>
        }
      />

      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1 p-1 bg-[#F1F5F9] rounded-xl w-fit border border-[#E2E8F0]">
            <button
              onClick={() => setTab('ALL')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                tab === 'ALL' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#64748B]'
              }`}
            >
              Semua ({db.products.length})
            </button>
            {activeCategories.map(([cat, count]) => (
              <button
                key={cat}
                onClick={() => setTab(cat)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                  tab === cat ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#64748B]'
                }`}
              >
                {cat} ({count})
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-full sm:w-64">
              <SearchableSelect
                compact
                options={customerFilterOptions}
                value={selectedCustomer}
                onChange={setSelectedCustomer}
                placeholder="Filter Customer..."
                searchPlaceholder="Cari nama customer..."
              />
            </div>
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Cari nama barang, kategori, kode..."
              className="w-full sm:w-72"
            />
          </div>
        </div>

        {selectedCustomer !== 'ALL' && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F1F5F9] text-xs">
            <div className="flex items-center gap-2 text-[#047857]">
              <Building2 className="w-4 h-4 shrink-0" />
              <span>
                Menampilkan <strong>Harga Jual khusus {selectedCustomer}</strong> ({filtered.length}{' '}
                barang ditampilkan). Klik <strong>Edit</strong> pada barang untuk ubah harga jual customer ini atau harga beli global.
              </span>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#334155] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyCustomerItems}
                onChange={(e) => setOnlyCustomerItems(e.target.checked)}
                className="rounded border-[#CBD5E1] accent-[#059669]"
              />
              Hanya barang dengan harga di customer ini
            </label>
          </div>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden">
        <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10">
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase text-[#64748B]">
                <th className="py-3 px-4 text-left w-16">Foto</th>
                <th className="py-3 px-4 text-left">Kode</th>
                <th className="py-3 px-4 text-left">Nama Barang</th>
                <th className="py-3 px-4 text-left">Kategori</th>
                <th className="py-3 px-4 text-center">Satuan</th>
                <th className="py-3 px-4 text-left min-w-[260px]">
                  {selectedCustomer === 'ALL'
                    ? 'Harga Jual per Customer'
                    : `Harga Jual — ${selectedCustomer}`}
                </th>
                <th className="py-3 px-4 text-right">Harga Beli (1/Barang)</th>
                <th className="py-3 px-4 text-right">Min. Stok</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {filtered.map((p) => {
                const custPrices = getProductCustomerPrices(p);
                const selectedCustPrice =
                  selectedCustomer !== 'ALL'
                    ? custPrices.find(
                        (cp) =>
                          cp.customerName.trim().toUpperCase() ===
                          selectedCustomer.trim().toUpperCase()
                      )
                    : null;

                return (
                  <tr key={p.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2 px-4">
                      {p.imageUrl ? (
                        <img
                          src={p.imageUrl}
                          alt={p.name}
                          className="w-10 h-10 rounded-lg object-cover border border-[#E2E8F0]"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-[#F1F5F9] border border-[#E2E8F0] flex items-center justify-center text-[#94A3B8]">
                          <ImageIcon className="w-4 h-4" />
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs font-bold text-[#64748B] whitespace-nowrap">
                      {p.code}
                    </td>
                    <td className="py-2.5 px-4">
                      <p className="font-semibold text-[#0F172A]">{p.name}</p>
                      {p.notes && <p className="text-xs text-[#94A3B8]">{p.notes}</p>}
                    </td>
                    <td className="py-2.5 px-4">
                      <Badge color={getCategoryBadgeColor(p.category)}>{p.category}</Badge>
                    </td>
                    <td className="py-2.5 px-4 text-center">
                      <Badge color="indigo">{selectedCustPrice?.unit || p.unit}</Badge>
                    </td>
                    <td className="py-2.5 px-4">
                      {selectedCustomer !== 'ALL' ? (
                        selectedCustPrice ? (
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-[#059669] tabular-nums whitespace-nowrap">
                              {selectedCustPrice.sellPrice > 0
                                ? formatRupiah(selectedCustPrice.sellPrice)
                                : 'Rp 0 (Belum diisi)'}
                            </span>
                            <span className="text-[11px] text-[#94A3B8]">
                              / {selectedCustPrice.unit || p.unit}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-[#94A3B8] italic">
                            Belum diset (Default: {formatRupiah(p.catalogPrice)})
                          </span>
                        )
                      ) : custPrices.length > 0 ? (
                        <div className="space-y-1">
                          {custPrices.map((cp) => (
                            <div
                              key={cp.id}
                              className="flex items-center justify-between gap-2 text-xs bg-[#F8FAFC] border border-[#F1F5F9] rounded-lg px-2 py-0.5"
                            >
                              <span className="text-[#334155] font-medium truncate max-w-[170px]">
                                {cp.customerName}
                              </span>
                              <span className="font-mono font-bold text-[#059669] tabular-nums whitespace-nowrap">
                                {cp.sellPrice > 0 ? formatRupiah(cp.sellPrice) : 'Rp 0'}
                                {cp.unit && cp.unit !== p.unit ? ` / ${cp.unit}` : ''}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="font-mono font-semibold text-[#64748B] tabular-nums text-xs">
                          {formatRupiah(p.catalogPrice)}{' '}
                          <span className="font-sans text-[10px] text-[#94A3B8]">(Umum)</span>
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-[#0F172A] tabular-nums whitespace-nowrap">
                      {formatRupiah(p.referenceBuyPrice)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#334155] whitespace-nowrap">
                      {p.minStock} {p.unit}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <ActionButtons
                        onView={() => setViewItem(p)}
                        onEdit={() => openEdit(p)}
                        onDelete={() => setDeleteTarget(p)}
                      />
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-sm text-[#94A3B8]">
                    Tidak ada barang yang cocok dengan filter saat ini.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Katalog — ${editing.name}` : 'Tambah Barang ke Katalog'}
        subtitle="Atur 1 harga beli global untuk barang ini dan harga jual khusus per masing-masing customer."
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-xl border border-[#CBD5E1] text-[#334155] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              form="catalog-form"
              disabled={saving || !!exactDuplicate || uploadingPhoto}
              className="px-5 py-2 text-sm font-semibold rounded-xl bg-[#059669] text-white hover:bg-[#047857] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Barang & Harga'}
            </button>
          </>
        }
      >
        <form id="catalog-form" onSubmit={handleSave} className="space-y-4">
          <div className="flex items-center gap-4 p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
            {imageUrl ? (
              <div className="relative shrink-0">
                <img
                  src={imageUrl}
                  alt="Preview"
                  className="w-20 h-20 rounded-xl object-cover border border-[#CBD5E1]"
                />
                <button
                  type="button"
                  onClick={() => setImageUrl('')}
                  className="absolute -top-2 -right-2 p-1 rounded-full bg-[#DC2626] text-white shadow cursor-pointer"
                  title="Hapus Foto"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ) : (
              <div className="w-20 h-20 rounded-xl bg-white border border-dashed border-[#CBD5E1] flex flex-col items-center justify-center text-[#94A3B8] shrink-0">
                <ImageIcon className="w-6 h-6" />
                <span className="text-[10px] mt-1">Belum ada</span>
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-[#0F172A]">Foto Produk (Opsional)</p>
              <p className="text-[11px] text-[#64748B] mt-0.5">
                Tampil di daftar katalog, stok gudang, dan dropdown pencarian barang.
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => fileInputRef.current?.click()}
                className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                {uploadingPhoto ? 'Mengunggah...' : imageUrl ? 'Ganti Foto' : 'Upload Foto Barang'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="flex items-center justify-between text-xs font-semibold text-[#64748B] mb-1">
                <span>Kode *</span>
                {!editing && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#ECFDF5] text-[#047857] text-[9px] font-bold">
                    AUTO
                  </span>
                )}
              </label>
              <input
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className={`w-full px-3 py-2 text-sm rounded-xl border font-mono font-semibold ${
                  !editing ? 'field-auto' : 'border-[#CBD5E1]'
                }`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">Kategori *</label>
              <SearchableSelect
                searchable={false}
                options={[
                  ...allCategories.map((c) => ({ value: c, label: c })),
                  { value: '__CUSTOM__', label: '+ Kategori Baru (Ketik Manual)...' },
                ]}
                value={category}
                onChange={(val) => setCategory(val as ProductCategory)}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">
                Satuan Baku *
              </label>
              <SearchableSelect
                options={unitSelectOptions}
                value={unit}
                onChange={setUnit}
                placeholder="Pilih satuan..."
                searchPlaceholder="Cari satuan..."
              />
            </div>
          </div>

          {category === '__CUSTOM__' && (
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">
                Nama Kategori Baru *
              </label>
              <input
                required
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                placeholder="Masukkan nama kategori baru..."
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#64748B] mb-1">
              Nama Barang *
            </label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Masukkan nama barang..."
              className={`w-full px-3 py-2 text-sm rounded-xl border uppercase font-semibold ${
                exactDuplicate
                  ? 'border-[#DC2626] bg-[#FEF2F2]/60 text-[#DC2626]'
                  : 'border-[#CBD5E1]'
              }`}
            />

            {exactDuplicate && (
              <div className="mt-2 p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">
                    Barang "{exactDuplicate.name}" sudah pernah diinput sebelumnya!
                  </p>
                  <p className="mt-0.5">
                    Kategori <strong>{exactDuplicate.category}</strong> • Kode{' '}
                    <strong>{exactDuplicate.code}</strong> • Satuan{' '}
                    <strong>{exactDuplicate.unit}</strong>. Tidak boleh input ganda.
                  </p>
                </div>
              </div>
            )}

            {!exactDuplicate && similarProducts.length > 0 && (
              <div className="mt-2 p-3 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309] text-xs flex items-start gap-2">
                <Info className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Nama mirip yang sudah ada di katalog:</p>
                  <ul className="mt-1 space-y-0.5 list-disc list-inside">
                    {similarProducts.map((sp) => (
                      <li key={sp.id}>
                        <strong>{sp.name}</strong> ({sp.category} • {sp.unit} • {sp.code})
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1">
                Harga Beli (1 Harga / Barang) *
              </label>
              <CurrencyInput value={referenceBuyPrice} onChange={setReferenceBuyPrice} />
              <p className="text-[10px] text-[#64748B] mt-1">
                Berlaku tunggal untuk barang ini (acuan belanja stok).
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">
                Harga Jual Umum (Opsional)
              </label>
              <CurrencyInput value={catalogPrice} onChange={setCatalogPrice} />
              <p className="text-[10px] text-[#64748B] mt-1">
                Dipakai jika customer belum punya harga khusus di bawah.
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">
                Batas Min. Stok *
              </label>
              <DecimalInput
                min={0}
                value={minStock}
                onChange={setMinStock}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[#CBD5E1] bg-white tabular-nums"
              />
            </div>
          </div>

          <div className="border border-[#E2E8F0] rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-[#ECFDF5]/60 border-b border-[#A7F3D0] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Tags className="w-4 h-4 text-[#047857]" />
                <div>
                  <h4 className="text-xs font-bold text-[#0F172A]">
                    Harga Jual per Masing-Masing Customer
                  </h4>
                  <p className="text-[11px] text-[#334155]">
                    Centang customer dan isi harga jual khususnya. Otomatis terpakai saat input Pesanan Customer.
                  </p>
                </div>
              </div>
              <Badge color="emerald">
                {customerPriceRows.filter((r) => r.enabled).length} Customer Aktif
              </Badge>
            </div>

            {customerPriceRows.length === 0 ? (
              <p className="p-4 text-xs text-[#94A3B8] text-center">
                Belum ada master customer terdaftar. Tambahkan customer di menu Pengaturan → Master Customer.
              </p>
            ) : (
              <div className="max-h-60 overflow-y-auto divide-y divide-[#F1F5F9]">
                {customerPriceRows.map((row, idx) => (
                  <div
                    key={row.customerName}
                    className={`px-3.5 py-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2.5 ${
                      row.enabled ? 'bg-white' : 'bg-[#F8FAFC]/70 opacity-75'
                    }`}
                  >
                    <label className="flex items-center gap-2 flex-1 min-w-[180px] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={row.enabled}
                        onChange={(e) =>
                          updateCustPriceRow(idx, {
                            enabled: e.target.checked,
                            unit: row.unit || unit,
                          })
                        }
                        className="rounded border-[#CBD5E1] accent-[#059669]"
                      />
                      <span className="text-xs font-semibold text-[#0F172A] truncate">
                        {row.customerName}
                      </span>
                    </label>
                    <div className="w-28 shrink-0">
                      <SearchableSelect
                        compact
                        disabled={!row.enabled}
                        options={unitSelectOptions}
                        value={row.unit || unit}
                        onChange={(val) => updateCustPriceRow(idx, { unit: val })}
                        placeholder="Satuan..."
                      />
                    </div>
                    <div className="w-40 shrink-0">
                      <CurrencyInput
                        compact
                        disabled={!row.enabled}
                        value={row.sellPrice}
                        onChange={(val) =>
                          updateCustPriceRow(idx, { sellPrice: val, enabled: true })
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#64748B] mb-1">
              Catatan / Spesifikasi Kualitas
            </label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Catatan / spesifikasi kualitas barang..."
              className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
            />
          </div>
        </form>
      </Modal>

      <Modal
        open={!!viewItem}
        onClose={() => setViewItem(null)}
        title={`Detail Katalog — ${viewItem?.name || ''}`}
        size="md"
      >
        {viewItem && (
          <div className="space-y-4">
            {viewItem.imageUrl && (
              <img
                src={viewItem.imageUrl}
                alt={viewItem.name}
                className="w-full h-48 object-cover rounded-xl border border-[#E2E8F0]"
              />
            )}
            <div className="divide-y divide-[#F1F5F9] border border-[#E2E8F0] rounded-xl px-4 text-sm">
              <div className="py-2.5 flex justify-between">
                <span className="text-[#64748B]">Kode</span>
                <span className="font-mono font-bold">{viewItem.code}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#64748B]">Kategori</span>
                <Badge color={getCategoryBadgeColor(viewItem.category)}>{viewItem.category}</Badge>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#64748B]">Satuan Baku</span>
                <span className="font-bold">{viewItem.unit}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#64748B]">Harga Beli (1 Harga / Barang)</span>
                <span className="font-mono font-bold text-[#0F172A] tabular-nums">
                  {formatRupiah(viewItem.referenceBuyPrice)} / {viewItem.unit}
                </span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#64748B]">Min. Stok Alert</span>
                <span>
                  {viewItem.minStock} {viewItem.unit}
                </span>
              </div>
              {viewItem.notes && (
                <div className="py-2.5 flex justify-between gap-4">
                  <span className="text-[#64748B]">Catatan</span>
                  <span className="text-right">{viewItem.notes}</span>
                </div>
              )}
            </div>

            <div className="border border-[#E2E8F0] rounded-xl overflow-hidden">
              <div className="px-4 py-2 bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-bold text-[#0F172A]">
                Harga Jual per Customer
              </div>
              {getProductCustomerPrices(viewItem).length === 0 ? (
                <p className="p-4 text-xs text-[#94A3B8]">
                  Belum ada harga khusus per customer (Harga Umum: {formatRupiah(viewItem.catalogPrice)}).
                </p>
              ) : (
                <div className="divide-y divide-[#F1F5F9]">
                  {getProductCustomerPrices(viewItem).map((cp) => (
                    <div key={cp.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#0F172A]">{cp.customerName}</span>
                      <span className="font-mono font-bold text-[#059669] tabular-nums">
                        {formatRupiah(cp.sellPrice)} / {cp.unit || viewItem.unit}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        message={`Hapus barang "${deleteTarget?.name}" dari Katalog?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeleteProduct(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
