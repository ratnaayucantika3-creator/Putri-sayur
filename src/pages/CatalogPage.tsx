import React, { useMemo, useRef, useState } from 'react';
import {
  Leaf,
  Apple,
  AlertTriangle,
  Info,
  Camera,
  X,
  Image as ImageIcon,
} from 'lucide-react';
import {
  ActionButtons,
  Badge,
  ConfirmDialog,
  Modal,
  SearchInput,
  SectionHeader,
} from '../components/ui';
import { CurrencyInput } from '../components/CurrencyInput';
import { SearchableSelect } from '../components/SearchableSelect';
import { api } from '../api';
import {
  normalizeProductName,
  type DatabaseState,
  type Product,
  type ProductCategory,
} from '../../shared/types';
import { formatRupiah } from '../../shared/formatters';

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
  onCreateProduct: (p: Partial<Product>) => Promise<void>;
  onUpdateProduct: (id: string, p: Partial<Product>) => Promise<void>;
  onDeleteProduct: (id: string) => Promise<void>;
}) {
  const [tab, setTab] = useState<'ALL' | ProductCategory>('ALL');
  const [search, setSearch] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [viewItem, setViewItem] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ProductCategory>('Sayur');
  const [unit, setUnit] = useState('Kg');
  const [catalogPrice, setCatalogPrice] = useState(0);
  const [referenceBuyPrice, setReferenceBuyPrice] = useState(0);
  const [minStock, setMinStock] = useState(10);
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const openCreate = (defaultCat: ProductCategory = 'Sayur') => {
    setEditing(null);
    const count = db.products.filter((p) => p.category === defaultCat).length + 1;
    setCode(`${defaultCat === 'Sayur' ? 'SYR' : 'BH'}-${String(count).padStart(3, '0')}`);
    setName('');
    setCategory(defaultCat);
    setUnit('Kg');
    setCatalogPrice(0);
    setReferenceBuyPrice(0);
    setMinStock(10);
    setImageUrl('');
    setNotes('');
    setFormOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setCode(p.code);
    setName(p.name);
    setCategory(p.category);
    setUnit(p.unit);
    setCatalogPrice(p.catalogPrice);
    setReferenceBuyPrice(p.referenceBuyPrice);
    setMinStock(p.minStock);
    setImageUrl(p.imageUrl || '');
    setNotes(p.notes || '');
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
      const payload: Partial<Product> = {
        code: code.trim(),
        name: normalizeProductName(name),
        category,
        unit,
        catalogPrice: Number(catalogPrice) || 0,
        referenceBuyPrice: Number(referenceBuyPrice) || 0,
        minStock: Number(minStock) || 0,
        imageUrl: imageUrl || undefined,
        notes: notes.trim(),
      };
      if (editing) await onUpdateProduct(editing.id, payload);
      else await onCreateProduct(payload);
      setFormOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return db.products.filter((p) => {
      if (tab !== 'ALL' && p.category !== tab) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.unit.toLowerCase().includes(q)
      );
    });
  }, [db.products, tab, search]);

  const sayurCount = db.products.filter((p) => p.category === 'Sayur').length;
  const buahCount = db.products.filter((p) => p.category === 'Buah').length;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Katalog Sayur & Buah"
        subtitle="Kelola nama barang, foto produk, satuan baku, dan harga katalog. Dilengkapi alert anti-duplikat otomatis."
        actions={
          <>
            <button
              onClick={() => openCreate('Sayur')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl bg-[#2C553A] text-white hover:bg-[#21422C] cursor-pointer"
            >
              <Leaf className="w-4 h-4" /> + Tambah Sayur
            </button>
            <button
              onClick={() => openCreate('Buah')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl bg-[#9A4D1A] text-white hover:bg-[#7F3D13] cursor-pointer"
            >
              <Apple className="w-4 h-4" /> + Tambah Buah
            </button>
          </>
        }
      />

      {/* Tabs & Search */}
      <div className="bg-white rounded-2xl border border-[#E2DCD2] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex p-1 bg-[#F3EFE8] rounded-xl w-fit border border-[#E2DCD2]">
          <button
            onClick={() => setTab('ALL')}
            className={`px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-lg cursor-pointer ${
              tab === 'ALL' ? 'bg-white text-[#181715] shadow-xs' : 'text-[#6C665E]'
            }`}
          >
            Semua ({db.products.length})
          </button>
          <button
            onClick={() => setTab('Sayur')}
            className={`px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-lg cursor-pointer ${
              tab === 'Sayur' ? 'bg-white text-[#234B31] shadow-xs' : 'text-[#6C665E]'
            }`}
          >
            Sayur ({sayurCount})
          </button>
          <button
            onClick={() => setTab('Buah')}
            className={`px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-lg cursor-pointer ${
              tab === 'Buah' ? 'bg-white text-[#9A4D1A] shadow-xs' : 'text-[#6C665E]'
            }`}
          >
            Buah ({buahCount})
          </button>
        </div>

        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Cari nama sayur, buah, kode, atau satuan..."
          className="sm:w-80"
        />
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-[#E2DCD2] overflow-hidden">
        <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10">
              <tr className="bg-[#F9F7F3] border-b border-[#E2DCD2] text-[11px] uppercase text-[#6C665E]">
                <th className="py-3 px-4 text-left w-16">Foto</th>
                <th className="py-3 px-4 text-left">Kode</th>
                <th className="py-3 px-4 text-left">Nama Barang</th>
                <th className="py-3 px-4 text-left">Kategori</th>
                <th className="py-3 px-4 text-center">Satuan Baku</th>
                <th className="py-3 px-4 text-right">Harga Jual Katalog</th>
                <th className="py-3 px-4 text-right">Est. Harga Beli</th>
                <th className="py-3 px-4 text-right">Min. Stok</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE7DE]">
              {filtered.map((p) => (
                <tr key={p.id} className="hover:bg-[#FAF8F4]">
                  <td className="py-2 px-4">
                    {p.imageUrl ? (
                      <img
                        src={p.imageUrl}
                        alt={p.name}
                        className="w-10 h-10 rounded-lg object-cover border border-[#E2DCD2]"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-[#F3EFE8] border border-[#E2DCD2] flex items-center justify-center text-[#9A9489]">
                        <ImageIcon className="w-4 h-4" />
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-xs font-bold text-[#6C665E] whitespace-nowrap">
                    {p.code}
                  </td>
                  <td className="py-2.5 px-4">
                    <p className="font-semibold text-[#181715]">{p.name}</p>
                    {p.notes && <p className="text-xs text-[#8A8379]">{p.notes}</p>}
                  </td>
                  <td className="py-2.5 px-4">
                    <Badge color={p.category === 'Sayur' ? 'emerald' : 'orange'}>
                      {p.category}
                    </Badge>
                  </td>
                  <td className="py-2.5 px-4 text-center">
                    <Badge color="indigo">{p.unit}</Badge>
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono font-bold text-[#2C553A] tabular-nums whitespace-nowrap">
                    {formatRupiah(p.catalogPrice)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono text-[#6C665E] tabular-nums whitespace-nowrap">
                    {formatRupiah(p.referenceBuyPrice)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#47423B] whitespace-nowrap">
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
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Form Modal (Upload Foto + Anti-Duplikat + CurrencyInput) */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Katalog — ${editing.name}` : 'Tambah Barang ke Katalog'}
        subtitle="Upload foto barang, atur satuan baku, dan harga katalog. Nama duplikat otomatis ditolak."
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-xl border border-[#DCD5C9] text-[#47423B] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              form="catalog-form"
              disabled={saving || !!exactDuplicate || uploadingPhoto}
              className="px-5 py-2 text-sm font-semibold rounded-xl bg-[#181715] text-white hover:bg-[#2F2C28] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Barang'}
            </button>
          </>
        }
      >
        <form id="catalog-form" onSubmit={handleSave} className="space-y-4">
          {/* Upload Foto Barang */}
          <div className="flex items-center gap-4 p-3.5 rounded-xl bg-[#F9F7F3] border border-[#E2DCD2]">
            {imageUrl ? (
              <div className="relative shrink-0">
                <img
                  src={imageUrl}
                  alt="Preview"
                  className="w-20 h-20 rounded-xl object-cover border border-[#DCD5C9]"
                />
                <button
                  type="button"
                  onClick={() => setImageUrl('')}
                  className="absolute -top-2 -right-2 p-1 rounded-full bg-[#9E2A2B] text-white shadow cursor-pointer"
                  title="Hapus Foto"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ) : (
              <div className="w-20 h-20 rounded-xl bg-white border border-dashed border-[#CFC8BC] flex flex-col items-center justify-center text-[#9A9489] shrink-0">
                <ImageIcon className="w-6 h-6" />
                <span className="text-[10px] mt-1">Belum ada</span>
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-[#181715]">Foto Produk (Opsional)</p>
              <p className="text-[11px] text-[#6C665E] mt-0.5">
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
                className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#DCD5C9] bg-white text-[#181715] hover:bg-[#ECE7DE] cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                {uploadingPhoto ? 'Mengunggah...' : imageUrl ? 'Ganti Foto' : 'Upload Foto Barang'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="flex items-center justify-between text-xs font-semibold text-[#6C665E] mb-1">
                <span>Kode *</span>
                {!editing && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#E8F0EA] text-[#234B31] text-[9px] font-bold">
                    AUTO
                  </span>
                )}
              </label>
              <input
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className={`w-full px-3 py-2 text-sm rounded-xl border font-mono font-semibold ${
                  !editing ? 'field-auto' : 'border-[#DCD5C9]'
                }`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">Kategori *</label>
              <SearchableSelect
                searchable={false}
                options={[
                  { value: 'Sayur', label: 'Sayur' },
                  { value: 'Buah', label: 'Buah' },
                ]}
                value={category}
                onChange={(val) => setCategory(val as ProductCategory)}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#6C665E] mb-1">
              Nama Sayur / Buah *
            </label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: WORTEL BRASTAGI"
              className={`w-full px-3 py-2 text-sm rounded-xl border uppercase font-semibold ${
                exactDuplicate
                  ? 'border-[#9E2A2B] bg-[#FCECEC]/60 text-[#9E2A2B]'
                  : 'border-[#DCD5C9]'
              }`}
            />

            {exactDuplicate && (
              <div className="mt-2 p-3 rounded-xl bg-[#FCECEC] border border-[#F2C9C9] text-[#9E2A2B] text-xs flex items-start gap-2">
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
              <div className="mt-2 p-3 rounded-xl bg-[#FBF0E6] border border-[#F0D5BC] text-[#9A4D1A] text-xs flex items-start gap-2">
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

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                Satuan Baku Barang *
              </label>
              <SearchableSelect
                options={db.units.map((u) => ({
                  value: u.name,
                  label: u.name,
                  sublabel: u.description,
                }))}
                value={unit}
                onChange={setUnit}
                searchPlaceholder="Cari satuan..."
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                Batas Min. Stok (Alert Menipis) *
              </label>
              <input
                type="number"
                min={0}
                value={minStock}
                onChange={(e) => setMinStock(parseFloat(e.target.value) || 0)}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[#DCD5C9] tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                Harga Jual Katalog *
              </label>
              <CurrencyInput required value={catalogPrice} onChange={setCatalogPrice} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                Estimasi Harga Beli
              </label>
              <CurrencyInput value={referenceBuyPrice} onChange={setReferenceBuyPrice} />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#6C665E] mb-1">
              Catatan / Spesifikasi Kualitas
            </label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Grade A, kemasan 250g per pack..."
              className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
            />
          </div>
        </form>
      </Modal>

      {/* View Detail */}
      <Modal
        open={!!viewItem}
        onClose={() => setViewItem(null)}
        title={`Detail Katalog — ${viewItem?.name || ''}`}
        size="sm"
      >
        {viewItem && (
          <div className="space-y-4">
            {viewItem.imageUrl && (
              <img
                src={viewItem.imageUrl}
                alt={viewItem.name}
                className="w-full h-48 object-cover rounded-xl border border-[#E2DCD2]"
              />
            )}
            <div className="divide-y divide-[#ECE7DE] border border-[#E2DCD2] rounded-xl px-4 text-sm">
              <div className="py-2.5 flex justify-between">
                <span className="text-[#6C665E]">Kode</span>
                <span className="font-mono font-bold">{viewItem.code}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#6C665E]">Kategori</span>
                <Badge color={viewItem.category === 'Sayur' ? 'emerald' : 'orange'}>
                  {viewItem.category}
                </Badge>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#6C665E]">Satuan Baku</span>
                <span className="font-bold">{viewItem.unit}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#6C665E]">Harga Jual Katalog</span>
                <span className="font-mono font-bold text-[#2C553A] tabular-nums">
                  {formatRupiah(viewItem.catalogPrice)} / {viewItem.unit}
                </span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#6C665E]">Est. Harga Beli</span>
                <span className="font-mono tabular-nums">
                  {formatRupiah(viewItem.referenceBuyPrice)}
                </span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#6C665E]">Min. Stok Alert</span>
                <span>
                  {viewItem.minStock} {viewItem.unit}
                </span>
              </div>
              {viewItem.notes && (
                <div className="py-2.5 flex justify-between gap-4">
                  <span className="text-[#6C665E]">Catatan</span>
                  <span className="text-right">{viewItem.notes}</span>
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
