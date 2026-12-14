import React, { useMemo, useState } from 'react';
import { Plus, Tag } from 'lucide-react';
import { ActionButtons, Badge, ConfirmDialog, Modal, SearchInput } from './ui';
import { CurrencyInput } from './CurrencyInput';
import { SearchableSelect, type SelectOption } from './SearchableSelect';
import {
  PRODUCT_CATEGORY_PRESETS,
  type CustomerProductPrice,
  type DatabaseState,
} from '../../shared/types';
import { formatRupiah } from '../../shared/formatters';

export function CustomerPricePanel({
  db,
  onCreate,
  onUpdate,
  onDelete,
}: {
  db: DatabaseState;
  onCreate: (data: Record<string, unknown>) => Promise<void>;
  onUpdate: (id: string, data: Record<string, unknown>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const prices = db.customerPrices || [];
  const [selectedCustomer, setSelectedCustomer] = useState('ALL');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CustomerProductPrice | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CustomerProductPrice | null>(null);

  const [customerName, setCustomerName] = useState('');
  const [productId, setProductId] = useState('');
  const [productName, setProductName] = useState('');
  const [category, setCategory] = useState('Sayur');
  const [unit, setUnit] = useState('Kg');
  const [sellPrice, setSellPrice] = useState(0);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const customerNames = useMemo(() => {
    const set = new Set<string>();
    db.customers.forEach((c) => set.add(c.name));
    prices.forEach((p) => set.add(p.customerName));
    return Array.from(set).sort();
  }, [db.customers, prices]);

  const categories = useMemo(() => {
    const set = new Set<string>(PRODUCT_CATEGORY_PRESETS);
    prices.forEach((p) => p.category && set.add(p.category));
    db.products.forEach((p) => p.category && set.add(p.category));
    return Array.from(set);
  }, [prices, db.products]);

  const productOptions = useMemo<SelectOption[]>(
    () =>
      db.products.map((p) => ({
        value: p.id,
        label: p.name,
        badge: p.unit,
        sublabel: `${p.category} • Katalog ${formatRupiah(p.catalogPrice)}`,
        searchText: `${p.code} ${p.name} ${p.category} ${p.unit}`,
      })),
    [db.products]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return prices.filter((p) => {
      if (selectedCustomer !== 'ALL' && p.customerName !== selectedCustomer) return false;
      if (selectedCategory !== 'ALL' && p.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.productName.toLowerCase().includes(q) ||
        p.customerName.toLowerCase().includes(q) ||
        p.unit.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [prices, selectedCustomer, selectedCategory, search]);

  const openAdd = () => {
    setEditing(null);
    setCustomerName(selectedCustomer !== 'ALL' ? selectedCustomer : '');
    setProductId('');
    setProductName('');
    setCategory('');
    setUnit('');
    setSellPrice(0);
    setNotes('');
    setModalOpen(true);
  };

  const openEdit = (item: CustomerProductPrice) => {
    setEditing(item);
    setCustomerName(item.customerName);
    setProductId(item.productId || '');
    setProductName(item.productName);
    setCategory(item.category || '');
    setUnit(item.unit || db.units[0]?.name || '');
    setSellPrice(item.sellPrice || 0);
    setNotes(item.notes || '');
    setModalOpen(true);
  };

  const handleSelectProduct = (pid: string) => {
    setProductId(pid);
    const prod = db.products.find((p) => p.id === pid);
    if (prod) {
      setProductName(prod.name);
      setCategory(prod.category);
      setUnit(prod.unit);
      if (!editing && sellPrice === 0) setSellPrice(prod.catalogPrice);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || !productName.trim()) return;
    setSaving(true);
    try {
      const payload = {
        customerName: customerName.trim(),
        productId,
        productName: productName.trim().toUpperCase(),
        category: category.trim(),
        unit: unit.trim(),
        sellPrice: Number(sellPrice) || 0,
        notes: notes.trim() || undefined,
      };
      if (editing) await onUpdate(editing.id, payload);
      else await onCreate(payload);
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-[#059669] text-white rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#6EE7B7] flex items-center gap-1.5">
            <Tag className="w-3.5 h-3.5" /> Daftar Harga Jual Khusus Per Konsumen
          </p>
          <p className="text-xs text-[#CBD5E1] mt-1">
            Saat membuat pesanan untuk customer tertentu, harga jual & satuan barang akan otomatis
            mengikuti daftar harga khusus di bawah ini.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[#6EE7B7] text-[#0F172A] hover:bg-[#8ecfa0] cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Tambah Harga Customer
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
        <div>
          <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
            Filter Konsumen
          </label>
          <SearchableSelect
            compact
            options={[
              { value: 'ALL', label: `Semua Konsumen (${prices.length} harga)` },
              ...customerNames.map((n) => ({
                value: n,
                label: n,
                badge: `${prices.filter((p) => p.customerName === n).length}`,
              })),
            ]}
            value={selectedCustomer}
            onChange={setSelectedCustomer}
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
            Filter Kategori
          </label>
          <SearchableSelect
            compact
            searchable={false}
            options={[
              { value: 'ALL', label: 'Semua Kategori' },
              ...categories.map((c) => ({ value: c, label: c })),
            ]}
            value={selectedCategory}
            onChange={setSelectedCategory}
          />
        </div>
        <div className="md:col-span-2">
          <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
            Cari Barang / Konsumen
          </label>
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Ketik nama barang (mis. BAWANG, APEL) atau nama customer..."
          />
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden">
        <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-[#F1F5F9] text-xs text-[#64748B] flex items-center justify-between">
          <span>
            Menampilkan <strong>{filtered.length}</strong> dari {prices.length} harga khusus
          </span>
        </div>
        <div className="overflow-x-auto max-h-[62vh] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10">
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase text-[#64748B]">
                <th className="py-3 px-4 text-left">Konsumen</th>
                <th className="py-3 px-4 text-left">Nama Barang</th>
                <th className="py-3 px-4 text-left">Kategori</th>
                <th className="py-3 px-4 text-center">Satuan</th>
                <th className="py-3 px-4 text-right">Harga Jual Khusus</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {filtered.map((item) => (
                <tr key={item.id} className="hover:bg-[#F8FAFC]">
                  <td className="py-2.5 px-4 font-semibold text-[#0F172A] whitespace-nowrap">
                    {item.customerName}
                  </td>
                  <td className="py-2.5 px-4 font-bold text-[#0F172A]">{item.productName}</td>
                  <td className="py-2.5 px-4">
                    <Badge color={item.category === 'Sayur' ? 'emerald' : item.category === 'Buah' ? 'orange' : 'blue'}>
                      {item.category}
                    </Badge>
                  </td>
                  <td className="py-2.5 px-4 text-center">
                    <Badge color="indigo">{item.unit}</Badge>
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono font-bold text-[#059669] tabular-nums whitespace-nowrap">
                    {item.sellPrice > 0 ? formatRupiah(item.sellPrice) : <span className="text-[#94A3B8]">Belum diset (Rp 0)</span>}
                  </td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap">
                    <ActionButtons
                      onEdit={() => openEdit(item)}
                      onDelete={() => setDeleteTarget(item)}
                    />
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-[#64748B]">
                    Tidak ada daftar harga khusus yang cocok dengan filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Harga Jual Customer' : 'Tambah Harga Jual Per Customer'}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm rounded-xl border border-[#CBD5E1] text-[#334155] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              form="cust-price-form"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold rounded-xl bg-[#059669] text-white hover:bg-[#047857] cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Harga'}
            </button>
          </>
        }
      >
        <form id="cust-price-form" onSubmit={handleSave} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#64748B] mb-1">
              Nama Konsumen *
            </label>
            <SearchableSelect
              options={customerNames.map((n) => ({ value: n, label: n }))}
              value={customerName}
              onChange={setCustomerName}
              placeholder="Pilih customer..."
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#64748B] mb-1">
              Pilih Barang dari Katalog *
            </label>
            <SearchableSelect
              options={productOptions}
              value={productId}
              onChange={handleSelectProduct}
              placeholder="Cari barang..."
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">Kategori *</label>
              <SearchableSelect
                searchable={false}
                options={categories.map((c) => ({ value: c, label: c }))}
                value={category}
                onChange={setCategory}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">Satuan *</label>
              <SearchableSelect
                options={db.units.map((u) => ({ value: u.name, label: u.name }))}
                value={unit}
                onChange={setUnit}
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#64748B] mb-1">
              Harga Jual Khusus untuk Konsumen Ini *
            </label>
            <CurrencyInput required value={sellPrice} onChange={setSellPrice} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#64748B] mb-1">
              Catatan (Opsional)
            </label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Catatan tambahan (opsional)..."
              className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        message={`Hapus harga khusus "${deleteTarget?.productName}" untuk ${deleteTarget?.customerName}?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDelete(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
