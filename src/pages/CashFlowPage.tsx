import React, { useMemo, useState } from 'react';
import { Printer, Wallet, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import { SectionHeader } from '../components/ui';
import type { DatabaseState } from '../../shared/types';
import { computeCashFlow } from '../../shared/financeEngine';
import { formatDateLongID, formatRupiah, startOfMonthISO, todayISO } from '../../shared/formatters';

export function CashFlowPage({ db }: { db: DatabaseState }) {
  const [fromDate, setFromDate] = useState(db.profile.initialCapitalDate || startOfMonthISO());
  const [toDate, setToDate] = useState(todayISO());

  const report = useMemo(() => computeCashFlow(db, fromDate, toDate), [db, fromDate, toDate]);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Laporan Arus Kas (Cash Flow)"
        subtitle="Aliran kas masuk & keluar otomatis dari pembayaran customer, pembayaran/pelunasan supplier, biaya operasional, serta saldo awal per payment method."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-3 py-2 text-sm rounded-xl border border-[#DCD5C9] bg-white"
            />
            <span className="text-xs font-semibold text-[#6C665E]">s/d</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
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

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-[#E2DCD2] p-5">
          <p className="text-[11px] font-semibold text-[#6C665E] uppercase">Arus Kas Operasional</p>
          <p
            className={`text-2xl font-mono font-bold tabular-nums mt-1 ${
              report.netOperatingCash >= 0 ? 'text-[#2C553A]' : 'text-[#9E2A2B]'
            }`}
          >
            {formatRupiah(report.netOperatingCash)}
          </p>
          <p className="text-xs text-[#8A8379] mt-1">Customer − Bayar Supplier − Biaya Toko</p>
        </div>
        <div className="bg-white rounded-2xl border border-[#E2DCD2] p-5">
          <p className="text-[11px] font-semibold text-[#6C665E] uppercase">
            Kenaikan / (Penurunan) Kas
          </p>
          <p
            className={`text-2xl font-mono font-bold tabular-nums mt-1 ${
              report.netCashChange >= 0 ? 'text-[#2F4858]' : 'text-[#9E2A2B]'
            }`}
          >
            {report.netCashChange >= 0 ? '+' : ''}
            {formatRupiah(report.netCashChange)}
          </p>
          <p className="text-xs text-[#8A8379] mt-1">Periode terpilih</p>
        </div>
        <div className="bg-[#181715] text-white rounded-2xl p-5">
          <p className="text-[11px] font-semibold text-[#A8A298] uppercase flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5 text-[#A3D9B1]" /> Saldo Akhir Kas & Bank
          </p>
          <p className="text-2xl font-mono font-bold text-[#A3D9B1] tabular-nums mt-1">
            {formatRupiah(report.closingCash)}
          </p>
          <p className="text-xs text-[#A8A298] mt-1">Per {formatDateLongID(toDate)}</p>
        </div>
      </div>

      <div id="printable-document" className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-[#E2DCD2] p-6 space-y-6">
          <div className="border-b border-[#E2DCD2] pb-4">
            <h2 className="text-lg font-bold text-[#181715]">{db.profile.storeName}</h2>
            <p className="text-sm font-semibold text-[#2C553A]">Laporan Arus Kas</p>
            <p className="text-xs text-[#6C665E]">
              Periode: {formatDateLongID(fromDate)} s/d {formatDateLongID(toDate)}
            </p>
          </div>

          <div className="space-y-2 text-sm">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#6C665E]">
              A. Arus Kas dari Aktivitas Operasional
            </h3>
            <div className="flex justify-between py-1.5 border-b border-[#ECE7DE]">
              <span className="flex items-center gap-1.5 text-[#181715]">
                <ArrowUpRight className="w-4 h-4 text-[#2C553A]" />
                Penerimaan Pembayaran Customer (No. PR)
              </span>
              <span className="font-mono font-bold text-[#2C553A] tabular-nums">
                {formatRupiah(report.operatingInCustomerPayments)}
              </span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-[#ECE7DE]">
              <span className="flex items-center gap-1.5 text-[#181715]">
                <ArrowDownRight className="w-4 h-4 text-[#9E2A2B]" />
                Pembayaran Belanja Stok & Pelunasan Utang Supplier
              </span>
              <span className="font-mono font-semibold text-[#9E2A2B] tabular-nums">
                ({formatRupiah(report.operatingOutSupplierPayments)})
              </span>
            </div>
            {report.operatingOutExpensesByCategory.map((c) => (
              <div
                key={c.category}
                className="flex justify-between py-1 pl-6 text-[#6C665E] text-xs"
              >
                <span>Beban: {c.category}</span>
                <span className="font-mono tabular-nums text-[#9E2A2B]">
                  ({formatRupiah(c.amount)})
                </span>
              </div>
            ))}
            <div className="flex justify-between py-2 px-3 rounded-xl bg-[#F9F7F3] font-bold border border-[#E2DCD2]">
              <span>Arus Kas Bersih Aktivitas Operasional</span>
              <span
                className={`font-mono tabular-nums ${
                  report.netOperatingCash >= 0 ? 'text-[#2C553A]' : 'text-[#9E2A2B]'
                }`}
              >
                {formatRupiah(report.netOperatingCash)}
              </span>
            </div>
          </div>

          <div className="space-y-2 text-sm">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#6C665E]">
              B. Arus Kas dari Aktivitas Investasi
            </h3>
            <div className="flex justify-between py-1.5 border-b border-[#ECE7DE]">
              <span className="text-[#181715]">Pembelian Peralatan / Aset Tetap Toko</span>
              <span className="font-mono font-semibold text-[#9E2A2B] tabular-nums">
                ({formatRupiah(report.investingOutFixedAssets)})
              </span>
            </div>
            <div className="flex justify-between py-2 px-3 rounded-xl bg-[#F9F7F3] font-bold border border-[#E2DCD2]">
              <span>Arus Kas Bersih Aktivitas Investasi</span>
              <span className="font-mono tabular-nums text-[#181715]">
                {formatRupiah(report.netInvestingCash)}
              </span>
            </div>
          </div>

          <div className="space-y-2 text-sm">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#6C665E]">
              C. Arus Kas dari Aktivitas Pendanaan
            </h3>
            <div className="flex justify-between py-1.5 border-b border-[#ECE7DE]">
              <span className="text-[#181715]">Saldo Awal Payment Method / Setoran Modal</span>
              <span className="font-mono font-semibold text-[#2C553A] tabular-nums">
                {formatRupiah(report.financingInCapital)}
              </span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-[#ECE7DE]">
              <span className="text-[#181715]">Prive / Penarikan Modal Pemilik</span>
              <span className="font-mono font-semibold text-[#9E2A2B] tabular-nums">
                ({formatRupiah(report.financingOutPrive)})
              </span>
            </div>
            <div className="flex justify-between py-2 px-3 rounded-xl bg-[#F9F7F3] font-bold border border-[#E2DCD2]">
              <span>Arus Kas Bersih Aktivitas Pendanaan</span>
              <span className="font-mono tabular-nums text-[#181715]">
                {formatRupiah(report.netFinancingCash)}
              </span>
            </div>
          </div>

          <div className="border-t-2 border-[#181715] pt-4 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-[#6C665E]">
                Saldo Awal Kas (sebelum {formatDateLongID(fromDate)})
              </span>
              <span className="font-mono font-bold tabular-nums">
                {formatRupiah(report.openingCash)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#6C665E]">Kenaikan / (Penurunan) Bersih Kas</span>
              <span className="font-mono font-bold tabular-nums">
                {formatRupiah(report.netCashChange)}
              </span>
            </div>
            <div className="flex justify-between py-3 px-4 rounded-xl bg-[#181715] text-white text-base">
              <span className="font-bold">SALDO AKHIR KAS & BANK</span>
              <span className="font-mono font-bold text-[#A3D9B1] tabular-nums">
                {formatRupiah(report.closingCash)}
              </span>
            </div>
          </div>
        </div>

        {/* Posisi Saldo per Payment Method */}
        <div className="bg-white rounded-2xl border border-[#E2DCD2] p-5 space-y-4">
          <div>
            <h3 className="text-base font-bold text-[#181715]">Saldo Kas per Payment Method</h3>
            <p className="text-xs text-[#6C665E]">
              Saldo Awal + mutasi masuk & keluar masing-masing rekening/kas s/d{' '}
              {formatDateLongID(toDate)}.
            </p>
          </div>
          <div className="space-y-2.5">
            {report.cashByMethod.map((m) => (
              <div
                key={m.method}
                className="flex items-center justify-between p-3 rounded-xl bg-[#F9F7F3] border border-[#E2DCD2] text-sm"
              >
                <span className="font-medium text-[#181715]">{m.method}</span>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    m.balance >= 0 ? 'text-[#181715]' : 'text-[#9E2A2B]'
                  }`}
                >
                  {formatRupiah(m.balance)}
                </span>
              </div>
            ))}
          </div>
          <div className="pt-3 border-t border-[#E2DCD2] flex justify-between text-sm font-bold">
            <span>Total Kas & Bank</span>
            <span className="font-mono text-[#2C553A] tabular-nums">
              {formatRupiah(report.closingCash)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
