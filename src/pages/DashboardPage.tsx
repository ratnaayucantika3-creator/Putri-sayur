import React, { useMemo, useState } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Wallet,
  Boxes,
  AlertTriangle,
  Receipt,
  ArrowUpRight,
  ArrowDownRight,
  FileText,
  Calendar,
  Scale,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import { Badge, SectionHeader, StatCard } from '../components/ui';
import type {
  BalanceSheetReport,
  DatabaseState,
  OrderPaymentSummary,
  ProductInventorySummary,
} from '../../shared/types';
import { computeBalanceSheet, type OpnameBreakdown } from '../../shared/financeEngine';
import { formatDateID, formatNumber, formatRupiah, startOfMonthISO, todayISO } from '../../shared/formatters';

type PeriodMode = 'month' | 'year' | 'custom' | 'all';

export function DashboardPage({
  db,
  orderSummaries,
  inventoryList,
  balanceSheet,
  opnameBreakdownById,
  opnameItemImpactByKey,
  canViewFinance,
  onNavigate,
}: {
  db: DatabaseState;
  orderSummaries: OrderPaymentSummary[];
  inventoryList: ProductInventorySummary[];
  balanceSheet: BalanceSheetReport;
  opnameBreakdownById?: Map<string, OpnameBreakdown>;
  opnameItemImpactByKey?: Map<string, { unitCost: number; valueImpact: number }>;
  canViewFinance: boolean;
  onNavigate: (tab: string) => void;
}) {
  const now = new Date();
  const currentYear = String(now.getFullYear());
  const currentMonth = `${currentYear}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const [periodMode, setPeriodMode] = useState<PeriodMode>('all');
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [fromDate, setFromDate] = useState(startOfMonthISO());
  const [toDate, setToDate] = useState(todayISO());

  const effectiveRange = useMemo(() => {
    if (periodMode === 'all') {
      return { from: '0000-01-01', to: '9999-12-31', label: 'Semua Periode' };
    }
    if (periodMode === 'month') {
      const [y, m] = selectedMonth.split('-').map(Number);
      const lastDay = y && m ? new Date(y, m, 0).getDate() : 31;
      const from = `${selectedMonth}-01`;
      const to = `${selectedMonth}-${String(lastDay).padStart(2, '0')}`;
      return { from, to, label: `Bulan ${selectedMonth}` };
    }
    if (periodMode === 'year') {
      return {
        from: `${selectedYear}-01-01`,
        to: `${selectedYear}-12-31`,
        label: `Tahun ${selectedYear}`,
      };
    }
    return {
      from: fromDate || '0000-01-01',
      to: toDate || '9999-12-31',
      label: `${formatDateID(fromDate)} s/d ${formatDateID(toDate)}`,
    };
  }, [periodMode, selectedMonth, selectedYear, fromDate, toDate]);

  const inRange = (d?: string) => {
    if (!d) return false;
    return d >= effectiveRange.from && d <= effectiveRange.to;
  };

  const availableYears = useMemo(() => {
    const years = new Set<string>([currentYear]);
    db.orders.forEach((o) => o.orderDate && years.add(o.orderDate.slice(0, 4)));
    db.purchases.forEach((p) => p.purchaseDate && years.add(p.purchaseDate.slice(0, 4)));
    db.expenses.forEach((e) => e.expenseDate && years.add(e.expenseDate.slice(0, 4)));
    db.opnames.forEach((o) => o.opnameDate && years.add(o.opnameDate.slice(0, 4)));
    return Array.from(years).sort().reverse();
  }, [db.orders, db.purchases, db.expenses, db.opnames, currentYear]);

  const filteredOrders = useMemo(
    () => db.orders.filter((o) => inRange(o.orderDate)),
    [db.orders, effectiveRange]
  );
  const filteredOrderSummaries = useMemo(
    () => orderSummaries.filter((s) => inRange(s.order.orderDate)),
    [orderSummaries, effectiveRange]
  );
  const filteredPurchases = useMemo(
    () => db.purchases.filter((p) => inRange(p.purchaseDate)),
    [db.purchases, effectiveRange]
  );
  const filteredExpenses = useMemo(
    () => db.expenses.filter((e) => inRange(e.expenseDate)),
    [db.expenses, effectiveRange]
  );

  const opnamePeriodStats = useMemo(() => {
    const filteredOpnames = db.opnames.filter((op) => inRange(op.opnameDate));
    let lossValue = 0;
    let gainValue = 0;
    let lossQtyTotal = 0;
    let gainQtyTotal = 0;

    const lossItems: Array<{
      key: string;
      opnameNumber: string;
      opnameDate: string;
      productName: string;
      unit: string;
      diffQty: number;
      valueImpact: number;
    }> = [];
    const gainItems: Array<{
      key: string;
      opnameNumber: string;
      opnameDate: string;
      productName: string;
      unit: string;
      diffQty: number;
      valueImpact: number;
    }> = [];

    for (const op of filteredOpnames) {
      const bd = opnameBreakdownById?.get(op.id);
      if (bd) {
        lossValue += bd.loss;
        gainValue += bd.gain;
      }

      op.items.forEach((it, idx) => {
        if (!it.diffQty) return;
        const itemImpact = opnameItemImpactByKey?.get(`${op.id}:${it.productId}`);
        const prod = db.products.find((p) => p.id === it.productId);
        const fallbackUnitCost = prod?.referenceBuyPrice || prod?.catalogPrice || 0;
        const valImpact =
          itemImpact !== undefined ? itemImpact.valueImpact : it.diffQty * fallbackUnitCost;

        if (!bd) {
          if (valImpact < 0) lossValue += Math.abs(valImpact);
          else if (valImpact > 0) gainValue += valImpact;
        }

        const entry = {
          key: `${op.id}-${it.productId}-${idx}`,
          opnameNumber: op.opnameNumber,
          opnameDate: op.opnameDate,
          productName: it.productName,
          unit: it.unit,
          diffQty: it.diffQty,
          valueImpact: valImpact,
        };
        if (it.diffQty < 0) {
          lossQtyTotal += Math.abs(it.diffQty);
          lossItems.push(entry);
        } else if (it.diffQty > 0) {
          gainQtyTotal += it.diffQty;
          gainItems.push(entry);
        }
      });
    }

    lossItems.sort((a, b) => Math.abs(b.valueImpact) - Math.abs(a.valueImpact));
    gainItems.sort((a, b) => b.valueImpact - a.valueImpact);

    return {
      opnameCount: filteredOpnames.length,
      lossValue,
      gainValue,
      netValue: gainValue - lossValue,
      lossQtyTotal: Number(lossQtyTotal.toFixed(4)),
      gainQtyTotal: Number(gainQtyTotal.toFixed(4)),
      lossItems,
      gainItems,
    };
  }, [db.opnames, db.products, effectiveRange, opnameBreakdownById, opnameItemImpactByKey]);

  const periodBalanceSheet = useMemo(() => {
    if (!canViewFinance) return balanceSheet;
    if (periodMode === 'all') return balanceSheet;
    return computeBalanceSheet(db, effectiveRange.to === '9999-12-31' ? todayISO() : effectiveRange.to);
  }, [canViewFinance, periodMode, db, effectiveRange.to, balanceSheet]);

  const totalSales = useMemo(
    () => filteredOrders.reduce((s, o) => s + o.totalAmount, 0),
    [filteredOrders]
  );
  const totalReceivable = useMemo(
    () => filteredOrderSummaries.reduce((s, o) => s + o.remainingAmount, 0),
    [filteredOrderSummaries]
  );
  const totalPurchases = useMemo(
    () => filteredPurchases.reduce((s, p) => s + p.totalAmount, 0),
    [filteredPurchases]
  );
  const totalOpExpenses = useMemo(
    () =>
      filteredExpenses
        .filter((e) => e.group === 'operasional')
        .reduce((s, e) => s + e.amount, 0),
    [filteredExpenses]
  );

  const periodGrossProfit = useMemo(
    () => filteredOrderSummaries.reduce((s, o) => s + o.grossProfit, 0),
    [filteredOrderSummaries]
  );
  const periodNetProfit =
    periodMode === 'all'
      ? periodBalanceSheet.incomeStatement.netProfit
      : periodGrossProfit - totalOpExpenses;

  const lowStockItems = useMemo(
    () =>
      inventoryList
        .filter(
          (i) =>
            (i.status === 'MENIPIS' || i.status === 'HABIS' || i.status === 'MINUS') &&
            (i.totalInQty > 0 || i.totalOutQty > 0)
        )
        .sort((a, b) => a.currentQty - b.currentQty),
    [inventoryList]
  );

  const unpaidOrders = useMemo(
    () => filteredOrderSummaries.filter((o) => o.remainingAmount > 0),
    [filteredOrderSummaries]
  );

  const chartData = useMemo(() => {
    const map = new Map<string, { date: string; penjualan: number; pengeluaran: number }>();
    const add = (date: string, key: 'penjualan' | 'pengeluaran', val: number) => {
      if (!inRange(date)) return;
      const cur = map.get(date) || { date, penjualan: 0, pengeluaran: 0 };
      cur[key] += val;
      map.set(date, cur);
    };
    for (const o of db.orders) add(o.orderDate, 'penjualan', o.totalAmount);
    for (const sp of db.supplierPayments || []) add(sp.paymentDate, 'pengeluaran', sp.amount);
    for (const e of db.expenses) {
      if (e.group === 'operasional') add(e.expenseDate, 'pengeluaran', e.amount);
    }
    return Array.from(map.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => ({
        ...d,
        label: formatDateID(d.date).slice(0, 6),
      }));
  }, [db.orders, db.supplierPayments, db.expenses, effectiveRange]);

  const sayurStokVal = useMemo(
    () =>
      inventoryList
        .filter((i) => i.product.category === 'Sayur')
        .reduce((s, i) => s + i.fifoValue, 0),
    [inventoryList]
  );
  const buahStokVal = useMemo(
    () =>
      inventoryList
        .filter((i) => i.product.category === 'Buah')
        .reduce((s, i) => s + i.fifoValue, 0),
    [inventoryList]
  );

  const sayurCount = useMemo(
    () => db.products.filter((p) => p.category === 'Sayur').length,
    [db.products]
  );
  const buahCount = useMemo(
    () => db.products.filter((p) => p.category === 'Buah').length,
    [db.products]
  );
  const otherCatCount = db.products.length - sayurCount - buahCount;

  return (
    <div className="space-y-6">
      <SectionHeader
        title={canViewFinance ? 'Ringkasan Gudang & Keuangan' : 'Ringkasan Operasional & Gudang'}
        subtitle={
          canViewFinance
            ? `${db.profile.storeName} — Periode: ${effectiveRange.label}`
            : `${db.profile.storeName} — Ringkasan operasional harian (${effectiveRange.label})`
        }
        actions={
          <>
            <button
              onClick={() => onNavigate('orders')}
              className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#059669] text-white hover:bg-[#047857] transition cursor-pointer"
            >
              + Pesanan Baru
            </button>
            <button
              onClick={() => onNavigate('purchases_belanja')}
              className="px-4 py-2 text-sm font-semibold rounded-xl border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F8FAFC] transition cursor-pointer"
            >
              + Belanja Stok
            </button>
          </>
        }
      />

      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-[#64748B] inline-flex items-center gap-1.5 mr-1">
            <Calendar className="w-3.5 h-3.5" /> Periode:
          </span>
          {(
            [
              { key: 'all', label: 'Semua' },
              { key: 'month', label: 'Per Bulan' },
              { key: 'year', label: 'Per Tahun' },
              { key: 'custom', label: 'Rentang Tanggal' },
            ] as const
          ).map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => setPeriodMode(m.key)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-xl border transition cursor-pointer ${
                periodMode === m.key
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0] hover:border-[#94A3B8] hover:text-[#0F172A]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {periodMode === 'month' && (
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-[#CBD5E1] bg-white"
            />
          )}
          {periodMode === 'year' && (
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-[#CBD5E1] bg-white"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  Tahun {y}
                </option>
              ))}
            </select>
          )}
          {periodMode === 'custom' && (
            <>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="px-3 py-1.5 text-xs rounded-xl border border-[#CBD5E1] bg-white"
              />
              <span className="text-xs font-semibold text-[#64748B]">s/d</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-3 py-1.5 text-xs rounded-xl border border-[#CBD5E1] bg-white"
              />
            </>
          )}
          <Badge color="indigo">{effectiveRange.label}</Badge>
        </div>
      </div>

      {canViewFinance ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard
            label="Total Penjualan (Omzet)"
            value={formatRupiah(totalSales)}
            subtext={`${filteredOrders.length} Pesanan • Laba ${formatRupiah(periodNetProfit)}`}
            icon={<TrendingUp className="w-5 h-5" />}
            accent="emerald"
          />
          <StatCard
            label="Sisa Piutang (Belum Lunas)"
            value={formatRupiah(totalReceivable)}
            subtext={`${unpaidOrders.length} No. PR menunggu pelunasan`}
            icon={<Receipt className="w-5 h-5" />}
            accent="amber"
          />
          <StatCard
            label="Nilai Stok Gudang (FIFO)"
            value={formatRupiah(periodBalanceSheet.inventoryFifoValue)}
            subtext={`Sayur ${formatRupiah(sayurStokVal)} • Buah ${formatRupiah(buahStokVal)} • SO ${
              opnamePeriodStats.netValue < 0
                ? `-${formatRupiah(Math.abs(opnamePeriodStats.netValue))}`
                : opnamePeriodStats.netValue > 0
                  ? `+${formatRupiah(opnamePeriodStats.netValue)}`
                  : 'Rp 0'
            }`}
            icon={<Boxes className="w-5 h-5" />}
            accent="indigo"
          />
          <StatCard
            label="Saldo Kas & Bank"
            value={formatRupiah(periodBalanceSheet.cashAndBank)}
            subtext={`Belanja ${formatRupiah(totalPurchases)} • Ops ${formatRupiah(totalOpExpenses)}`}
            icon={<Wallet className="w-5 h-5" />}
            accent="blue"
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard
            label="Total Pesanan (PO/PR)"
            value={`${filteredOrders.length} Pesanan`}
            subtext={`${unpaidOrders.length} No. PR menunggu pelunasan`}
            icon={<FileText className="w-5 h-5" />}
            accent="emerald"
          />
          <StatCard
            label="Nota Belanja Stok"
            value={`${filteredPurchases.length} Nota`}
            subtext={`${(db.suppliers || []).length} supplier terdaftar`}
            icon={<Receipt className="w-5 h-5" />}
            accent="blue"
          />
          <StatCard
            label="Katalog Produk"
            value={`${db.products.length} Barang`}
            subtext={`Sayur ${sayurCount} • Buah ${buahCount}${otherCatCount > 0 ? ` • Lainnya ${otherCatCount}` : ''}`}
            icon={<Boxes className="w-5 h-5" />}
            accent="indigo"
          />
          <StatCard
            label="Stok Menipis / Habis"
            value={`${lowStockItems.length} Barang`}
            subtext="Barang aktif di bawah batas minimum"
            icon={<AlertTriangle className="w-5 h-5" />}
            accent="amber"
          />
        </div>
      )}

      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#0F172A] flex items-center gap-2">
              <Scale className="w-4 h-4 text-[#059669]" />
              Selisih Stok Opname: Kerugian (-) & Surplus Barang (+)
            </h2>
            <p className="text-xs text-[#64748B]">
              Rekap otomatis barang susut/kurang (-) dan barang lebih (+) pada periode {effectiveRange.label} ({opnamePeriodStats.opnameCount} sesi SO).
            </p>
          </div>
          <button
            onClick={() => onNavigate('opname')}
            className="text-xs font-semibold text-[#059669] hover:underline cursor-pointer inline-flex items-center gap-1"
          >
            Buka Stok Opname <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className={`grid grid-cols-1 ${canViewFinance ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-3`}>
          <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA]">
            <p className="text-xs font-semibold text-[#DC2626] flex items-center gap-1.5">
              <TrendingDown className="w-4 h-4" />
              {canViewFinance ? 'Total Kerugian Barang (-)' : 'Total Barang Kurang / Susut (-)'}
            </p>
            <p className="text-xl font-mono font-bold text-[#DC2626] tabular-nums mt-1">
              {canViewFinance
                ? `-${formatRupiah(opnamePeriodStats.lossValue)}`
                : `-${formatNumber(opnamePeriodStats.lossQtyTotal)} Qty`}
            </p>
            <p className="text-[11px] text-[#991B1B] mt-0.5">
              {opnamePeriodStats.lossItems.length} item minus
              {canViewFinance ? ` • Total -${formatNumber(opnamePeriodStats.lossQtyTotal)} qty` : ''}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0]">
            <p className="text-xs font-semibold text-[#047857] flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4" />
              {canViewFinance ? 'Total Surplus / Lebih Barang (+)' : 'Total Barang Lebih / Surplus (+)'}
            </p>
            <p className="text-xl font-mono font-bold text-[#047857] tabular-nums mt-1">
              {canViewFinance
                ? `+${formatRupiah(opnamePeriodStats.gainValue)}`
                : `+${formatNumber(opnamePeriodStats.gainQtyTotal)} Qty`}
            </p>
            <p className="text-[11px] text-[#047857] mt-0.5">
              {opnamePeriodStats.gainItems.length} item plus
              {canViewFinance ? ` • Total +${formatNumber(opnamePeriodStats.gainQtyTotal)} qty` : ''}
            </p>
          </div>

          {canViewFinance && (
            <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <p className="text-xs font-semibold text-[#334155] flex items-center gap-1.5">
                <Scale className="w-4 h-4 text-[#64748B]" />
                Selisih Bersih Opname (Netto)
              </p>
              <p
                className={`text-xl font-mono font-bold tabular-nums mt-1 ${
                  opnamePeriodStats.netValue < 0
                    ? 'text-[#DC2626]'
                    : opnamePeriodStats.netValue > 0
                      ? 'text-[#047857]'
                      : 'text-[#0F172A]'
                }`}
              >
                {opnamePeriodStats.netValue > 0
                  ? `+${formatRupiah(opnamePeriodStats.netValue)}`
                  : opnamePeriodStats.netValue < 0
                    ? `-${formatRupiah(Math.abs(opnamePeriodStats.netValue))}`
                    : 'Rp 0'}
              </p>
              <p className="text-[11px] text-[#64748B] mt-0.5">
                {opnamePeriodStats.netValue < 0
                  ? 'Rugi bersih dari selisih stok opname'
                  : opnamePeriodStats.netValue > 0
                    ? 'Surplus bersih dari selisih stok opname'
                    : 'Tidak ada selisih stok pada periode ini'}
              </p>
            </div>
          )}
        </div>

        {(opnamePeriodStats.lossItems.length > 0 || opnamePeriodStats.gainItems.length > 0) && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
            <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2]/35 p-3.5 space-y-2">
              <p className="text-xs font-bold text-[#DC2626]">
                Barang Minus / Rugi ({opnamePeriodStats.lossItems.length})
              </p>
              {opnamePeriodStats.lossItems.length === 0 ? (
                <p className="text-xs text-[#64748B]">Tidak ada barang minus pada periode ini.</p>
              ) : (
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {opnamePeriodStats.lossItems.slice(0, 6).map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-2 bg-white rounded-lg px-2.5 py-1.5 border border-[#FECACA]/70 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#0F172A] truncate">{item.productName}</p>
                        <p className="text-[10px] text-[#94A3B8]">
                          {item.opnameNumber} • {formatDateID(item.opnameDate)}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono font-bold text-[#DC2626] tabular-nums">
                          {formatNumber(item.diffQty)} {item.unit}
                        </p>
                        {canViewFinance && (
                          <p className="text-[11px] font-mono font-semibold text-[#DC2626] tabular-nums">
                            -{formatRupiah(Math.abs(item.valueImpact))}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5]/35 p-3.5 space-y-2">
              <p className="text-xs font-bold text-[#047857]">
                Barang Plus / Surplus ({opnamePeriodStats.gainItems.length})
              </p>
              {opnamePeriodStats.gainItems.length === 0 ? (
                <p className="text-xs text-[#64748B]">Tidak ada barang lebih (+) pada periode ini.</p>
              ) : (
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {opnamePeriodStats.gainItems.slice(0, 6).map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-2 bg-white rounded-lg px-2.5 py-1.5 border border-[#A7F3D0]/70 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#0F172A] truncate">{item.productName}</p>
                        <p className="text-[10px] text-[#94A3B8]">
                          {item.opnameNumber} • {formatDateID(item.opnameDate)}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono font-bold text-[#047857] tabular-nums">
                          +{formatNumber(item.diffQty)} {item.unit}
                        </p>
                        {canViewFinance && (
                          <p className="text-[11px] font-mono font-semibold text-[#047857] tabular-nums">
                            +{formatRupiah(item.valueImpact)}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {canViewFinance ? (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 bg-white rounded-2xl border border-[#E2E8F0] p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-base font-bold text-[#0F172A]">
                    Arus Transaksi Harian: Penjualan vs Kas Keluar
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Perbandingan omzet pesanan dengan pembayaran supplier & biaya toko ({effectiveRange.label})
                  </p>
                </div>
                <button
                  onClick={() => onNavigate('cashflow')}
                  className="text-xs font-semibold text-[#059669] hover:underline cursor-pointer inline-flex items-center gap-1"
                >
                  Lihat Arus Kas <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="h-72">
                {chartData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-[#94A3B8]">
                    Belum ada transaksi pada periode {effectiveRange.label}.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                      <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748B' }} />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#64748B' }}
                        tickFormatter={(v) => `${Math.round(v / 1000000)}jt`}
                      />
                      <Tooltip
                        formatter={(value: number) => formatRupiah(value)}
                        contentStyle={{
                          borderRadius: '12px',
                          border: '1px solid #E2E8F0',
                          fontSize: '12px',
                          backgroundColor: '#ffffff',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar dataKey="penjualan" name="Penjualan" fill="#10B981" radius={[6, 6, 0, 0]} />
                      <Bar
                        dataKey="pengeluaran"
                        name="Bayar Supplier & Operasional"
                        fill="#64748B"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#E2E8F0] p-5 flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#B45309]" />
                  <h2 className="text-base font-bold text-[#0F172A]">Stok Gudang Menipis</h2>
                </div>
                <button
                  onClick={() => onNavigate('inventory')}
                  className="text-xs font-semibold text-[#059669] hover:underline cursor-pointer"
                >
                  Semua Stok →
                </button>
              </div>
              <p className="text-xs text-[#64748B] mb-3">
                Barang aktif yang stoknya sudah di bawah batas minimum gudang.
              </p>
              <div className="space-y-2.5 overflow-y-auto max-h-64 pr-1 flex-1">
                {lowStockItems.slice(0, 8).map((item) => (
                  <div
                    key={item.product.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#0F172A] truncate">{item.product.name}</p>
                      <p className="text-[11px] text-[#64748B]">
                        {item.product.category} • Min: {item.product.minStock} {item.product.unit}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <Badge
                        color={item.status === 'MINUS' || item.status === 'HABIS' ? 'rose' : 'amber'}
                      >
                        {formatNumber(item.currentQty)} {item.product.unit}
                      </Badge>
                    </div>
                  </div>
                ))}
                {lowStockItems.length === 0 && (
                  <p className="text-sm text-[#047857] bg-[#ECFDF5] p-3 rounded-xl">
                    Semua stok barang aktif di gudang dalam kondisi aman.
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white rounded-2xl border border-[#E2E8F0] p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-bold text-[#0F172A] flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#059669]" />
                  Tagihan No. PR Belum Lunas
                </h2>
                <button
                  onClick={() => onNavigate('payments_tagihan')}
                  className="text-xs font-semibold text-[#059669] hover:underline cursor-pointer"
                >
                  Kelola Tagihan →
                </button>
              </div>
              {unpaidOrders.length === 0 ? (
                <p className="text-sm text-[#64748B] py-6 text-center">Semua pesanan pada periode ini sudah lunas!</p>
              ) : (
                <div className="space-y-2.5">
                  {unpaidOrders.slice(0, 5).map((s) => (
                    <div
                      key={s.order.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl border border-[#F1F5F9] hover:bg-[#F8FAFC] transition"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#047857] bg-[#ECFDF5] px-2 py-0.5 rounded">
                            {s.order.noPr}
                          </span>
                          <span className="text-xs text-[#94A3B8]">
                            {formatDateID(s.order.orderDate)}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-[#0F172A] truncate mt-1">
                          {s.order.customerName}
                        </p>
                        <p className="text-xs text-[#64748B]">{s.order.department}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs text-[#64748B]">Sisa Tagihan</p>
                        <p className="text-sm font-mono font-bold text-[#B45309] tabular-nums">
                          {formatRupiah(s.remainingAmount)}
                        </p>
                        <p className="text-[11px] font-mono text-[#94A3B8] tabular-nums">
                          dr {formatRupiah(s.order.totalAmount)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-[#E2E8F0] p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-bold text-[#0F172A]">Snapshot Neraca & Laba Rugi</h2>
                <button
                  onClick={() => onNavigate('balance')}
                  className="text-xs font-semibold text-[#059669] hover:underline cursor-pointer"
                >
                  Buka Neraca Lengkap →
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <p className="text-xs text-[#64748B]">Total Aktiva (Aset)</p>
                  <p className="text-lg font-mono font-bold text-[#0F172A] tabular-nums mt-0.5">
                    {formatRupiah(periodBalanceSheet.totalAssets)}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <p className="text-xs text-[#64748B]">Kewajiban & Ekuitas</p>
                  <p className="text-lg font-mono font-bold text-[#0F172A] tabular-nums mt-0.5">
                    {formatRupiah(periodBalanceSheet.totalLiabilitiesAndEquity)}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0]">
                  <p className="text-xs text-[#047857] flex items-center gap-1">
                    <ArrowUpRight className="w-3.5 h-3.5" /> Laba Kotor (FIFO)
                  </p>
                  <p className="text-base font-mono font-bold text-[#047857] tabular-nums mt-0.5">
                    {formatRupiah(
                      periodMode === 'all'
                        ? periodBalanceSheet.incomeStatement.grossProfit
                        : periodGrossProfit
                    )}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA]">
                  <p className="text-xs text-[#DC2626] flex items-center gap-1">
                    <ArrowDownRight className="w-3.5 h-3.5" /> Utang Supplier
                  </p>
                  <p className="text-base font-mono font-bold text-[#DC2626] tabular-nums mt-0.5">
                    {formatRupiah(periodBalanceSheet.accountsPayable)}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-5 flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#B45309]" />
                <h2 className="text-base font-bold text-[#0F172A]">Stok Gudang Menipis</h2>
              </div>
              <button
                onClick={() => onNavigate('inventory')}
                className="text-xs font-semibold text-[#059669] hover:underline cursor-pointer"
              >
                Semua Stok →
              </button>
            </div>
            <p className="text-xs text-[#64748B] mb-3">
              Barang aktif yang stoknya sudah di bawah batas minimum gudang.
            </p>
            <div className="space-y-2.5 overflow-y-auto max-h-72 pr-1 flex-1">
              {lowStockItems.slice(0, 8).map((item) => (
                <div
                  key={item.product.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#0F172A] truncate">{item.product.name}</p>
                    <p className="text-[11px] text-[#64748B]">
                      {item.product.category} • Min: {item.product.minStock} {item.product.unit}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <Badge
                      color={item.status === 'MINUS' || item.status === 'HABIS' ? 'rose' : 'amber'}
                    >
                      {formatNumber(item.currentQty)} {item.product.unit}
                    </Badge>
                  </div>
                </div>
              ))}
              {lowStockItems.length === 0 && (
                <p className="text-sm text-[#047857] bg-[#ECFDF5] p-3 rounded-xl">
                  Semua stok barang aktif di gudang dalam kondisi aman.
                </p>
              )}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-[#0F172A] flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#059669]" />
                Daftar Pesanan (PO/PR) Aktif
              </h2>
              <button
                onClick={() => onNavigate('orders')}
                className="text-xs font-semibold text-[#059669] hover:underline cursor-pointer"
              >
                Kelola Pesanan →
              </button>
            </div>
            {unpaidOrders.length === 0 ? (
              <p className="text-sm text-[#64748B] py-6 text-center">Semua pesanan pada periode ini sudah selesai!</p>
            ) : (
              <div className="space-y-2.5">
                {unpaidOrders.slice(0, 5).map((s) => (
                  <div
                    key={s.order.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl border border-[#F1F5F9] hover:bg-[#F8FAFC] transition"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#047857] bg-[#ECFDF5] px-2 py-0.5 rounded">
                          {s.order.noPr}
                        </span>
                        <span className="text-xs text-[#94A3B8]">
                          {formatDateID(s.order.orderDate)}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-[#0F172A] truncate mt-1">
                        {s.order.customerName}
                      </p>
                      <p className="text-xs text-[#64748B]">{s.order.department}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <Badge color={s.status === 'SEBAGIAN' ? 'amber' : 'slate'}>
                        {s.status === 'SEBAGIAN' ? 'Sebagian' : 'Menunggu'}
                      </Badge>
                      <p className="text-[11px] text-[#94A3B8] mt-1">
                        {s.order.items.length} item
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
