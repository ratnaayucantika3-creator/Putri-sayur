import React, { useMemo, useState } from 'react';
import {
  Boxes,
  AlertTriangle,
  CheckCircle2,
  TrendingDown,
  Eye,
  Layers,
  Image as ImageIcon,
} from 'lucide-react';
import { Badge, Modal, SearchInput, SectionHeader, StatCard } from '../components/ui';
import { SearchableSelect } from '../components/SearchableSelect';
import { PRODUCT_CATEGORY_PRESETS, type ProductInventorySummary } from '../../shared/types';
import { formatDateID, formatNumber, formatRupiah } from '../../shared/formatters';

export function InventoryPage({
  inventoryList,
  totalFifoValue,
  onNavigate,
}: {
  inventoryList: ProductInventorySummary[];
  totalFifoValue: number;
  onNavigate: (tab: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [filterCat, setFilterCat] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'IN_STOCK' | 'LOW' | 'SAFE'>('ALL');
  const [selectedItem, setSelectedItem] = useState<ProductInventorySummary | null>(null);

  const categoryOptions = useMemo(() => {
    const set = new Set<string>(PRODUCT_CATEGORY_PRESETS);
    inventoryList.forEach((i) => i.product.category && set.add(i.product.category));
    return [
      { value: 'ALL', label: 'Semua Kategori' },
      ...Array.from(set).map((c) => ({ value: c, label: c })),
    ];
  }, [inventoryList]);

  const lowCount = inventoryList.filter(
    (i) => i.status === 'MENIPIS' || i.status === 'HABIS' || i.status === 'MINUS'
  ).length;
  const safeCount = inventoryList.filter((i) => i.status === 'AMAN').length;
  const totalOutAll = inventoryList.reduce((s, i) => s + i.totalOutQty, 0);

  const sayurStokVal = inventoryList
    .filter((i) => i.product.category === 'Sayur')
    .reduce((s, i) => s + i.fifoValue, 0);
  const buahStokVal = inventoryList
    .filter((i) => i.product.category === 'Buah')
    .reduce((s, i) => s + i.fifoValue, 0);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return inventoryList.filter((i) => {
      if (filterCat !== 'ALL' && i.product.category !== filterCat) return false;
      if (filterStatus === 'IN_STOCK' && i.currentQty <= 0) return false;
      if (filterStatus === 'LOW' && i.status === 'AMAN') return false;
      if (filterStatus === 'SAFE' && i.status !== 'AMAN') return false;
      if (!q) return true;
      return (
        i.product.name.toLowerCase().includes(q) ||
        i.product.code.toLowerCase().includes(q) ||
        i.product.unit.toLowerCase().includes(q)
      );
    });
  }, [inventoryList, search, filterCat, filterStatus]);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Stok Gudang & Nilai Persediaan (FIFO)"
        subtitle="Pantau barang masuk, barang keluar, sisa stok menipis vs aman, serta total nilai stok yang masih tersedia di gudang (metode FIFO)."
        actions={
          <>
            <button
              onClick={() => onNavigate('purchases')}
              className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#059669] text-white hover:bg-[#047857] cursor-pointer"
            >
              + Belanja Restock
            </button>
            <button
              onClick={() => onNavigate('opname')}
              className="px-4 py-2 text-sm font-semibold rounded-xl border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F8FAFC] cursor-pointer"
            >
              Stok Opname
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Total Nilai Stok Gudang (FIFO)"
          value={formatRupiah(totalFifoValue)}
          subtext={`Sayur ${formatRupiah(sayurStokVal)} • Buah ${formatRupiah(buahStokVal)}`}
          icon={<Boxes className="w-5 h-5" />}
          accent="indigo"
        />
        <StatCard
          label="Stok Menipis / Kosong"
          value={`${lowCount} Barang`}
          subtext="Di bawah batas min. stok gudang"
          icon={<AlertTriangle className="w-5 h-5" />}
          accent="amber"
        />
        <StatCard
          label="Stok Gudang Aman"
          value={`${safeCount} Barang`}
          subtext="Persediaan masih mencukupi"
          icon={<CheckCircle2 className="w-5 h-5" />}
          accent="emerald"
        />
        <StatCard
          label="Total Barang Keluar"
          value={`${formatNumber(totalOutAll)} Unit`}
          subtext="Akumulasi qty terkirim ke customer"
          icon={<TrendingDown className="w-5 h-5" />}
          accent="blue"
        />
      </div>

      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 flex flex-wrap items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Cari kode, nama sayur, atau buah di gudang..."
          className="flex-1 min-w-[240px]"
        />
        <SearchableSelect
          searchable={false}
          options={categoryOptions}
          value={filterCat}
          onChange={setFilterCat}
          className="w-44"
        />
        <SearchableSelect
          searchable={false}
          options={[
            { value: 'ALL', label: 'Semua Status Stok' },
            { value: 'IN_STOCK', label: 'Ada Stok Fisik (> 0)' },
            { value: 'LOW', label: 'Stok Menipis / Kosong' },
            { value: 'SAFE', label: 'Stok Aman' },
          ]}
          value={filterStatus}
          onChange={(val) => setFilterStatus(val as 'ALL' | 'IN_STOCK' | 'LOW' | 'SAFE')}
          className="w-48"
        />
      </div>

      <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden">
        <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10">
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase text-[#64748B]">
                <th className="py-3 px-4 text-left">Barang</th>
                <th className="py-3 px-4 text-left">Kategori</th>
                <th className="py-3 px-4 text-right">Barang Masuk</th>
                <th className="py-3 px-4 text-right">Barang Keluar</th>
                <th className="py-3 px-4 text-right">Selisih SO</th>
                <th className="py-3 px-4 text-right">Sisa Stok</th>
                <th className="py-3 px-4 text-center">Status Gudang</th>
                <th className="py-3 px-4 text-right">Nilai Stok Gudang (FIFO)</th>
                <th className="py-3 px-4 text-center">Kartu Stok</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {filtered.map((item) => (
                <tr key={item.product.id} className="hover:bg-[#F8FAFC]">
                  <td className="py-2.5 px-4">
                    <div className="flex items-center gap-2.5">
                      {item.product.imageUrl ? (
                        <img
                          src={item.product.imageUrl}
                          alt=""
                          className="w-9 h-9 rounded-lg object-cover border border-[#E2E8F0] shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-lg bg-[#F1F5F9] border border-[#E2E8F0] flex items-center justify-center text-[#94A3B8] shrink-0">
                          <ImageIcon className="w-4 h-4" />
                        </div>
                      )}
                      <div>
                        <p className="font-semibold text-[#0F172A]">{item.product.name}</p>
                        <p className="text-xs text-[#64748B]">
                          <span className="font-mono">{item.product.code}</span> • Min:{' '}
                          {item.product.minStock} {item.product.unit}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 px-4">
                    <Badge color={item.product.category === 'Sayur' ? 'emerald' : 'orange'}>
                      {item.product.category}
                    </Badge>
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#059669] font-medium whitespace-nowrap">
                    +{formatNumber(item.totalInQty)} {item.product.unit}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#DC2626] font-medium whitespace-nowrap">
                    -{formatNumber(item.totalOutQty)} {item.product.unit}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#64748B]">
                    {item.opnameNetQty === 0
                      ? '-'
                      : `${item.opnameNetQty > 0 ? '+' : ''}${formatNumber(item.opnameNetQty)}`}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-[#0F172A] whitespace-nowrap">
                    {formatNumber(item.currentQty)} {item.product.unit}
                  </td>
                  <td className="py-2.5 px-4 text-center">
                    {item.status === 'AMAN' && <Badge color="emerald">Stok Aman</Badge>}
                    {item.status === 'MENIPIS' && <Badge color="amber">Stok Menipis</Badge>}
                    {item.status === 'HABIS' && <Badge color="rose">Kosong</Badge>}
                    {item.status === 'MINUS' && <Badge color="rose">Stok Minus!</Badge>}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-[#0F172A] whitespace-nowrap">
                    {formatRupiah(item.fifoValue)}
                  </td>
                  <td className="py-2.5 px-4 text-center">
                    <button
                      onClick={() => setSelectedItem(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg text-[#0F172A] bg-[#F1F5F9] hover:bg-[#ECFDF5] hover:text-[#047857] transition cursor-pointer"
                      title="Lihat Batch FIFO & Kartu Stok"
                    >
                      <Eye className="w-3.5 h-3.5" /> Detail
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={!!selectedItem}
        onClose={() => setSelectedItem(null)}
        title={`Kartu Stok & Batch FIFO — ${selectedItem?.product.name || ''}`}
        subtitle={
          selectedItem
            ? `${selectedItem.product.code} • ${selectedItem.product.category} • Satuan: ${selectedItem.product.unit}`
            : ''
        }
        size="xl"
      >
        {selectedItem && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-[#F8FAFC] p-3.5 rounded-xl border border-[#E2E8F0]">
                <p className="text-[#64748B]">Sisa Stok Gudang</p>
                <p className="text-lg font-mono font-bold text-[#0F172A] mt-0.5 tabular-nums">
                  {formatNumber(selectedItem.currentQty)} {selectedItem.product.unit}
                </p>
              </div>
              <div className="bg-[#ECFDF5] p-3.5 rounded-xl border border-[#A7F3D0]">
                <p className="text-[#047857]">Nilai Stok Gudang (FIFO)</p>
                <p className="text-lg font-mono font-bold text-[#047857] mt-0.5 tabular-nums">
                  {formatRupiah(selectedItem.fifoValue)}
                </p>
              </div>
              <div className="bg-[#F8FAFC] p-3.5 rounded-xl border border-[#E2E8F0]">
                <p className="text-[#64748B]">Total Masuk / Keluar</p>
                <p className="text-sm font-mono font-bold text-[#0F172A] mt-1 tabular-nums">
                  +{formatNumber(selectedItem.totalInQty)} / -{formatNumber(selectedItem.totalOutQty)}
                </p>
              </div>
              <div className="bg-[#F8FAFC] p-3.5 rounded-xl border border-[#E2E8F0]">
                <p className="text-[#64748B]">Harga Jual Katalog</p>
                <p className="text-sm font-mono font-bold text-[#059669] mt-1 tabular-nums">
                  {formatRupiah(selectedItem.product.catalogPrice)} / {selectedItem.product.unit}
                </p>
              </div>
            </div>

            <div>
              <h4 className="text-sm font-bold text-[#0F172A] flex items-center gap-1.5 mb-2">
                <Layers className="w-4 h-4 text-[#059669]" />
                Sisa Batch Masuk (FIFO) di Gudang
              </h4>
              {selectedItem.layers.length === 0 ? (
                <p className="text-xs text-[#64748B] bg-[#F8FAFC] p-3 rounded-xl border border-[#E2E8F0]">
                  Belum ada sisa stok aktif untuk barang ini.
                </p>
              ) : (
                <div className="border border-[#E2E8F0] rounded-xl overflow-hidden">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B] uppercase">
                        <th className="py-2 px-3 text-left">Tgl Masuk</th>
                        <th className="py-2 px-3 text-left">Nota / Sumber</th>
                        <th className="py-2 px-3 text-right">Qty Awal</th>
                        <th className="py-2 px-3 text-right">Sisa Qty</th>
                        <th className="py-2 px-3 text-right">Harga Beli FIFO</th>
                        <th className="py-2 px-3 text-right">Nilai Sisa Stok</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {selectedItem.layers.map((l) => (
                        <tr key={l.batchId}>
                          <td className="py-2 px-3">{formatDateID(l.date)}</td>
                          <td className="py-2 px-3">
                            <span className="font-mono font-bold">{l.sourceRef}</span> —{' '}
                            {l.sourceLabel}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {formatNumber(l.initialQty)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold tabular-nums">
                            {formatNumber(l.remainingQty)} {selectedItem.product.unit}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {formatRupiah(l.unitCost)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-[#059669] tabular-nums">
                            {formatRupiah(l.remainingValue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div>
              <h4 className="text-sm font-bold text-[#0F172A] mb-2">
                Riwayat Keluar-Masuk (Kartu Stok Gudang)
              </h4>
              {selectedItem.movements.length === 0 ? (
                <p className="text-xs text-[#64748B] bg-[#F8FAFC] p-3 rounded-xl border border-[#E2E8F0]">
                  Belum ada pergerakan keluar-masuk untuk barang ini.
                </p>
              ) : (
                <div className="border border-[#E2E8F0] rounded-xl overflow-hidden max-h-64 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B] uppercase">
                        <th className="py-2 px-3 text-left">Tanggal</th>
                        <th className="py-2 px-3 text-left">Aktivitas</th>
                        <th className="py-2 px-3 text-left">Referensi / Pihak</th>
                        <th className="py-2 px-3 text-right">Mutasi Qty</th>
                        <th className="py-2 px-3 text-right">HPP / Beli</th>
                        <th className="py-2 px-3 text-right">Sisa Saldo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {selectedItem.movements.map((m) => (
                        <tr key={m.id}>
                          <td className="py-2 px-3 whitespace-nowrap">{formatDateID(m.date)}</td>
                          <td className="py-2 px-3">
                            {m.type === 'MASUK_BELI' && <Badge color="emerald">Barang Masuk</Badge>}
                            {m.type === 'KELUAR_JUAL' && <Badge color="blue">Barang Keluar</Badge>}
                            {m.type === 'OPNAME_MINUS' && <Badge color="rose">Susut / SO (-)</Badge>}
                            {m.type === 'OPNAME_PLUS' && <Badge color="indigo">Selisih SO (+)</Badge>}
                          </td>
                          <td className="py-2 px-3">
                            <span className="font-mono font-semibold">{m.reference}</span> •{' '}
                            {m.party}
                          </td>
                          <td
                            className={`py-2 px-3 text-right font-mono font-bold tabular-nums ${
                              m.qtyChange >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'
                            }`}
                          >
                            {m.qtyChange >= 0 ? '+' : ''}
                            {formatNumber(m.qtyChange)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {formatRupiah(m.unitCost)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold tabular-nums">
                            {formatNumber(m.balanceQtyAfter)} {selectedItem.product.unit}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
