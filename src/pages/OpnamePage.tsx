import React, { useMemo, useState } from 'react';
import { Plus, Trash2, ClipboardCheck } from 'lucide-react';
import {
  ActionButtons,
  Badge,
  ConfirmDialog,
  EmptyState,
  Modal,
  SectionHeader,
} from '../components/ui';
import { SearchableSelect, type SelectOption } from '../components/SearchableSelect';
import type {
  DatabaseState,
  ProductInventorySummary,
  StockOpname,
  StockOpnameItem,
} from '../../shared/types';
import { formatDateID, formatNumber, formatRupiah, todayISO } from '../../shared/formatters';

interface EditableOpnameRow {
  productId: string;
  systemQty: number;
  physicalQty: number;
  notes: string;
}

export function OpnamePage({
  db,
  inventoryByProduct,
  opnameValueImpactById,
  onCreateOpname,
  onUpdateOpname,
  onDeleteOpname,
}: {
  db: DatabaseState;
  inventoryByProduct: Map<string, ProductInventorySummary>;
  opnameValueImpactById: Map<string, number>;
  onCreateOpname: (o: Partial<StockOpname>) => Promise<void>;
  onUpdateOpname: (id: string, o: Partial<StockOpname>) => Promise<void>;
  onDeleteOpname: (id: string) => Promise<void>;
}) {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<StockOpname | null>(null);
  const [viewItem, setViewItem] = useState<StockOpname | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StockOpname | null>(null);

  const [opnameNumber, setOpnameNumber] = useState('');
  const [opnameDate, setOpnameDate] = useState(todayISO());
  const [pic, setPic] = useState('');
  const [notes, setNotes] = useState('');
  const [rows, setRows] = useState<EditableOpnameRow[]>([]);
  const [saving, setSaving] = useState(false);

  const productSelectOptions = useMemo<SelectOption[]>(
    () =>
      db.products.map((p) => {
        const cur = inventoryByProduct.get(p.id)?.currentQty || 0;
        return {
          value: p.id,
          label: p.name,
          badge: `${formatNumber(cur)} ${p.unit}`,
          sublabel: `${p.category} • ${p.code}`,
          imageUrl: p.imageUrl,
          searchText: `${p.code} ${p.name} ${p.category}`,
        };
      }),
    [db.products, inventoryByProduct]
  );

  const nextOpnameNumber = () => {
    const ym = todayISO().slice(0, 7).replace('-', '');
    return `OPN-${ym}-${String(db.opnames.length + 1).padStart(3, '0')}`;
  };

  const openCreate = () => {
    setEditing(null);
    setOpnameNumber(nextOpnameNumber());
    setOpnameDate(todayISO());
    setPic(db.pics[0]?.name || '');
    setNotes('');
    const firstWithStock =
      db.products.find((p) => (inventoryByProduct.get(p.id)?.currentQty || 0) > 0) ||
      db.products[0];
    const sysQty = firstWithStock
      ? inventoryByProduct.get(firstWithStock.id)?.currentQty || 0
      : 0;
    setRows(
      firstWithStock
        ? [{ productId: firstWithStock.id, systemQty: sysQty, physicalQty: sysQty, notes: '' }]
        : []
    );
    setFormOpen(true);
  };

  const openEdit = (opn: StockOpname) => {
    setEditing(opn);
    setOpnameNumber(opn.opnameNumber);
    setOpnameDate(opn.opnameDate);
    setPic(opn.pic);
    setNotes(opn.notes || '');
    setRows(
      opn.items.map((i) => ({
        productId: i.productId,
        systemQty: i.systemQty,
        physicalQty: i.physicalQty,
        notes: i.notes || '',
      }))
    );
    setFormOpen(true);
  };

  const loadAllActiveStock = () => {
    const active = db.products
      .map((p) => ({ p, inv: inventoryByProduct.get(p.id) }))
      .filter((x) => (x.inv?.currentQty || 0) !== 0);
    if (active.length === 0) {
      alert('Belum ada barang dengan saldo stok aktif.');
      return;
    }
    setRows(
      active.map(({ p, inv }) => ({
        productId: p.id,
        systemQty: inv?.currentQty || 0,
        physicalQty: inv?.currentQty || 0,
        notes: '',
      }))
    );
  };

  const addRow = () => {
    const usedIds = new Set(rows.map((r) => r.productId));
    const nextProd = db.products.find((p) => !usedIds.has(p.id)) || db.products[0];
    if (!nextProd) return;
    const sys = inventoryByProduct.get(nextProd.id)?.currentQty || 0;
    setRows((prev) => [
      ...prev,
      { productId: nextProd.id, systemQty: sys, physicalQty: sys, notes: '' },
    ]);
  };

  const updateRow = (idx: number, patch: Partial<EditableOpnameRow>) => {
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        const next = { ...r, ...patch };
        if (patch.productId && patch.productId !== r.productId) {
          const sys = inventoryByProduct.get(patch.productId)?.currentQty || 0;
          next.systemQty = sys;
          next.physicalQty = sys;
        }
        return next;
      })
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const items: StockOpnameItem[] = rows
      .filter((r) => r.productId)
      .map((r) => {
        const prod = db.products.find((p) => p.id === r.productId);
        const sys = Number(r.systemQty) || 0;
        const phy = Number(r.physicalQty) || 0;
        return {
          productId: r.productId,
          productName: prod?.name || 'Barang',
          category: prod?.category || 'Sayur',
          unit: prod?.unit || 'Kg',
          systemQty: sys,
          physicalQty: phy,
          diffQty: Number((phy - sys).toFixed(4)),
          notes: r.notes.trim(),
        };
      });

    if (items.length === 0) {
      alert('Tambahkan minimal 1 barang untuk stok opname.');
      return;
    }

    setSaving(true);
    try {
      const payload: Partial<StockOpname> = {
        opnameNumber: opnameNumber.trim() || nextOpnameNumber(),
        opnameDate,
        pic,
        notes: notes.trim(),
        items,
      };
      if (editing) await onUpdateOpname(editing.id, payload);
      else await onCreateOpname(payload);
      setFormOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const sortedOpnames = useMemo(
    () => [...db.opnames].sort((a, b) => b.opnameDate.localeCompare(a.opnameDate)),
    [db.opnames]
  );

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Stok Opname (SO) Per Barang"
        subtitle="Cek stok fisik gudang vs stok sistem (susut, layu, rusak, atau selisih hitung). Nilai kerugian otomatis tercatat di laporan keuangan."
        actions={
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl bg-[#181715] text-white hover:bg-[#2F2C28] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Buat Stok Opname
          </button>
        }
      />

      <div className="bg-white rounded-2xl border border-[#E2DCD2] overflow-hidden">
        {sortedOpnames.length === 0 ? (
          <EmptyState
            title="Belum ada riwayat stok opname"
            description="Lakukan stok opname berkala untuk menjaga akurasi stok fisik gudang."
            action={
              <button
                onClick={openCreate}
                className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#181715] text-white cursor-pointer"
              >
                + Mulai Stok Opname
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F9F7F3] border-b border-[#E2DCD2] text-[11px] uppercase text-[#6C665E]">
                  <th className="py-3 px-4 text-left">Tanggal</th>
                  <th className="py-3 px-4 text-left">No. Opname</th>
                  <th className="py-3 px-4 text-left">PIC Pemeriksa</th>
                  <th className="py-3 px-4 text-center">Barang Dicek</th>
                  <th className="py-3 px-4 text-left">Catatan</th>
                  <th className="py-3 px-4 text-right">Nilai Kerugian</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE7DE]">
                {sortedOpnames.map((opn) => {
                  const impact = opnameValueImpactById.get(opn.id) || 0;
                  const diffItemsCount = opn.items.filter((i) => i.diffQty !== 0).length;
                  return (
                    <tr key={opn.id} className="hover:bg-[#FAF8F4]">
                      <td className="py-3 px-4 whitespace-nowrap text-[#6C665E]">
                        {formatDateID(opn.opnameDate)}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-[#181715] whitespace-nowrap">
                        {opn.opnameNumber}
                      </td>
                      <td className="py-3 px-4 text-[#47423B] whitespace-nowrap">{opn.pic}</td>
                      <td className="py-3 px-4 text-center">
                        <Badge color={diffItemsCount > 0 ? 'amber' : 'emerald'}>
                          {opn.items.length} item ({diffItemsCount} selisih)
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-[#6C665E] max-w-xs truncate">
                        {opn.notes || '-'}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                          impact < 0
                            ? 'text-[#9E2A2B]'
                            : impact > 0
                              ? 'text-[#2C553A]'
                              : 'text-[#6C665E]'
                        }`}
                      >
                        {impact < 0
                          ? `Rugi ${formatRupiah(Math.abs(impact))}`
                          : impact > 0
                            ? `Lebih +${formatRupiah(impact)}`
                            : 'Rp 0'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <ActionButtons
                          onView={() => setViewItem(opn)}
                          onEdit={() => openEdit(opn)}
                          onDelete={() => setDeleteTarget(opn)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Form Stok Opname */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={
          editing ? `Edit Stok Opname — ${editing.opnameNumber}` : 'Form Stok Opname Per Barang'
        }
        subtitle="Masukkan stok fisik hasil timbang/hitung gudang. Barang susut/rusak otomatis dicatat sebagai Nilai Kerugian."
        size="2xl"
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
              form="opname-form"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold rounded-xl bg-[#181715] text-white hover:bg-[#2F2C28] cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Stok Opname'}
            </button>
          </>
        }
      >
        <form id="opname-form" onSubmit={handleSave} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#F9F7F3] p-4 rounded-xl border border-[#E2DCD2]">
            <div>
              <label className="flex items-center justify-between text-xs font-semibold text-[#6C665E] mb-1">
                <span>No. Stok Opname *</span>
                <span className="px-1.5 py-0.5 rounded-full bg-[#E8F0EA] text-[#234B31] text-[9px] font-bold">
                  AUTO
                </span>
              </label>
              <input
                required
                value={opnameNumber}
                onChange={(e) => setOpnameNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border font-semibold field-auto"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                Tanggal Opname *
              </label>
              <input
                type="date"
                required
                value={opnameDate}
                onChange={(e) => setOpnameDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9] bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                PIC Pemeriksa *
              </label>
              <SearchableSelect
                searchable={false}
                options={db.pics.map((p) => ({ value: p.name, label: p.name, sublabel: p.role }))}
                value={pic}
                onChange={setPic}
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                Catatan Opname
              </label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Contoh: Pemeriksaan mingguan chiller sayur & buah..."
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9] bg-white"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-[#181715]">Daftar Barang Diopname</h4>
              <div className="flex gap-2">
                {!editing && (
                  <button
                    type="button"
                    onClick={loadAllActiveStock}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-[#DCD5C9] bg-[#F9F7F3] text-[#181715] hover:bg-[#ECE7DE] cursor-pointer"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" /> Muat Semua Stok Aktif
                  </button>
                )}
                <button
                  type="button"
                  onClick={addRow}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-xl bg-[#E8F0EA] text-[#234B31] border border-[#CBE0D1] hover:bg-[#dce9df] cursor-pointer"
                >
                  + Tambah Barang
                </button>
              </div>
            </div>

            <div className="border border-[#E2DCD2] rounded-xl overflow-visible">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F9F7F3] border-b border-[#E2DCD2] text-[11px] uppercase text-[#6C665E]">
                    <th className="py-2.5 px-3 text-left min-w-[230px]">Nama Barang (Cari Cepat)</th>
                    <th className="py-2.5 px-3 text-right w-28">Stok Sistem</th>
                    <th className="py-2.5 px-3 text-right w-28">Stok Fisik</th>
                    <th className="py-2.5 px-3 text-right w-28">Selisih</th>
                    <th className="py-2.5 px-3 text-left">Keterangan Selisih</th>
                    <th className="py-2.5 px-2 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE7DE]">
                  {rows.map((row, idx) => {
                    const prod = db.products.find((p) => p.id === row.productId);
                    const diff = Number((row.physicalQty - row.systemQty).toFixed(4));
                    return (
                      <tr key={idx}>
                        <td className="p-2">
                          <SearchableSelect
                            compact
                            options={productSelectOptions}
                            value={row.productId}
                            onChange={(val) => updateRow(idx, { productId: val })}
                            placeholder="Pilih barang..."
                            searchPlaceholder="Ketik nama barang..."
                          />
                        </td>
                        <td className="p-2 text-right">
                          <span className="inline-block px-2.5 py-1.5 rounded-xl border field-auto font-mono font-bold tabular-nums text-xs">
                            {formatNumber(row.systemQty)} {prod?.unit}
                          </span>
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={row.physicalQty}
                            onChange={(e) =>
                              updateRow(idx, { physicalQty: parseFloat(e.target.value) || 0 })
                            }
                            className="w-full px-2.5 py-1.5 text-xs font-mono text-right rounded-xl border border-[#DCD5C9] font-bold tabular-nums"
                          />
                        </td>
                        <td
                          className={`p-2 text-right font-mono font-bold tabular-nums text-xs ${
                            diff < 0
                              ? 'text-[#9E2A2B]'
                              : diff > 0
                                ? 'text-[#2C553A]'
                                : 'text-[#8A8379]'
                          }`}
                        >
                          {diff > 0 ? '+' : ''}
                          {formatNumber(diff)} {prod?.unit}
                        </td>
                        <td className="p-2">
                          <input
                            value={row.notes}
                            onChange={(e) => updateRow(idx, { notes: e.target.value })}
                            placeholder="Misal: Layu / susut timbang..."
                            className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-[#DCD5C9]"
                          />
                        </td>
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            disabled={rows.length <= 1}
                            onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1.5 text-[#8A8379] hover:text-[#9E2A2B] disabled:opacity-30 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </form>
      </Modal>

      {/* Modal Detail Opname */}
      <Modal
        open={!!viewItem}
        onClose={() => setViewItem(null)}
        title={`Detail Stok Opname — ${viewItem?.opnameNumber || ''}`}
        subtitle={viewItem ? `${formatDateID(viewItem.opnameDate)} • PIC: ${viewItem.pic}` : ''}
        size="xl"
      >
        {viewItem && (
          <div className="space-y-4">
            <div className="border border-[#E2DCD2] rounded-xl overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F9F7F3] border-b border-[#E2DCD2] text-[11px] uppercase text-[#6C665E]">
                    <th className="py-2.5 px-3 text-left">Barang</th>
                    <th className="py-2.5 px-3 text-right">Stok Sistem</th>
                    <th className="py-2.5 px-3 text-right">Stok Fisik</th>
                    <th className="py-2.5 px-3 text-right">Selisih</th>
                    <th className="py-2.5 px-3 text-left">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE7DE]">
                  {viewItem.items.map((item, idx) => (
                    <tr key={idx}>
                      <td className="py-2.5 px-3 font-semibold">
                        {item.productName}{' '}
                        <span className="text-xs text-[#8A8379]">({item.unit})</span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatNumber(item.systemQty)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">
                        {formatNumber(item.physicalQty)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono font-bold tabular-nums ${
                          item.diffQty < 0
                            ? 'text-[#9E2A2B]'
                            : item.diffQty > 0
                              ? 'text-[#2C553A]'
                              : 'text-[#8A8379]'
                        }`}
                      >
                        {item.diffQty > 0 ? '+' : ''}
                        {formatNumber(item.diffQty)} {item.unit}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-[#6C665E]">{item.notes || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-between items-center bg-[#FCECEC] rounded-xl p-3.5 border border-[#F2C9C9] text-sm">
              <span className="font-semibold text-[#9E2A2B]">
                Total Nilai Kerugian / Selisih Opname:
              </span>
              <span className="font-mono font-bold tabular-nums text-[#9E2A2B]">
                {(() => {
                  const val = opnameValueImpactById.get(viewItem.id) || 0;
                  if (val < 0) return `Rugi ${formatRupiah(Math.abs(val))}`;
                  if (val > 0) return `Lebih +${formatRupiah(val)}`;
                  return 'Rp 0';
                })()}
              </span>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        message={`Hapus dokumen stok opname ${deleteTarget?.opnameNumber}? Saldo stok gudang akan kembali seperti sebelum opname ini.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeleteOpname(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
