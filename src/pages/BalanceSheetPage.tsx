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
            <label className="text-xs font-semibold text-[#6C665E]">Per Tanggal:</label>
            <input
              type="date"
              value={asOfDate}
              onChange={(e) => setAsOfDate(e.target.value)}
              className="px-3 py-2 text-sm rounded-xl border border-[#DCD5C9] bg-white"
            />
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl bg-[#181715] text-white hover:bg-[#2F2C28] cursor-pointer"
            >
              <Printer className="w-4 h-4" /> Cetak
            </button>
          </div>
        }
      />

      <div id="printable-document" className="space-y-5">
        <div className="bg-white rounded-2xl border border-[#E2DCD2] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#181715]">{db.profile.storeName}</h2>
            <p className="text-sm text-[#6C665E]">
              Laporan Neraca Sederhana — Per {formatDateLongID(asOfDate)}
            </p>
          </div>
          {bs.isBalanced ? (
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#E8F0EA] border border-[#CBE0D1] text-[#234B31] text-sm font-bold">
              <CheckCircle2 className="w-5 h-5 text-[#2C553A]" />
              NERACA SEIMBANG (BALANCED)
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FCECEC] border border-[#F2C9C9] text-[#9E2A2B] text-sm font-bold">
              <AlertCircle className="w-5 h-5 text-[#9E2A2B]" />
              TIDAK SEIMBANG (Selisih {formatRupiah(bs.totalAssets - bs.totalLiabilitiesAndEquity)})
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* AKTIVA */}
          <div className="bg-white rounded-2xl border border-[#E2DCD2] p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-5">
              <div className="border-b-2 border-[#2C553A] pb-2">
                <h3 className="text-base font-bold text-[#181715] uppercase tracking-wide">
                  AKTIVA (ASET)
                </h3>
              </div>

              <div className="space-y-2 text-sm">
                <p className="text-[11px] font-bold uppercase text-[#6C665E]">Aset Lancar</p>
                <div className="flex justify-between py-2 border-b border-[#ECE7DE]">
                  <span className="text-[#181715]">Kas & Bank (Semua Payment Method)</span>
                  <span className="font-mono font-bold tabular-nums">
                    {formatRupiah(bs.cashAndBank)}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-[#ECE7DE]">
                  <span className="text-[#181715]">Piutang Usaha (Sisa Tagihan PR)</span>
                  <span className="font-mono font-bold tabular-nums">
                    {formatRupiah(bs.accountsReceivable)}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-[#ECE7DE]">
                  <div>
                    <span className="text-[#181715]">Persediaan Stok Gudang (FIFO)</span>
                    <p className="text-[11px] text-[#8A8379]">
                      Akumulasi nilai sayur & buah yang masih tersedia di gudang
                    </p>
                  </div>
                  <span className="font-mono font-bold text-[#2C553A] tabular-nums">
                    {formatRupiah(bs.inventoryFifoValue)}
                  </span>
                </div>
                <div className="flex justify-between py-2 px-3 bg-[#F9F7F3] border border-[#E2DCD2] rounded-xl font-bold">
                  <span>Total Aset Lancar</span>
                  <span className="font-mono tabular-nums">
                    {formatRupiah(bs.totalCurrentAssets)}
                  </span>
                </div>
              </div>

              <div className="space-y-2 text-sm">
                <p className="text-[11px] font-bold uppercase text-[#6C665E]">Aset Tetap</p>
                <div className="flex justify-between py-2 border-b border-[#ECE7DE]">
                  <span className="text-[#181715]">Peralatan, Timbangan & Chiller Toko</span>
                  <span className="font-mono font-bold tabular-nums">
                    {formatRupiah(bs.fixedAssets)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex justify-between items-center py-3.5 px-4 rounded-xl bg-[#181715] text-white text-base">
              <span className="font-bold">TOTAL AKTIVA (ASET)</span>
              <span className="font-mono font-bold text-[#A3D9B1] tabular-nums">
                {formatRupiah(bs.totalAssets)}
              </span>
            </div>
          </div>

          {/* PASIVA */}
          <div className="bg-white rounded-2xl border border-[#E2DCD2] p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-5">
              <div className="border-b-2 border-[#181715] pb-2">
                <h3 className="text-base font-bold text-[#181715] uppercase tracking-wide">
                  PASIVA (KEWAJIBAN & EKUITAS)
                </h3>
              </div>

              <div className="space-y-2 text-sm">
                <p className="text-[11px] font-bold uppercase text-[#6C665E]">Kewajiban (Utang)</p>
                <div className="flex justify-between py-2 border-b border-[#ECE7DE]">
                  <span className="text-[#181715]">Utang Usaha Supplier (Belum Lunas)</span>
                  <span className="font-mono font-bold text-[#9E2A2B] tabular-nums">
                    {formatRupiah(bs.accountsPayable)}
                  </span>
                </div>
                <div className="flex justify-between py-2 px-3 bg-[#F9F7F3] border border-[#E2DCD2] rounded-xl font-bold">
                  <span>Total Kewajiban</span>
                  <span className="font-mono tabular-nums">
                    {formatRupiah(bs.totalLiabilities)}
                  </span>
                </div>
              </div>

              <div className="space-y-2 text-sm">
                <p className="text-[11px] font-bold uppercase text-[#6C665E]">Ekuitas (Modal)</p>
                <div className="flex justify-between py-2 border-b border-[#ECE7DE]">
                  <span className="text-[#181715]">Modal Disetor (Saldo Awal Payment + Setoran)</span>
                  <span className="font-mono font-bold tabular-nums">
                    {formatRupiah(bs.paidInCapital)}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-[#ECE7DE]">
                  <span className="text-[#181715]">Prive / Penarikan Pemilik</span>
                  <span className="font-mono font-semibold text-[#9E2A2B] tabular-nums">
                    ({formatRupiah(bs.prive)})
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-[#ECE7DE]">
                  <span className="text-[#181715]">Laba / (Rugi) Berjalan</span>
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      bs.currentEarnings >= 0 ? 'text-[#2C553A]' : 'text-[#9E2A2B]'
                    }`}
                  >
                    {formatRupiah(bs.currentEarnings)}
                  </span>
                </div>
                <div className="flex justify-between py-2 px-3 bg-[#F9F7F3] border border-[#E2DCD2] rounded-xl font-bold">
                  <span>Total Ekuitas</span>
                  <span className="font-mono tabular-nums">{formatRupiah(bs.totalEquity)}</span>
                </div>
              </div>
            </div>

            <div className="flex justify-between items-center py-3.5 px-4 rounded-xl bg-[#181715] text-white text-base">
              <span className="font-bold">TOTAL PASIVA</span>
              <span className="font-mono font-bold text-[#A3D9B1] tabular-nums">
                {formatRupiah(bs.totalLiabilitiesAndEquity)}
              </span>
            </div>
          </div>
        </div>

        {/* Supporting Income Statement */}
        <div className="bg-white rounded-2xl border border-[#E2DCD2] p-6">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#6C665E] mb-4">
            Rincian Perhitungan Laba / (Rugi) Berjalan (Basis FIFO)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-sm">
            <div className="p-3.5 rounded-xl bg-[#F9F7F3] border border-[#E2DCD2]">
              <p className="text-xs text-[#6C665E]">Pendapatan Penjualan</p>
              <p className="font-mono font-bold text-[#181715] tabular-nums mt-1">
                {formatRupiah(bs.incomeStatement.revenue)}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F9F7F3] border border-[#E2DCD2]">
              <p className="text-xs text-[#6C665E]">(-) HPP Barang (FIFO)</p>
              <p className="font-mono font-bold text-[#9E2A2B] tabular-nums mt-1">
                {formatRupiah(bs.incomeStatement.fifoCogs)}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#E8F0EA] border border-[#CBE0D1]">
              <p className="text-xs text-[#234B31]">Laba Kotor</p>
              <p className="font-mono font-bold text-[#234B31] tabular-nums mt-1">
                {formatRupiah(bs.incomeStatement.grossProfit)}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F9F7F3] border border-[#E2DCD2]">
              <p className="text-xs text-[#6C665E]">(-) Beban Operasional</p>
              <p className="font-mono font-bold text-[#9E2A2B] tabular-nums mt-1">
                {formatRupiah(bs.incomeStatement.operatingExpenses)}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#FCECEC] border border-[#F2C9C9]">
              <p className="text-xs text-[#9E2A2B]">(-) Nilai Kerugian SO</p>
              <p className="font-mono font-bold text-[#9E2A2B] tabular-nums mt-1">
                {formatRupiah(bs.incomeStatement.opnameShrinkageNet)}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#181715] text-white">
              <p className="text-xs text-[#A8A298]">Laba Bersih</p>
              <p className="font-mono font-bold text-[#A3D9B1] tabular-nums mt-1">
                {formatRupiah(bs.incomeStatement.netProfit)}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
