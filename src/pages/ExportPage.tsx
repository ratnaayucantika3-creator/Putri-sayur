import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { Download, FileSpreadsheet, FileText, Filter, FileDown } from 'lucide-react';
import { Badge, SectionHeader } from '../components/ui';
import { SearchableSelect, type SelectOption } from '../components/SearchableSelect';
import { exportReportToPDF } from '../utils/pdfExporter';
import type {
  DatabaseState,
  OrderPaymentSummary,
  ProductInventorySummary,
  PurchasePaymentSummary,
} from '../../shared/types';
import { formatRupiah, generateInvoiceNumber, startOfMonthISO, todayISO } from '../../shared/formatters';

type ExportSubKey =
  | 'customer_pr_recap'
  | 'payments'
  | 'orders'
  | 'order_items'
  | 'purchase_followup'
  | 'purchases'
  | 'supplier_payments'
  | 'inventory_fifo'
  | 'opnames'
  | 'catalog';

const EXPORT_SUBS: {
  key: ExportSubKey;
  title: string;
  desc: string;
  supportsDate: boolean;
  supportsPic: boolean;
  supportsCustomer?: boolean;
  supportsSupplier?: boolean;
  supportsStatus?: boolean;
}[] = [
  {
    key: 'customer_pr_recap',
    title: 'Follow-Up Tagihan Per Customer (Daftar No. PR)',
    desc: 'Daftar No. PR per customer: tanggal pesan, tagihan, sudah dibayar, sisa bayar, dan status untuk follow-up pembayaran.',
    supportsDate: true,
    supportsPic: true,
    supportsCustomer: true,
    supportsStatus: true,
  },
  {
    key: 'payments',
    title: 'Riwayat Pembayaran Customer',
    desc: 'Daftar pembayaran masuk per No. PR lengkap dengan No. Kwitansi, metode bayar, dan PIC input.',
    supportsDate: true,
    supportsPic: true,
    supportsCustomer: true,
  },
  {
    key: 'orders',
    title: 'Daftar Pesanan Customer (PO & PR)',
    desc: 'Daftar order per No. PO / No. PR, customer, departemen, status bayar, dan catatan pengiriman.',
    supportsDate: true,
    supportsPic: true,
    supportsCustomer: true,
    supportsStatus: true,
  },
  {
    key: 'order_items',
    title: 'Rincian Barang Pesanan (Sayur & Buah)',
    desc: 'Detail per baris sayur & buah yang dipesan customer lengkap dengan qty, satuan, dan harga katalog.',
    supportsDate: true,
    supportsPic: true,
    supportsCustomer: true,
  },
  {
    key: 'purchase_followup',
    title: 'Follow-Up Belanja & Utang Supplier',
    desc: 'Daftar nota belanja per supplier: tanggal belanja, jatuh tempo, sudah dibayar, sisa utang, dan status untuk follow-up pelunasan.',
    supportsDate: true,
    supportsPic: true,
    supportsSupplier: true,
    supportsStatus: true,
  },
  {
    key: 'purchases',
    title: 'Rincian Barang Belanja Stok (Kulakan)',
    desc: 'Detail sayur & buah yang dibeli dari supplier lengkap dengan qty masuk, satuan, dan harga beli.',
    supportsDate: true,
    supportsPic: true,
    supportsSupplier: true,
  },
  {
    key: 'supplier_payments',
    title: 'Riwayat Pembayaran ke Supplier',
    desc: 'Daftar pembayaran / cicilan yang sudah dibayarkan ke supplier per nota belanja.',
    supportsDate: true,
    supportsPic: true,
    supportsSupplier: true,
  },
  {
    key: 'inventory_fifo',
    title: 'Data Stok Gudang (Masuk, Keluar & Sisa)',
    desc: 'Pantau sisa stok per barang, barang masuk, barang keluar, dan status stok menipis vs aman.',
    supportsDate: false,
    supportsPic: false,
  },
  {
    key: 'opnames',
    title: 'Data Stok Opname (SO)',
    desc: 'Riwayat pengecekan stok sistem vs stok fisik gudang, selisih qty, dan catatan susut/rusak.',
    supportsDate: true,
    supportsPic: true,
  },
  {
    key: 'catalog',
    title: 'Master Katalog Sayur & Buah',
    desc: 'Daftar seluruh nama sayur & buah, satuan baku, harga jual katalog, dan batas min. stok.',
    supportsDate: false,
    supportsPic: false,
  },
];

