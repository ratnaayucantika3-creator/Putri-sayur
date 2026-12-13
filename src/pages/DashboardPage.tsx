import React, { useMemo } from 'react';
import {
  TrendingUp,
  Wallet,
  Boxes,
  AlertTriangle,
  Receipt,
  ArrowUpRight,
  ArrowDownRight,
  FileText,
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
import { formatDateID, formatNumber, formatRupiah } from '../../shared/formatters';

export function DashboardPage({
  db,
  orderSummaries,
  inventoryList,
  balanceSheet,
  onNavigate,
}: {
  db: DatabaseState;
  orderSummaries: OrderPaymentSummary[];
  inventoryList: ProductInventorySummary[];
  balanceSheet: BalanceSheetReport;
  onNavigate: (tab: string) => void;
}) {
  const totalSales = useMemo(
    () => db.orders.reduce((s, o) => s + o.totalAmount, 0),
    [db.orders]
  );
  const totalReceivable = useMemo(
    () => orderSummaries.reduce((s, o) => s + o.remainingAmount, 0),
    [orderSummaries]
  );
  const totalPurchases = useMemo(
    () => db.purchases.reduce((s, p) => s + p.totalAmount, 0),
    [db.purchases]
  );
  const totalOpExpenses = useMemo(
    () =>
      db.expenses
        .filter((e) => e.group === 'operasional')
        .reduce((s, e) => s + e.amount, 0),
    [db.expenses]
  );

  // Prioritaskan barang yang sudah pernah dibeli tapi stok menipis, agar watchlist gudang relevan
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
    () => orderSummaries.filter((o) => o.remainingAmount > 0),
    [orderSummaries]
  );

  const chartData = useMemo(() => {
    const map = new Map<string, { date: string; penjualan: number; pengeluaran: number }>();
    const add = (date: string, key: 'penjualan' | 'pengeluaran', val: number) => {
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
  }, [db.orders, db.supplierPayments, db.expenses]);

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

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Ringkasan Gudang & Keuangan"
        subtitle={`${db.profile.storeName} — Pantau pesanan PO/PR, piutang customer, utang supplier, nilai stok gudang (FIFO), dan posisi kas.`}
        actions={
          <>
            <button
              onClick={() => onNavigate('orders')}
              className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#181715] text-white hover:bg-[#2F2C28] transition cursor-pointer"
            >
              + Pesanan Baru
            </button>
            <button
              onClick={() => onNavigate('purchases_belanja')}
              className="px-4 py-2 text-sm font-semibold rounded-xl border border-[#DCD5C9] bg-white text-[#181715] hover:bg-[#F5F2EC] transition cursor-pointer"
            >
              + Belanja Stok
            </button>
          </>
        }
      />

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Total Penjualan (Omzet)"
          value={formatRupiah(totalSales)}
          subtext={`${db.orders.length} Pesanan • Laba Bersih ${formatRupiah(balanceSheet.incomeStatement.netProfit)}`}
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
          value={formatRupiah(balanceSheet.inventoryFifoValue)}
          subtext={`Sayur ${formatRupiah(sayurStokVal)} • Buah ${formatRupiah(buahStokVal)}`}
          icon={<Boxes className="w-5 h-5" />}
          accent="indigo"
        />
        <StatCard
          label="Saldo Kas & Bank"
          value={formatRupiah(balanceSheet.cashAndBank)}
          subtext={`Belanja ${formatRupiah(totalPurchases)} • Ops ${formatRupiah(totalOpExpenses)}`}
          icon={<Wallet className="w-5 h-5" />}
          accent="blue"
        />
      </div>

      {/* Charts & Alerts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-[#E2DCD2] p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-[#181715]">
                Arus Transaksi Harian: Penjualan vs Kas Keluar
              </h2>
              <p className="text-xs text-[#6C665E]">
                Perbandingan omzet pesanan dengan pembayaran supplier & biaya toko
              </p>
            </div>
            <button
              onClick={() => onNavigate('cashflow')}
              className="text-xs font-semibold text-[#2C553A] hover:underline cursor-pointer inline-flex items-center gap-1"
            >
              Lihat Arus Kas <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#ECE7DE" />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#6C665E' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#6C665E' }}
                  tickFormatter={(v) => `${Math.round(v / 1000000)}jt`}
                />
                <Tooltip
                  formatter={(value: number) => formatRupiah(value)}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #E2DCD2',
                    fontSize: '12px',
                    backgroundColor: '#ffffff',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="penjualan" name="Penjualan" fill="#2C553A" radius={[6, 6, 0, 0]} />
                <Bar
                  dataKey="pengeluaran"
                  name="Bayar Supplier & Operasional"
                  fill="#B86B35"
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E2DCD2] p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#9A4D1A]" />
              <h2 className="text-base font-bold text-[#181715]">Stok Gudang Menipis</h2>
            </div>
            <button
              onClick={() => onNavigate('inventory')}
              className="text-xs font-semibold text-[#2C553A] hover:underline cursor-pointer"
            >
              Semua Stok →
            </button>
          </div>
          <p className="text-xs text-[#6C665E] mb-3">
            Barang aktif yang stoknya sudah di bawah batas minimum gudang.
          </p>
          <div className="space-y-2.5 overflow-y-auto max-h-64 pr-1 flex-1">
            {lowStockItems.slice(0, 8).map((item) => (
              <div
                key={item.product.id}
                className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#F9F7F3] border border-[#E2DCD2]"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#181715] truncate">{item.product.name}</p>
                  <p className="text-[11px] text-[#6C665E]">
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
              <p className="text-sm text-[#234B31] bg-[#E8F0EA] p-3 rounded-xl">
                Semua stok barang aktif di gudang dalam kondisi aman.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-[#E2DCD2] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-[#181715] flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#2C553A]" />
              Tagihan No. PR Belum Lunas
            </h2>
            <button
              onClick={() => onNavigate('payments_tagihan')}
              className="text-xs font-semibold text-[#2C553A] hover:underline cursor-pointer"
            >
              Kelola Tagihan →
            </button>
          </div>
          {unpaidOrders.length === 0 ? (
            <p className="text-sm text-[#6C665E] py-6 text-center">Semua pesanan sudah lunas!</p>
          ) : (
            <div className="space-y-2.5">
              {unpaidOrders.slice(0, 5).map((s) => (
                <div
                  key={s.order.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl border border-[#ECE7DE] hover:bg-[#FAF8F4] transition"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#234B31] bg-[#E8F0EA] px-2 py-0.5 rounded">
                        {s.order.noPr}
                      </span>
                      <span className="text-xs text-[#8A8379]">
                        {formatDateID(s.order.orderDate)}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-[#181715] truncate mt-1">
                      {s.order.customerName}
                    </p>
                    <p className="text-xs text-[#6C665E]">{s.order.department}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs text-[#6C665E]">Sisa Tagihan</p>
                    <p className="text-sm font-mono font-bold text-[#9A4D1A] tabular-nums">
                      {formatRupiah(s.remainingAmount)}
                    </p>
                    <p className="text-[11px] font-mono text-[#8A8379] tabular-nums">
                      dr {formatRupiah(s.order.totalAmount)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-[#E2DCD2] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-[#181715]">Snapshot Neraca & Laba Rugi</h2>
            <button
              onClick={() => onNavigate('balance')}
              className="text-xs font-semibold text-[#2C553A] hover:underline cursor-pointer"
            >
              Buka Neraca Lengkap →
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="p-3.5 rounded-xl bg-[#F9F7F3] border border-[#E2DCD2]">
              <p className="text-xs text-[#6C665E]">Total Aktiva (Aset)</p>
              <p className="text-lg font-mono font-bold text-[#181715] tabular-nums mt-0.5">
                {formatRupiah(balanceSheet.totalAssets)}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F9F7F3] border border-[#E2DCD2]">
              <p className="text-xs text-[#6C665E]">Kewajiban & Ekuitas</p>
              <p className="text-lg font-mono font-bold text-[#181715] tabular-nums mt-0.5">
                {formatRupiah(balanceSheet.totalLiabilitiesAndEquity)}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#E8F0EA] border border-[#CBE0D1]">
              <p className="text-xs text-[#234B31] flex items-center gap-1">
                <ArrowUpRight className="w-3.5 h-3.5" /> Laba Kotor (FIFO)
              </p>
              <p className="text-base font-mono font-bold text-[#234B31] tabular-nums mt-0.5">
                {formatRupiah(balanceSheet.incomeStatement.grossProfit)}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#FCECEC] border border-[#F2C9C9]">
              <p className="text-xs text-[#9E2A2B] flex items-center gap-1">
                <ArrowDownRight className="w-3.5 h-3.5" /> Utang Supplier
              </p>
              <p className="text-base font-mono font-bold text-[#9E2A2B] tabular-nums mt-0.5">
                {formatRupiah(balanceSheet.accountsPayable)}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
