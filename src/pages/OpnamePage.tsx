import React, { useMemo, useState } from 'react';
import { Plus, Trash2, ClipboardCheck, TrendingDown, TrendingUp, Scale } from 'lucide-react';
import {
  ActionButtons,
  Badge,
  ConfirmDialog,
  EmptyState,
  Modal,
  SectionHeader,
  StatCard,
} from '../components/ui';
import { DecimalInput } from '../components/DecimalInput';
import { SearchableSelect, type SelectOption } from '../components/SearchableSelect';
import type {
  DatabaseState,
  ProductInventorySummary,
  StockOpname,
  StockOpnameItem,
} from '../../shared/types';
import type { OpnameBreakdown } from '../../shared/financeEngine';
import { formatDateID, formatNumber, formatRupiah, todayISO } from '../../shared/formatters';

interface EditableOpnameRow {
  rowKey: string;
  productId: string;
  systemQty: number;
  physicalQty: number;
  notes: string;
}

export function OpnamePage({
  db,
  inventoryByProduct,
  opnameValueImpactById,
  opnameBreakdownById,
  opnameItemImpactByKey,
  totalOpnameLoss = 0,
  totalOpnameGain = 0,
  onCreateOpname,
  onUpdateOpname,
  onDeleteOpname,
}: {
  db: DatabaseState;
  inventoryByProduct: Map<string, ProductInventorySummary>;
  opnameValueImpactById: Map<string, number>;
  opnameBreakdownById?: Map<string, OpnameBreakdown>;
  opnameItemImpactByKey?: Map<string, { unitCost: number; valueImpact: number }>;
  totalOpnameLoss?: number;
  totalOpnameGain?: number;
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

  const getEstimatedUnitCost = (productId: string): number => {
    const inv = inventoryByProduct.get(productId);
    if (inv && inv.avgUnitCost > 0) return inv.avgUnitCost;
    const prod = db.products.find((p) => p.id === productId);
    return prod?.referenceBuyPrice || prod?.catalogPrice || 0;
  };

  const productSelectOptions = useMemo<SelectOption[]>(
    () =>
      db.products.map((p) => {
        const cur = inventoryByProduct.get(p.id)?.currentQty || 0;
        return {
          value: p.id,
          label: p.name,
          badge: `${formatNumber(cur)} ${p.unit}`,
          sublabel: `${p.category} • ${p.code} • HPP ~${formatRupiah(getEstimatedUnitCost(p.id))}`,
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
    setRows([]);
    setFormOpen(true);
  };

  const openEdit = (opn: StockOpname) => {
    setEditing(opn);
    setOpnameNumber(opn.opnameNumber);
    setOpnameDate(opn.opnameDate);
    setPic(opn.pic);
    setNotes(opn.notes || '');
    setRows(
      opn.items.map((i, idx) => ({
        rowKey: `oprow-${opn.id}-${idx}`,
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
      active.map(({ p, inv }, idx) => ({
        rowKey: `oprow-${Date.now()}-${idx}`,
        productId: p.id,
        systemQty: inv?.currentQty || 0,
        physicalQty: inv?.currentQty || 0,
        notes: '',
      }))
    );
  };

  const addRow = () => {
    setRows((prev) => [
      ...prev,
      {
        rowKey: `oprow-${Date.now()}-${prev.length}`,
        productId: '',
        systemQty: 0,
        physicalQty: 0,
        notes: '',
      },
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

  const liveFormSummary = useMemo(() => {
    let loss = 0;
    let gain = 0;
    for (const r of rows) {
      const diff = Number((r.physicalQty - r.systemQty).toFixed(4));
      const unitCost = getEstimatedUnitCost(r.productId);
      const val = diff * unitCost;
      if (val < 0) loss += Math.abs(val);
      else if (val > 0) gain += val;
    }
    return { loss, gain, net: gain - loss };
  }, [rows, inventoryByProduct, db.products]);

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
          category: prod?.category || '',
          unit: prod?.unit || db.units[0]?.name || '',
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

  const netOpnameImpact = totalOpnameGain - totalOpnameLoss;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Stok Opname (SO) Per Barang"
        subtitle="Cek stok fisik gudang vs stok sistem (susut, layu, rusak, atau lebih hitung). Selisih minus (-) menghitung Kerugian Rp, selisih plus (+) menghitung Surplus/Keuntungan Rp."
        actions={
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl bg-[#059669] text-white hover:bg-[#047857] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Buat Stok Opname
          </button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          label="Total Kerugian SO (Selisih Minus -)"
          value={totalOpnameLoss > 0 ? `- ${formatRupiah(totalOpnameLoss)}` : 'Rp 0'}
          subtext="Akumulasi nilai HPP barang susut / rusak / hilang"
          icon={<TrendingDown className="w-5 h-5" />}
          accent="rose"
        />
        <StatCard
          label="Total Surplus SO (Selisih Plus +)"
          value={totalOpnameGain > 0 ? `+ ${formatRupiah(totalOpnameGain)}` : 'Rp 0'}
          subtext="Akumulasi nilai HPP kelebihan stok fisik"
          icon={<TrendingUp className="w-5 h-5" />}
          accent="emerald"
        />
        <StatCard
          label="Dampak Bersih Stok Opname"
          value={
            netOpnameImpact < 0
              ? `- ${formatRupiah(Math.abs(netOpnameImpact))}`
              : netOpnameImpact > 0
                ? `+ ${formatRupiah(netOpnameImpact)}`
                : 'Rp 0'
          }
          subtext={`${db.opnames.length} dokumen stok opname tercatat`}
          icon={<Scale className="w-5 h-5" />}
          accent={netOpnameImpact < 0 ? 'amber' : 'blue'}
        />
      </div>

      <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden">
        {sortedOpnames.length === 0 ? (
          <EmptyState
            title="Belum ada riwayat stok opname"
            description="Lakukan stok opname berkala untuk menjaga akurasi stok fisik gudang."
            action={
              <button
                onClick={openCreate}
                className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#059669] text-white cursor-pointer"
              >
                + Mulai Stok Opname
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase text-[#64748B]">
                  <th className="py-3 px-4 text-left">Tanggal</th>
                  <th className="py-3 px-4 text-left">No. Opname</th>
                  <th className="py-3 px-4 text-left">PIC Pemeriksa</th>
                  <th className="py-3 px-4 text-center">Barang Dicek</th>
                  <th className="py-3 px-4 text-right">Kerugian (-)</th>
                  <th className="py-3 px-4 text-right">Surplus (+)</th>
                  <th className="py-3 px-4 text-right">Netto (Rp)</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {sortedOpnames.map((opn) => {
                  const impact = opnameValueImpactById.get(opn.id) || 0;
                  const bd = opnameBreakdownById?.get(opn.id) || {
                    loss: impact < 0 ? Math.abs(impact) : 0,
                    gain: impact > 0 ? impact : 0,
                    net: impact,
                  };
                  const diffItemsCount = opn.items.filter((i) => i.diffQty !== 0).length;
                  return (
                    <tr key={opn.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-4 whitespace-nowrap text-[#64748B]">
                        {formatDateID(opn.opnameDate)}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-[#0F172A] whitespace-nowrap">
                        {opn.opnameNumber}
                        {opn.notes && (
                          <p className="font-sans text-[11px] font-normal text-[#94A3B8] max-w-[200px] truncate">
                            {opn.notes}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-[#334155] whitespace-nowrap">{opn.pic}</td>
                      <td className="py-3 px-4 text-center">
                        <Badge color={diffItemsCount > 0 ? 'amber' : 'emerald'}>
                          {opn.items.length} item ({diffItemsCount} selisih)
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-[#DC2626] tabular-nums whitespace-nowrap">
                        {bd.loss > 0 ? `- ${formatRupiah(bd.loss)}` : '-'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-[#059669] tabular-nums whitespace-nowrap">
                        {bd.gain > 0 ? `+ ${formatRupiah(bd.gain)}` : '-'}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                          bd.net < 0
                            ? 'text-[#DC2626]'
                            : bd.net > 0
                              ? 'text-[#059669]'
                              : 'text-[#64748B]'
                        }`}
                      >
                        {bd.net < 0
                          ? `Rugi ${formatRupiah(Math.abs(bd.net))}`
                          : bd.net > 0
                            ? `Lebih +${formatRupiah(bd.net)}`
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

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={
          editing ? `Edit Stok Opname — ${editing.opnameNumber}` : 'Form Stok Opname Per Barang'
        }
        subtitle="Masukkan stok fisik hasil timbang/hitung gudang. Estimasi Rupiah kerugian (-) dan surplus (+) langsung terhitung real-time."
        size="2xl"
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
              form="opname-form"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold rounded-xl bg-[#059669] text-white hover:bg-[#047857] cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Stok Opname'}
            </button>
          </>
        }
      >
        <form id="opname-form" onSubmit={handleSave} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#F8FAFC] p-4 rounded-xl border border-[#E2E8F0]">
            <div>
              <label className="flex items-center justify-between text-xs font-semibold text-[#64748B] mb-1">
                <span>No. Stok Opname *</span>
                <span className="px-1.5 py-0.5 rounded-full bg-[#ECFDF5] text-[#047857] text-[9px] font-bold">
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
              <label className="block text-xs font-semibold text-[#64748B] mb-1">
                Tanggal Opname *
              </label>
              <input
                type="date"
                required
                value={opnameDate}
                onChange={(e) => setOpnameDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1] bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">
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
              <label className="block text-xs font-semibold text-[#64748B] mb-1">
                Catatan Opname
              </label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Catatan stok opname..."
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1] bg-white"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-[#0F172A]">Daftar Barang Diopname</h4>
              <div className="flex gap-2">
                {!editing && (
                  <button
                    type="button"
                    onClick={loadAllActiveStock}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" /> Muat Semua Stok Aktif
                  </button>
                )}
                <button
                  type="button"
                  onClick={addRow}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-xl bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0] hover:bg-[#D1FAE5] cursor-pointer"
                >
                  + Tambah Barang
                </button>
              </div>
            </div>

            <div className="border border-[#E2E8F0] rounded-xl overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase text-[#64748B]">
                    <th className="py-2.5 px-2.5 text-left min-w-[210px]">Nama Barang</th>
                    <th className="py-2.5 px-2.5 text-right w-24">Sistem</th>
                    <th className="py-2.5 px-2.5 text-right w-24">Fisik</th>
                    <th className="py-2.5 px-2.5 text-right w-24">Selisih</th>
                    <th className="py-2.5 px-2.5 text-right w-36">Nilai (+/- Rp)</th>
                    <th className="py-2.5 px-2.5 text-left min-w-[150px]">Keterangan</th>
                    <th className="py-2.5 px-2 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 px-4 text-center text-xs text-[#64748B]">
                        Belum ada barang diopname. Klik <strong>+ Tambah Barang</strong> atau{' '}
                        <strong>Muat Semua Stok Aktif</strong> di atas.
                      </td>
                    </tr>
                  ) : (
                    rows.map((row, idx) => {
                      const prod = db.products.find((p) => p.id === row.productId);
                      const diff = Number((row.physicalQty - row.systemQty).toFixed(4));
                      const unitCost = row.productId ? getEstimatedUnitCost(row.productId) : 0;
                      const rpImpact = diff * unitCost;
                      return (
                        <tr key={row.rowKey}>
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
                          <td className="p-2 text-right whitespace-nowrap">
                            <span className="inline-block px-2 py-1.5 rounded-xl border field-auto font-mono font-bold tabular-nums text-xs">
                              {formatNumber(row.systemQty)} {prod?.unit}
                            </span>
                          </td>
                          <td className="p-2">
                            <DecimalInput
                              min={0}
                              value={row.physicalQty}
                              onChange={(val) => updateRow(idx, { physicalQty: val })}
                              className="w-full px-2.5 py-1.5 text-xs font-mono text-right rounded-xl border border-[#CBD5E1] font-bold tabular-nums bg-white"
                            />
                          </td>
                          <td
                            className={`p-2 text-right font-mono font-bold tabular-nums text-xs whitespace-nowrap ${
                              diff < 0
                                ? 'text-[#DC2626]'
                                : diff > 0
                                  ? 'text-[#059669]'
                                  : 'text-[#94A3B8]'
                            }`}
                          >
                            {diff > 0 ? '+' : ''}
                            {formatNumber(diff)} {prod?.unit}
                          </td>
                          <td
                            className={`p-2 text-right font-mono font-bold tabular-nums text-xs whitespace-nowrap ${
                              rpImpact < 0
                                ? 'text-[#DC2626]'
                                : rpImpact > 0
                                  ? 'text-[#059669]'
                                  : 'text-[#94A3B8]'
                            }`}
                          >
                            {rpImpact < 0
                              ? `Rugi -${formatRupiah(Math.abs(rpImpact))}`
                              : rpImpact > 0
                                ? `Lebih +${formatRupiah(rpImpact)}`
                                : 'Rp 0'}
                          </td>
                          <td className="p-2">
                            <input
                              value={row.notes}
                              onChange={(e) => updateRow(idx, { notes: e.target.value })}
                              placeholder="Keterangan selisih..."
                              className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-[#CBD5E1]"
                            />
                          </td>
                          <td className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                              className="p-1.5 text-[#94A3B8] hover:text-[#DC2626] cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA]">
                <p className="text-[11px] font-semibold text-[#DC2626]">Estimasi Kerugian (-)</p>
                <p className="text-base font-mono font-bold text-[#DC2626] tabular-nums mt-0.5">
                  {liveFormSummary.loss > 0 ? `- ${formatRupiah(liveFormSummary.loss)}` : 'Rp 0'}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0]">
                <p className="text-[11px] font-semibold text-[#047857]">Estimasi Surplus (+)</p>
                <p className="text-base font-mono font-bold text-[#047857] tabular-nums mt-0.5">
                  {liveFormSummary.gain > 0 ? `+ ${formatRupiah(liveFormSummary.gain)}` : 'Rp 0'}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[#059669] text-white">
                <p className="text-[11px] text-[#94A3B8]">Dampak Bersih Dokumen Ini</p>
                <p className="text-base font-mono font-bold tabular-nums mt-0.5 text-[#6EE7B7]">
                  {liveFormSummary.net < 0
                    ? `Rugi -${formatRupiah(Math.abs(liveFormSummary.net))}`
                    : liveFormSummary.net > 0
                      ? `Lebih +${formatRupiah(liveFormSummary.net)}`
                      : 'Rp 0'}
                </p>
              </div>
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!viewItem}
        onClose={() => setViewItem(null)}
        title={`Detail Stok Opname — ${viewItem?.opnameNumber || ''}`}
        subtitle={viewItem ? `${formatDateID(viewItem.opnameDate)} • PIC: ${viewItem.pic}` : ''}
        size="xl"
      >
        {viewItem && (
          <div className="space-y-4">
            <div className="border border-[#E2E8F0] rounded-xl overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase text-[#64748B]">
                    <th className="py-2.5 px-3 text-left">Barang</th>
                    <th className="py-2.5 px-3 text-right">Stok Sistem</th>
                    <th className="py-2.5 px-3 text-right">Stok Fisik</th>
                    <th className="py-2.5 px-3 text-right">Selisih</th>
                    <th className="py-2.5 px-3 text-right">Dampak (+/- Rp)</th>
                    <th className="py-2.5 px-3 text-left">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {viewItem.items.map((item, idx) => {
                    const exactImpact = opnameItemImpactByKey?.get(
                      `${viewItem.id}:${item.productId}`
                    );
                    const rpVal =
                      exactImpact?.valueImpact ??
                      item.diffQty * getEstimatedUnitCost(item.productId);
                    return (
                      <tr key={idx}>
                        <td className="py-2.5 px-3 font-semibold">
                          {item.productName}{' '}
                          <span className="text-xs text-[#94A3B8]">({item.unit})</span>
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
                              ? 'text-[#DC2626]'
                              : item.diffQty > 0
                                ? 'text-[#059669]'
                                : 'text-[#94A3B8]'
                          }`}
                        >
                          {item.diffQty > 0 ? '+' : ''}
                          {formatNumber(item.diffQty)} {item.unit}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                            rpVal < 0
                              ? 'text-[#DC2626]'
                              : rpVal > 0
                                ? 'text-[#059669]'
                                : 'text-[#94A3B8]'
                          }`}
                        >
                          {rpVal < 0
                            ? `Rugi -${formatRupiah(Math.abs(rpVal))}`
                            : rpVal > 0
                              ? `Lebih +${formatRupiah(rpVal)}`
                              : 'Rp 0'}
                        </td>
                        <td className="py-2.5 px-3 text-xs text-[#64748B]">{item.notes || '-'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {(() => {
              const impact = opnameValueImpactById.get(viewItem.id) || 0;
              const bd = opnameBreakdownById?.get(viewItem.id) || {
                loss: impact < 0 ? Math.abs(impact) : 0,
                gain: impact > 0 ? impact : 0,
                net: impact,
              };
              return (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                  <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA]">
                    <p className="text-xs font-semibold text-[#DC2626]">Total Kerugian (-)</p>
                    <p className="font-mono font-bold text-[#DC2626] tabular-nums mt-0.5">
                      {bd.loss > 0 ? `- ${formatRupiah(bd.loss)}` : 'Rp 0'}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0]">
                    <p className="text-xs font-semibold text-[#047857]">Total Surplus (+)</p>
                    <p className="font-mono font-bold text-[#047857] tabular-nums mt-0.5">
                      {bd.gain > 0 ? `+ ${formatRupiah(bd.gain)}` : 'Rp 0'}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#059669] text-white">
                    <p className="text-xs text-[#94A3B8]">Dampak Bersih</p>
                    <p className="font-mono font-bold tabular-nums mt-0.5 text-[#6EE7B7]">
                      {bd.net < 0
                        ? `Rugi -${formatRupiah(Math.abs(bd.net))}`
                        : bd.net > 0
                          ? `Lebih +${formatRupiah(bd.net)}`
                          : 'Rp 0'}
                    </p>
                  </div>
                </div>
              );
            })()}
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
