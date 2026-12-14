import React, { useMemo, useState } from 'react';
import { CheckCircle2, AlertCircle, Printer } from 'lucide-react';
import { SectionHeader } from '../components/ui';
import type { DatabaseState } from '../../shared/types';
import { computeBalanceSheet } from '../../shared/financeEngine';
import { formatDateLongID, formatRupiah, todayISO } from '../../shared/formatters';

export function BalanceSheetPage({ db }: { db: DatabaseState }) {
  const [asOfDate, setAsOfDate] = useState(todayISO());
  const bs = useMemo(() => computeBalanceSheet(db, asOfDate), [db, asOfDate]);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Neraca Simple (Balance Sheet)"
        subtitle="Posisi Aktiva (Kas, Piutang, Persediaan Stok Gudang FIFO, Aset Tetap) vs Pasiva (Utang Supplier, Modal Awal Payment, Laba Berjalan)."
        actions={
          <div className="flex items-center gap-2.5">
            <label className="text-xs font-semibold text-[#64748B]">Per Tanggal:</label>
            <input
              type="date"
              value={asOfDate}
              onChange={(e) => setAsOfDate(e.target.value)}
              className="px-3 py-2 text-sm rounded-xl border border-[#CBD5E1] bg-white"
            />
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl bg-[#059669] text-white hover:bg-[#047857] cursor-pointer"
            >
              <Printer className="w-4 h-4" /> Cetak
            </button>
          </div>
        }
      />

      <div id="printable-document" className="space-y-5">
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#0F172A]">{db.profile.storeName}</h2>
            <p className="text-sm text-[#64748B]">
              Laporan Neraca Sederhana — Per {formatDateLongID(asOfDate)}
            </p>
          </div>
          {bs.isBalanced ? (
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857] text-sm font-bold">
              <CheckCircle2 className="w-5 h-5 text-[#059669]" />
              NERACA SEIMBANG (BALANCED)
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] text-sm font-bold">
              <AlertCircle className="w-5 h-5 text-[#DC2626]" />
              TIDAK SEIMBANG (Selisih {formatRupiah(bs.totalAssets - bs.totalLiabilitiesAndEquity)})
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-5">
              <div className="border-b-2 border-[#059669] pb-2">
                <h3 className="text-base font-bold text-[#0F172A] uppercase tracking-wide">
                  AKTIVA (ASET)
                </h3>
              </div>

              <div className="space-y-2 text-sm">
                <p className="text-[11px] font-bold uppercase text-[#64748B]">Aset Lancar</p>
                <div className="flex justify-between py-2 border-b border-[#F1F5F9]">
                  <span className="text-[#0F172A]">Kas & Bank (Semua Payment Method)</span>
                  <span className="font-mono font-bold tabular-nums">
                    {formatRupiah(bs.cashAndBank)}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-[#F1F5F9]">
                  <span className="text-[#0F172A]">Piutang Usaha (Sisa Tagihan PR)</span>
                  <span className="font-mono font-bold tabular-nums">
                    {formatRupiah(bs.accountsReceivable)}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-[#F1F5F9]">
                  <div>
                    <span className="text-[#0F172A]">Persediaan Stok Gudang (FIFO)</span>
                    <p className="text-[11px] text-[#94A3B8]">
                      Akumulasi nilai sayur & buah yang masih tersedia di gudang
                    </p>
                  </div>
                  <span className="font-mono font-bold text-[#059669] tabular-nums">
                    {formatRupiah(bs.inventoryFifoValue)}
                  </span>
                </div>
                <div className="flex justify-between py-2 px-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl font-bold">
                  <span>Total Aset Lancar</span>
                  <span className="font-mono tabular-nums">
                    {formatRupiah(bs.totalCurrentAssets)}
                  </span>
                </div>
              </div>

              <div className="space-y-2 text-sm">
                <p className="text-[11px] font-bold uppercase text-[#64748B]">Aset Tetap</p>
                <div className="flex justify-between py-2 border-b border-[#F1F5F9]">
                  <span className="text-[#0F172A]">Peralatan, Timbangan & Chiller Toko</span>
                  <span className="font-mono font-bold tabular-nums">
                    {formatRupiah(bs.fixedAssets)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex justify-between items-center py-3.5 px-4 rounded-xl bg-[#059669] text-white text-base">
              <span className="font-bold">TOTAL AKTIVA (ASET)</span>
              <span className="font-mono font-bold text-[#6EE7B7] tabular-nums">
                {formatRupiah(bs.totalAssets)}
              </span>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-5">
              <div className="border-b-2 border-[#059669] pb-2">
                <h3 className="text-base font-bold text-[#0F172A] uppercase tracking-wide">
                  PASIVA (KEWAJIBAN & EKUITAS)
                </h3>
              </div>

              <div className="space-y-2 text-sm">
                <p className="text-[11px] font-bold uppercase text-[#64748B]">Kewajiban (Utang)</p>
                <div className="flex justify-between py-2 border-b border-[#F1F5F9]">
                  <span className="text-[#0F172A]">Utang Usaha Supplier (Belum Lunas)</span>
                  <span className="font-mono font-bold text-[#DC2626] tabular-nums">
                    {formatRupiah(bs.accountsPayable)}
                  </span>
                </div>
                <div className="flex justify-between py-2 px-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl font-bold">
                  <span>Total Kewajiban</span>
                  <span className="font-mono tabular-nums">
                    {formatRupiah(bs.totalLiabilities)}
                  </span>
                </div>
              </div>

              <div className="space-y-2 text-sm">
                <p className="text-[11px] font-bold uppercase text-[#64748B]">Ekuitas (Modal)</p>
                <div className="flex justify-between py-2 border-b border-[#F1F5F9]">
                  <span className="text-[#0F172A]">Modal Disetor (Saldo Awal Payment + Setoran)</span>
                  <span className="font-mono font-bold tabular-nums">
                    {formatRupiah(bs.paidInCapital)}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-[#F1F5F9]">
                  <span className="text-[#0F172A]">Prive / Penarikan Pemilik</span>
                  <span className="font-mono font-semibold text-[#DC2626] tabular-nums">
                    ({formatRupiah(bs.prive)})
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-[#F1F5F9]">
                  <span className="text-[#0F172A]">Laba / (Rugi) Berjalan</span>
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      bs.currentEarnings >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'
                    }`}
                  >
                    {formatRupiah(bs.currentEarnings)}
                  </span>
                </div>
                <div className="flex justify-between py-2 px-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl font-bold">
                  <span>Total Ekuitas</span>
                  <span className="font-mono tabular-nums">{formatRupiah(bs.totalEquity)}</span>
                </div>
              </div>
            </div>

            <div className="flex justify-between items-center py-3.5 px-4 rounded-xl bg-[#059669] text-white text-base">
              <span className="font-bold">TOTAL PASIVA</span>
              <span className="font-mono font-bold text-[#6EE7B7] tabular-nums">
                {formatRupiah(bs.totalLiabilitiesAndEquity)}
              </span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-6">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] mb-4">
            Rincian Perhitungan Laba / (Rugi) Berjalan (Basis FIFO)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-sm">
            <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <p className="text-xs text-[#64748B]">Pendapatan Penjualan</p>
              <p className="font-mono font-bold text-[#0F172A] tabular-nums mt-1">
                {formatRupiah(bs.incomeStatement.revenue)}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <p className="text-xs text-[#64748B]">(-) HPP Barang (FIFO)</p>
              <p className="font-mono font-bold text-[#DC2626] tabular-nums mt-1">
                {formatRupiah(bs.incomeStatement.fifoCogs)}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0]">
              <p className="text-xs text-[#047857]">Laba Kotor</p>
              <p className="font-mono font-bold text-[#047857] tabular-nums mt-1">
                {formatRupiah(bs.incomeStatement.grossProfit)}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <p className="text-xs text-[#64748B]">(-) Beban Operasional</p>
              <p className="font-mono font-bold text-[#DC2626] tabular-nums mt-1">
                {formatRupiah(bs.incomeStatement.operatingExpenses)}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA]">
              <p className="text-xs text-[#DC2626]">(-) Nilai Kerugian SO</p>
              <p className="font-mono font-bold text-[#DC2626] tabular-nums mt-1">
                {formatRupiah(bs.incomeStatement.opnameShrinkageNet)}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#059669] text-white">
              <p className="text-xs text-[#94A3B8]">Laba Bersih</p>
              <p className="font-mono font-bold text-[#6EE7B7] tabular-nums mt-1">
                {formatRupiah(bs.incomeStatement.netProfit)}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