export function ExportPage({
  db,
  orderSummaries,
  purchaseSummaries,
  inventoryList,
}: {
  db: DatabaseState;
  orderSummaries: OrderPaymentSummary[];
  purchaseSummaries: PurchasePaymentSummary[];
  inventoryList: ProductInventorySummary[];
}) {
  const [selectedSub, setSelectedSub] = useState<ExportSubKey>('customer_pr_recap');
  const [fromDate, setFromDate] = useState(db.profile.initialCapitalDate || startOfMonthISO());
  const [toDate, setToDate] = useState(todayISO());
  const [selectedPic, setSelectedPic] = useState('ALL');
  const [selectedCustomer, setSelectedCustomer] = useState('ALL');
  const [selectedSupplier, setSelectedSupplier] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState<'ALL' | 'UNPAID' | 'PAID'>('ALL');
  const [exportingPdf, setExportingPdf] = useState(false);

  const meta = EXPORT_SUBS.find((s) => s.key === selectedSub)!;

  const customerOptions = useMemo<SelectOption[]>(() => {
    const names = new Set<string>();
    db.customers.forEach((c) => names.add(c.name));
    db.orders.forEach((o) => names.add(o.customerName));
    return [
      { value: 'ALL', label: 'Semua Customer', sublabel: `${names.size} customer terdaftar` },
      ...Array.from(names)
        .sort()
        .map((n) => {
          const prs = orderSummaries.filter((s) => s.order.customerName === n);
          const sisa = prs.reduce((acc, x) => acc + x.remainingAmount, 0);
          return {
            value: n,
            label: n,
            badge: `${prs.length} PR`,
            sublabel: sisa > 0 ? `Sisa ${formatRupiah(sisa)}` : 'Semua Lunas',
          };
        }),
    ];
  }, [db.customers, db.orders, orderSummaries]);

  const supplierOptions = useMemo<SelectOption[]>(() => {
    const names = new Set<string>();
    (db.suppliers || []).forEach((s) => names.add(s.name));
    db.purchases.forEach((p) => names.add(p.supplierName));
    return [
      { value: 'ALL', label: 'Semua Supplier', sublabel: `${names.size} supplier terdaftar` },
      ...Array.from(names)
        .sort()
        .map((n) => {
          const notas = purchaseSummaries.filter((s) => s.purchase.supplierName === n);
          const utang = notas.reduce((acc, x) => acc + x.remainingDebt, 0);
          return {
            value: n,
            label: n,
            badge: `${notas.length} Nota`,
            sublabel: utang > 0 ? `Sisa Utang ${formatRupiah(utang)}` : 'Semua Lunas',
          };
        }),
    ];
  }, [db.suppliers, db.purchases, purchaseSummaries]);

  const rows = useMemo<Record<string, string | number>[]>(() => {
    const inDate = (d: string) => (!fromDate || d >= fromDate) && (!toDate || d <= toDate);
    const matchPic = (pic: string) => selectedPic === 'ALL' || pic === selectedPic;
    const matchCust = (cust: string) => selectedCustomer === 'ALL' || cust === selectedCustomer;
    const matchSup = (sup: string) => selectedSupplier === 'ALL' || sup === selectedSupplier;
    const matchStatus = (isLunas: boolean) => {
      if (selectedStatus === 'UNPAID') return !isLunas;
      if (selectedStatus === 'PAID') return isLunas;
      return true;
    };

    switch (selectedSub) {
      case 'customer_pr_recap':
        return orderSummaries
          .filter(
            (s) =>
              inDate(s.order.orderDate) &&
              matchPic(s.order.pic) &&
              matchCust(s.order.customerName) &&
              matchStatus(s.status === 'LUNAS')
          )
          .sort((a, b) => {
            if (a.order.customerName !== b.order.customerName)
              return a.order.customerName.localeCompare(b.order.customerName);
            return a.order.orderDate.localeCompare(b.order.orderDate);
          })
          .map((s) => ({
            Customer: s.order.customerName,
            Departemen: s.order.department,
            No_Invoice:
              s.order.invoiceNumber ||
              generateInvoiceNumber(
                s.order.customerName,
                s.order.invoiceSeq || 1,
                s.order.orderDate
              ),
            No_PR: s.order.noPr,
            No_PO: s.order.noPo,
            Tanggal_Pesan: s.order.orderDate,
            Tagihan_PR: s.order.totalAmount,
            Sudah_Dibayar: s.paidAmount,
            Sisa_Tagihan: s.remainingAmount,
            Status_Bayar:
              s.status === 'LUNAS'
                ? 'LUNAS'
                : s.status === 'SEBAGIAN'
                  ? 'DIBAYAR SEBAGIAN'
                  : 'BELUM BAYAR',
            Riwayat_Bayar:
              s.payments.length > 0
                ? s.payments
                    .map(
                      (p) =>
                        `${p.paymentDate} (${p.paymentMethod}: Rp ${p.amount.toLocaleString('id-ID')})`
                    )
                    .join('; ')
                : 'Belum ada pembayaran',
            PIC: s.order.pic,
          }));

      case 'payments':
        return db.payments
          .filter(
            (p) => inDate(p.paymentDate) && matchPic(p.pic) && matchCust(p.customerName)
          )
          .map((p) => ({
            Tanggal_Bayar: p.paymentDate,
            No_Kwitansi: p.receiptNumber,
            No_PR: p.noPr,
            No_PO: p.noPo,
            Customer: p.customerName,
            Payment_Method: p.paymentMethod,
            Nominal_Bayar: p.amount,
            PIC_Input: p.pic,
            No_Referensi: p.referenceNo || '-',
            Catatan: p.notes || '-',
          }));

      case 'orders':
        return orderSummaries
          .filter(
            (s) =>
              inDate(s.order.orderDate) &&
              matchPic(s.order.pic) &&
              matchCust(s.order.customerName) &&
              matchStatus(s.status === 'LUNAS')
          )
          .map((s) => ({
            Tanggal_Pesan: s.order.orderDate,
            No_Invoice:
              s.order.invoiceNumber ||
              generateInvoiceNumber(
                s.order.customerName,
                s.order.invoiceSeq || 1,
                s.order.orderDate
              ),
            No_PR: s.order.noPr,
            No_PO: s.order.noPo,
            Customer: s.order.customerName,
            Departemen: s.order.department,
            Jumlah_Item: s.order.items.length,
            Nilai_Pesanan: s.order.totalAmount,
            Sudah_Dibayar: s.paidAmount,
            Sisa_Bayar: s.remainingAmount,
            Status: s.status === 'LUNAS' ? 'LUNAS' : s.status === 'SEBAGIAN' ? 'SEBAGIAN' : 'BELUM BAYAR',
            PIC: s.order.pic,
            Catatan: s.order.notes || '-',
          }));

      case 'order_items':
        return db.orders
          .filter(
            (o) => inDate(o.orderDate) && matchPic(o.pic) && matchCust(o.customerName)
          )
          .flatMap((o) =>
            o.items.map((item) => ({
              Tanggal_Pesan: o.orderDate,
              No_PR: o.noPr,
              No_PO: o.noPo,
              Customer: o.customerName,
              Departemen: o.department,
              Kategori: item.category,
              Nama_Barang: item.productName,
              Qty: item.qty,
              Satuan: item.unit,
              Harga_Katalog: item.catalogPrice,
              Subtotal: item.subtotal,
              PIC: o.pic,
            }))
          );

      case 'purchase_followup':
        return purchaseSummaries
          .filter(
            (s) =>
              inDate(s.purchase.purchaseDate) &&
              matchPic(s.purchase.pic) &&
              matchSup(s.purchase.supplierName) &&
              matchStatus(s.status === 'LUNAS')
          )
          .map((s) => ({
            Tanggal_Belanja: s.purchase.purchaseDate,
            Jatuh_Tempo: s.purchase.dueDate || '-',
            No_Nota: s.purchase.invoiceNumber,
            Supplier: s.purchase.supplierName,
            Jumlah_Item: s.purchase.items.length,
            Nilai_Belanja: s.purchase.totalAmount,
            Sudah_Dibayar: s.paidAmount,
            Sisa_Utang: s.remainingDebt,
            Status: s.status === 'LUNAS' ? 'LUNAS' : s.status === 'SEBAGIAN' ? 'SEBAGIAN' : 'UTANG',
            PIC: s.purchase.pic,
            Catatan: s.purchase.notes || '-',
          }));

      case 'purchases':
        return db.purchases
          .filter(
            (p) => inDate(p.purchaseDate) && matchPic(p.pic) && matchSup(p.supplierName)
          )
          .flatMap((p) =>
            p.items.map((item) => ({
              Tanggal_Belanja: p.purchaseDate,
              No_Nota: p.invoiceNumber,
              Supplier: p.supplierName,
              Kategori: item.category,
              Nama_Barang: item.productName,
              Qty_Masuk: item.qty,
              Satuan: item.unit,
              Harga_Beli: item.buyPrice,
              Subtotal: item.subtotal,
              PIC_Input: p.pic,
            }))
          );

      case 'supplier_payments':
        return (db.supplierPayments || [])
          .filter(
            (sp) => inDate(sp.paymentDate) && matchPic(sp.pic) && matchSup(sp.supplierName)
          )
          .map((sp) => ({
            Tanggal_Bayar: sp.paymentDate,
            No_Bukti_Bayar: sp.voucherNumber,
            No_Nota_Beli: sp.invoiceNumber,
            Supplier: sp.supplierName,
            Payment_Method: sp.paymentMethod,
            Nominal_Dibayar: sp.amount,
            PIC_Input: sp.pic,
            No_Referensi: sp.referenceNo || '-',
            Catatan: sp.notes || '-',
          }));

      case 'inventory_fifo':
        return inventoryList.map((i) => ({
          Kode_Barang: i.product.code,
          Nama_Barang: i.product.name,
          Kategori: i.product.category,
          Satuan: i.product.unit,
          Barang_Masuk: i.totalInQty,
          Barang_Keluar: i.totalOutQty,
          Selisih_SO: i.opnameNetQty,
          Sisa_Stok: i.currentQty,
          Min_Stok: i.product.minStock,
          Status_Gudang: i.status,
          Harga_Jual_Katalog: i.product.catalogPrice,
        }));

      case 'opnames':
        return db.opnames
          .filter((o) => inDate(o.opnameDate) && matchPic(o.pic))
          .flatMap((o) =>
            o.items.map((item) => ({
              Tanggal_Opname: o.opnameDate,
              No_Opname: o.opnameNumber,
              PIC_Pemeriksa: o.pic,
              Kategori: item.category,
              Nama_Barang: item.productName,
              Satuan: item.unit,
              Stok_Sistem: item.systemQty,
              Stok_Fisik: item.physicalQty,
              Selisih: item.diffQty,
              Keterangan_Item: item.notes || '-',
              Catatan_Opname: o.notes || '-',
            }))
          );

      case 'catalog':
        return db.products.map((p) => ({
          Kode: p.code,
          Nama_Barang: p.name,
          Kategori: p.category,
          Satuan: p.unit,
          Harga_Jual_Katalog: p.catalogPrice,
          Harga_Beli_Referensi: p.referenceBuyPrice,
          Min_Stok: p.minStock,
          Catatan: p.notes || '-',
        }));
    }
  }, [
    selectedSub,
    db,
    orderSummaries,
    purchaseSummaries,
    inventoryList,
    fromDate,
    toDate,
    selectedPic,
    selectedCustomer,
    selectedSupplier,
    selectedStatus,
  ]);

  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];

  const buildFileSlug = () => {
    const custSlug =
      meta.supportsCustomer && selectedCustomer !== 'ALL'
        ? `_${selectedCustomer.replace(/[^a-zA-Z0-9]+/g, '_')}`
        : '';
    const supSlug =
      meta.supportsSupplier && selectedSupplier !== 'ALL'
        ? `_${selectedSupplier.replace(/[^a-zA-Z0-9]+/g, '_')}`
        : '';
    const picSlug =
      meta.supportsPic && selectedPic !== 'ALL'
        ? `_${selectedPic.replace(/[^a-zA-Z0-9]+/g, '_')}`
        : '';
    return `segarledger_${selectedSub}${custSlug}${supSlug}${picSlug}_${fromDate}_sd_${toDate}`;
  };

  // Export PDF bersih khusus follow-up (tanpa kartu total & tanpa baris total)
  const downloadPDF = async () => {
    if (rows.length === 0) {
      alert('Tidak ada data pada filter yang dipilih.');
      return;
    }
    setExportingPdf(true);
    try {
      const activeFilters: { label: string; value: string }[] = [];
      if (meta.supportsDate) {
        activeFilters.push({ label: 'Periode', value: `${fromDate} s/d ${toDate}` });
      }
      if (meta.supportsCustomer) {
        activeFilters.push({
          label: 'Customer',
          value: selectedCustomer === 'ALL' ? 'Semua Customer' : selectedCustomer,
        });
      }
      if (meta.supportsSupplier) {
        activeFilters.push({
          label: 'Supplier',
          value: selectedSupplier === 'ALL' ? 'Semua Supplier' : selectedSupplier,
        });
      }
      if (meta.supportsStatus) {
        activeFilters.push({
          label: 'Status',
          value:
            selectedStatus === 'UNPAID'
              ? 'Belum Lunas (Follow-Up)'
              : selectedStatus === 'PAID'
                ? 'Sudah Lunas'
                : 'Semua Status',
        });
      }
      if (meta.supportsPic) {
        activeFilters.push({
          label: 'PIC',
          value: selectedPic === 'ALL' ? 'Semua PIC' : selectedPic,
        });
      }

      await exportReportToPDF({
        title: meta.title,
        subtitle: meta.desc,
        filename: `${buildFileSlug()}.pdf`,
        profile: db.profile,
        filters: activeFilters,
        rows,
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const downloadExcel = () => {
    if (rows.length === 0) {
      alert('Tidak ada data pada filter yang dipilih.');
      return;
    }
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, selectedSub.slice(0, 31));
    XLSX.writeFile(wb, `${buildFileSlug()}.xlsx`);
  };

  const downloadCSV = () => {
    if (rows.length === 0) {
      alert('Tidak ada data pada filter yang dipilih.');
      return;
    }
    const ws = XLSX.utils.json_to_sheet(rows);
    const csv = XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${buildFileSlug()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Download Laporan Follow-Up (Pembayaran, Belanja & Gudang)"
        subtitle="Fokus untuk follow-up tagihan per customer (No. PR), belanja & utang supplier, stok gudang, dan opname — bersih tanpa rekap pengeluaran dan tanpa baris total."
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {/* Left: Pilih Sub Laporan */}
        <div className="bg-white rounded-2xl border border-[#E2DCD2] p-4 space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#6C665E] px-2 pb-1">
            Pilih Sub Data Follow-Up
          </p>
          {EXPORT_SUBS.map((sub) => {
            const active = selectedSub === sub.key;
            return (
              <button
                key={sub.key}
                onClick={() => setSelectedSub(sub.key)}
                className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                  active
                    ? 'bg-[#181715] text-white border-[#181715]'
                    : 'bg-white border-[#ECE7DE] hover:bg-[#F9F7F3] text-[#181715]'
                }`}
              >
                <p className="text-xs font-bold">{sub.title}</p>
                <p
                  className={`text-[11px] mt-0.5 leading-snug ${
                    active ? 'text-[#D4CEC3]' : 'text-[#6C665E]'
                  }`}
                >
                  {sub.desc}
                </p>
              </button>
            );
          })}
        </div>

        {/* Right: Filter & Preview & Download */}
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white rounded-2xl border border-[#E2DCD2] p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#181715]">{meta.title}</h2>
                <p className="text-xs text-[#6C665E] mt-0.5">{meta.desc}</p>
              </div>
              <Badge color="emerald">{rows.length} Baris Siap Unduh</Badge>
            </div>

            {/* Filter Box */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#F9F7F3] p-4 rounded-xl border border-[#E2DCD2]">
              {meta.supportsCustomer && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                    Filter Per Customer (Tampilkan Semua No. PR Customer Terpilih)
                  </label>
                  <SearchableSelect
                    options={customerOptions}
                    value={selectedCustomer}
                    onChange={setSelectedCustomer}
                    placeholder="Pilih Customer..."
                    searchPlaceholder="Ketik nama customer..."
                  />
                </div>
              )}

              {meta.supportsSupplier && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                    Filter Per Supplier (Follow-Up Belanja & Utang Supplier)
                  </label>
                  <SearchableSelect
                    options={supplierOptions}
                    value={selectedSupplier}
                    onChange={setSelectedSupplier}
                    placeholder="Pilih Supplier..."
                    searchPlaceholder="Ketik nama supplier..."
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#6C665E] mb-1 flex items-center gap-1">
                  <Filter className="w-3 h-3" /> Dari Tanggal
                </label>
                <input
                  type="date"
                  disabled={!meta.supportsDate}
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9] bg-white disabled:opacity-40"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                  Sampai Tanggal
                </label>
                <input
                  type="date"
                  disabled={!meta.supportsDate}
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9] bg-white disabled:opacity-40"
                />
              </div>

              {meta.supportsStatus && (
                <div>
                  <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                    Status Pelunasan (Follow-Up)
                  </label>
                  <SearchableSelect
                    searchable={false}
                    options={[
                      { value: 'ALL', label: 'Semua Status' },
                      { value: 'UNPAID', label: 'Belum Lunas (Perlu Follow-Up)' },
                      { value: 'PAID', label: 'Sudah Lunas' },
                    ]}
                    value={selectedStatus}
                    onChange={(val) => setSelectedStatus(val as 'ALL' | 'UNPAID' | 'PAID')}
                  />
                </div>
              )}

              <div className={meta.supportsStatus ? '' : 'sm:col-span-2'}>
                <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                  Filter PIC Input
                </label>
                <SearchableSelect
                  searchable={false}
                  disabled={!meta.supportsPic}
                  options={[
                    { value: 'ALL', label: 'Semua PIC' },
                    ...db.pics.map((p) => ({ value: p.name, label: p.name, sublabel: p.role })),
                  ]}
                  value={selectedPic}
                  onChange={setSelectedPic}
                />
              </div>
            </div>

            {/* Action Download Buttons */}
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={downloadPDF}
                disabled={exportingPdf}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold rounded-xl bg-[#181715] text-white hover:bg-[#2F2C28] disabled:opacity-50 cursor-pointer"
              >
                <FileDown className="w-4 h-4" />
                {exportingPdf ? 'Membuat PDF...' : 'Download PDF (.pdf)'}
              </button>
              <button
                onClick={downloadExcel}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold rounded-xl bg-[#2C553A] text-white hover:bg-[#21422C] cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Download Excel (.xlsx)
              </button>
              <button
                onClick={downloadCSV}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold rounded-xl border border-[#DCD5C9] bg-white text-[#181715] hover:bg-[#F5F2EC] cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                Download CSV (.csv)
              </button>
            </div>
          </div>

          {/* Live Data Preview */}
          <div className="bg-white rounded-2xl border border-[#E2DCD2] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#ECE7DE] bg-[#F9F7F3] flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#6C665E]">
                Pratinjau Data (Maks. 20 Baris Pertama)
              </span>
              <span className="text-xs text-[#6C665E] inline-flex items-center gap-1">
                <Download className="w-3.5 h-3.5" /> Total {rows.length} baris
              </span>
            </div>
            {rows.length === 0 ? (
              <p className="text-sm text-[#6C665E] text-center py-10">
                Tidak ada data yang cocok dengan filter yang dipilih.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[#F9F7F3] border-b border-[#E2DCD2] text-[#6C665E] uppercase">
                      {columns.map((col) => (
                        <th key={col} className="py-2.5 px-3 text-left whitespace-nowrap">
                          {col.replace(/_/g, ' ')}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECE7DE]">
                    {rows.slice(0, 20).map((r, idx) => (
                      <tr key={idx} className="hover:bg-[#FAF8F4]">
                        {columns.map((col) => (
                          <td
                            key={col}
                            className="py-2 px-3 whitespace-nowrap font-mono tabular-nums text-[#181715]"
                          >
                            {typeof r[col] === 'number'
                              ? (r[col] as number).toLocaleString('id-ID')
                              : r[col]}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
