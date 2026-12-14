import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  FileDown,
  CheckSquare,
  Square,
} from 'lucide-react';
import { Badge, SectionHeader } from '../components/ui';
import { SearchableSelect, type SelectOption } from '../components/SearchableSelect';
import { exportReportToPDF } from '../utils/pdfExporter';
import type {
  DatabaseState,
  OrderPaymentSummary,
  ProductInventorySummary,
  PurchasePaymentSummary,
} from '../../shared/types';
import {
  formatRupiah,
  generateInvoiceNumber,
  startOfMonthISO,
  todayISO,
} from '../../shared/formatters';

type ExportSubKey =
  | 'order_items'
  | 'customer_pr_recap'
  | 'payments'
  | 'orders'
  | 'purchase_followup'
  | 'purchases'
  | 'supplier_payments'
  | 'inventory_fifo'
  | 'opnames'
  | 'customer_prices'
  | 'catalog';

const EXPORT_SUBS: {
  key: ExportSubKey;
  sheetName: string;
  title: string;
  desc: string;
  supportsDate: boolean;
  supportsPic: boolean;
  supportsCustomer?: boolean;
  supportsSupplier?: boolean;
  supportsStatus?: boolean;
}[] = [
  {
    key: 'order_items',
    sheetName: 'Rincian_Barang_Per_PIC',
    title: 'Rincian Barang Dipesan (Daftar Beli Per PIC Pembeli)',
    desc: 'Format Excel rapi berurutan per PIC pembeli. Barang yang sudah diceklis READY, dibatalkan, atau pesanan sudah terkirim otomatis disembunyikan.',
    supportsDate: true,
    supportsPic: true,
    supportsCustomer: true,
  },
  {
    key: 'customer_pr_recap',
    sheetName: 'Rekap_Tagihan_PR',
    title: 'Rekap Tagihan Per Customer (Daftar No. PR)',
    desc: 'Daftar No. PR per customer: tanggal pesan, tagihan, sudah dibayar, sisa bayar, dan status pelunasan.',
    supportsDate: true,
    supportsPic: true,
    supportsCustomer: true,
    supportsStatus: true,
  },
  {
    key: 'payments',
    sheetName: 'Pembayaran_Customer',
    title: 'Riwayat Pembayaran Customer',
    desc: 'Daftar pembayaran masuk per No. PR lengkap dengan No. Kwitansi, metode bayar, dan PIC input.',
    supportsDate: true,
    supportsPic: true,
    supportsCustomer: true,
  },
  {
    key: 'orders',
    sheetName: 'Daftar_Pesanan_SJ',
    title: 'Daftar Pesanan Customer (PO, PR & Surat Jalan)',
    desc: 'Daftar order per No. PO / No. PR / No. Surat Jalan, tanggal kirim, customer, departemen, dan status bayar.',
    supportsDate: true,
    supportsPic: true,
    supportsCustomer: true,
    supportsStatus: true,
  },
  {
    key: 'purchase_followup',
    sheetName: 'Utang_Supplier',
    title: 'Rekap Belanja & Utang Supplier',
    desc: 'Daftar nota belanja per supplier: tanggal belanja, jatuh tempo, sudah dibayar, sisa utang, dan status.',
    supportsDate: true,
    supportsPic: true,
    supportsSupplier: true,
    supportsStatus: true,
  },
  {
    key: 'purchases',
    sheetName: 'Rincian_Belanja_Stok',
    title: 'Rincian Barang Belanja Stok',
    desc: 'Detail barang yang dibeli dari supplier lengkap dengan qty masuk, satuan, dan harga beli.',
    supportsDate: true,
    supportsPic: true,
    supportsSupplier: true,
  },
  {
    key: 'supplier_payments',
    sheetName: 'Bayar_Supplier',
    title: 'Riwayat Pembayaran ke Supplier',
    desc: 'Daftar pembayaran / cicilan yang sudah dibayarkan ke supplier per nota belanja.',
    supportsDate: true,
    supportsPic: true,
    supportsSupplier: true,
  },
  {
    key: 'inventory_fifo',
    sheetName: 'Stok_Gudang_FIFO',
    title: 'Laporan Stok Gudang (Masuk, Keluar & Sisa)',
    desc: 'Posisi sisa stok terkini seluruh barang di gudang beserta status aman / menipis / habis.',
    supportsDate: false,
    supportsPic: false,
  },
  {
    key: 'opnames',
    sheetName: 'Stok_Opname_Rp',
    title: 'Laporan Stok Opname (Kerugian & Surplus Rp)',
    desc: 'Hasil pemeriksaan stok fisik vs sistem lengkap dengan selisih qty dan nilai kerugian (-) / surplus (+) dalam Rupiah.',
    supportsDate: true,
    supportsPic: true,
  },
  {
    key: 'customer_prices',
    sheetName: 'Harga_Per_Customer',
    title: 'Daftar Harga Jual Per Customer',
    desc: 'Daftar harga jual khusus masing-masing konsumen per nama barang dan satuan.',
    supportsDate: false,
    supportsPic: false,
    supportsCustomer: true,
  },
  {
    key: 'catalog',
    sheetName: 'Katalog_Barang',
    title: 'Master Katalog Barang',
    desc: 'Daftar lengkap kode, nama barang, kategori, satuan baku, dan harga katalog.',
    supportsDate: false,
    supportsPic: false,
  },
];

function applyAutoColumnWidths(ws: XLSX.WorkSheet, rows: Record<string, unknown>[]) {
  if (rows.length === 0) return;
  const cols = Object.keys(rows[0]);
  ws['!cols'] = cols.map((col) => {
    const headerLen = col.replace(/_/g, ' ').length;
    const maxCell = rows.reduce((max, r) => {
      const len = String(r[col] ?? '').length;
      return Math.max(max, Math.min(len, 48));
    }, headerLen);
    return { wch: Math.max(maxCell + 3, 12) };
  });
}

export function ExportPage({
  db,
  orderSummaries,
  purchaseSummaries,
  inventoryList,
  opnameItemImpactByKey,
}: {
  db: DatabaseState;
  orderSummaries: OrderPaymentSummary[];
  purchaseSummaries: PurchasePaymentSummary[];
  inventoryList: ProductInventorySummary[];
  opnameItemImpactByKey?: Map<string, { unitCost: number; valueImpact: number }>;
}) {
  const [checkedKeys, setCheckedKeys] = useState<ExportSubKey[]>(['order_items']);
  const [previewKey, setPreviewKey] = useState<ExportSubKey>('order_items');

  const [fromDate, setFromDate] = useState(db.profile.initialCapitalDate || startOfMonthISO());
  const [toDate, setToDate] = useState(todayISO());
  const [selectedPic, setSelectedPic] = useState('ALL');
  const [selectedCustomer, setSelectedCustomer] = useState('ALL');
  const [selectedSupplier, setSelectedSupplier] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState<'ALL' | 'UNPAID' | 'PAID'>('ALL');
  const [onlyPendingToBuy, setOnlyPendingToBuy] = useState(true);
  const [exportingPdf, setExportingPdf] = useState(false);

  const toggleChecked = (key: ExportSubKey) => {
    setCheckedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
    setPreviewKey(key);
  };

  const selectAllReports = () => setCheckedKeys(EXPORT_SUBS.map((s) => s.key));
  const clearAllReports = () => setCheckedKeys([]);

  const customerOptions = useMemo<SelectOption[]>(() => {
    const names = new Set<string>();
    db.customers.forEach((c) => names.add(c.name));
    db.orders.forEach((o) => names.add(o.customerName));
    (db.customerPrices || []).forEach((cp) => names.add(cp.customerName));
    return [
      { value: 'ALL', label: 'Semua Customer', sublabel: `${names.size} customer terdaftar` },
      ...Array.from(names)
        .sort()
        .map((n) => {
          const prs = orderSummaries.filter((s) => s.order.customerName === n);
          const unpaid = prs.reduce((sum, s) => sum + s.remainingAmount, 0);
          return {
            value: n,
            label: n,
            badge: prs.length > 0 ? `${prs.length} PR` : undefined,
            sublabel: unpaid > 0 ? `Sisa bayar ${formatRupiah(unpaid)}` : 'Semua lunas / belum ada order',
          };
        }),
    ];
  }, [db.customers, db.orders, db.customerPrices, orderSummaries]);

  const supplierOptions = useMemo<SelectOption[]>(() => {
    const names = new Set<string>();
    (db.suppliers || []).forEach((s) => names.add(s.name));
    db.purchases.forEach((p) => names.add(p.supplierName));
    return [
      { value: 'ALL', label: 'Semua Supplier', sublabel: `${names.size} supplier terdaftar` },
      ...Array.from(names)
        .sort()
        .map((n) => {
          const purs = purchaseSummaries.filter((s) => s.purchase.supplierName === n);
          const debt = purs.reduce((sum, s) => sum + s.remainingDebt, 0);
          return {
            value: n,
            label: n,
            badge: purs.length > 0 ? `${purs.length} Nota` : undefined,
            sublabel: debt > 0 ? `Sisa utang ${formatRupiah(debt)}` : 'Semua lunas / belum ada nota',
          };
        }),
    ];
  }, [db.suppliers, db.purchases, purchaseSummaries]);

  const allPicOptions = useMemo<SelectOption[]>(() => {
    const set = new Set<string>();
    db.pics.forEach((p) => set.add(p.name));
    db.orders.forEach((o) => {
      if (o.pic) set.add(o.pic);
      o.items.forEach((it) => it.buyerPic && set.add(it.buyerPic));
    });
    return [
      { value: 'ALL', label: 'Semua PIC / Pembeli' },
      ...Array.from(set)
        .sort()
        .map((name) => ({ value: name, label: name })),
    ];
  }, [db.pics, db.orders]);

  const buildRowsForKey = (key: ExportSubKey): Record<string, string | number>[] => {
    const inDate = (d: string) => (!fromDate || d >= fromDate) && (!toDate || d <= toDate);
    const matchPic = (p: string) => selectedPic === 'ALL' || p === selectedPic;
    const matchCust = (c: string) => selectedCustomer === 'ALL' || c === selectedCustomer;
    const matchSup = (s: string) => selectedSupplier === 'ALL' || s === selectedSupplier;
    const matchStatus = (isLunas: boolean) => {
      if (selectedStatus === 'ALL') return true;
      if (selectedStatus === 'UNPAID') return !isLunas;
      return isLunas;
    };

    switch (key) {
      case 'order_items': {
        const flat = db.orders
          .filter((o) => {
            if (!inDate(o.orderDate) || !matchCust(o.customerName)) return false;
            const isOrderShipped = o.deliveryStatus === 'SHIPPED' || o.deliveryStatus === undefined;
            if (onlyPendingToBuy && isOrderShipped) return false;
            return true;
          })
          .flatMap((o) => {
            const isOrderShipped = o.deliveryStatus === 'SHIPPED' || o.deliveryStatus === undefined;
            return o.items
              .filter((item) => {
                if (!matchPic(item.buyerPic || o.pic)) return false;
                const resolvedStatus =
                  item.fulfillmentStatus || (isOrderShipped ? 'READY' : 'PENDING');
                if (onlyPendingToBuy && resolvedStatus !== 'PENDING') return false;
                return true;
              })
              .map((item) => {
                const resolvedStatus =
                  item.fulfillmentStatus || (isOrderShipped ? 'READY' : 'PENDING');
                return {
                  picSort: (item.buyerPic || o.pic || 'ZZZ').trim(),
                  customer: o.customerName,
                  orderDate: o.orderDate,
                  deliveryDate: o.deliveryDate || '-',
                  deliveryStatus: isOrderShipped
                    ? 'TERKIRIM'
                    : o.deliveryStatus === 'READY_TO_SHIP'
                      ? 'SIAP KIRIM'
                      : 'BELUM KIRIM',
                  noPr: o.noPr,
                  noPo: o.noPo,
                  department: o.department,
                  productName: item.productName,
                  category: item.category,
                  qty: item.qty,
                  unit: item.unit,
                  itemStatus:
                    resolvedStatus === 'PENDING'
                      ? 'PERLU DIBELI'
                      : resolvedStatus === 'READY'
                        ? 'SUDAH CEKLIS'
                        : 'DIBATALKAN',
                  price: item.catalogPrice,
                  subtotal: item.subtotal,
                };
              });
          })
          .sort((a, b) => {
            const pCmp = a.picSort.localeCompare(b.picSort, 'id');
            if (pCmp !== 0) return pCmp;
            const cCmp = a.customer.localeCompare(b.customer, 'id');
            if (cCmp !== 0) return cCmp;
            const dCmp = a.orderDate.localeCompare(b.orderDate);
            if (dCmp !== 0) return dCmp;
            return a.productName.localeCompare(b.productName, 'id');
          });

        return flat.map((r, idx) => ({
          No: idx + 1,
          PIC_Pembeli: r.picSort,
          Nama_Customer: r.customer,
          Departemen: r.department,
          Nama_Barang: r.productName,
          Kategori: r.category,
          Qty: r.qty,
          Satuan: r.unit,
          Harga_Jual: r.price,
          Subtotal: r.subtotal,
          No_PR: r.noPr,
          No_PO: r.noPo,
          Tanggal_Pesan: r.orderDate,
          Tanggal_Kirim: r.deliveryDate,
          Status_Kirim: r.deliveryStatus,
          Status_Barang: r.itemStatus,
        }));
      }

      case 'customer_pr_recap':
        return orderSummaries
          .filter(
            (s) =>
              inDate(s.order.orderDate) &&
              matchPic(s.order.pic) &&
              matchCust(s.order.customerName) &&
              matchStatus(s.status === 'LUNAS')
          )
          .map((s) => ({
            Customer: s.order.customerName,
            Departemen: s.order.department,
            Tanggal_Pesan: s.order.orderDate,
            Tanggal_Kirim: s.order.deliveryDate || '-',
            No_Invoice:
              s.order.invoiceNumber ||
              generateInvoiceNumber(
                s.order.customerName,
                s.order.invoiceSeq || 1,
                s.order.orderDate
              ),
            No_PR: s.order.noPr,
            No_PO: s.order.noPo,
            Total_Tagihan: s.order.totalAmount,
            Sudah_Dibayar: s.paidAmount,
            Sisa_Tagihan: s.remainingAmount,
            Status:
              s.status === 'LUNAS'
                ? 'LUNAS'
                : s.status === 'SEBAGIAN'
                  ? 'SEBAGIAN'
                  : 'BELUM BAYAR',
            PIC: s.order.pic,
          }));

      case 'payments':
        return db.payments
          .filter((p) => inDate(p.paymentDate) && matchPic(p.pic) && matchCust(p.customerName))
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
            Tanggal_Kirim: s.order.deliveryDate || '-',
            No_Surat_Jalan: s.order.suratJalanNumber || '-',
            Kloter: s.order.batchLabel || 'Kloter 1',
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
            Status_Bayar:
              s.status === 'LUNAS'
                ? 'LUNAS'
                : s.status === 'SEBAGIAN'
                  ? 'SEBAGIAN'
                  : 'BELUM BAYAR',
            PIC: s.order.pic,
            Catatan: s.order.notes || '-',
          }));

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
            Status:
              s.status === 'LUNAS' ? 'LUNAS' : s.status === 'SEBAGIAN' ? 'SEBAGIAN' : 'UTANG',
            PIC: s.purchase.pic,
            Catatan: s.purchase.notes || '-',
          }));

      case 'purchases':
        return db.purchases
          .filter((p) => inDate(p.purchaseDate) && matchPic(p.pic) && matchSup(p.supplierName))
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
          .filter((sp) => inDate(sp.paymentDate) && matchPic(sp.pic) && matchSup(sp.supplierName))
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
            o.items.map((item) => {
              const exact = opnameItemImpactByKey?.get(`${o.id}:${item.productId}`);
              const prod = db.products.find((p) => p.id === item.productId);
              const estCost = exact?.unitCost ?? prod?.referenceBuyPrice ?? 0;
              const impactRp = exact?.valueImpact ?? item.diffQty * estCost;
              return {
                Tanggal_Opname: o.opnameDate,
                No_Opname: o.opnameNumber,
                PIC_Pemeriksa: o.pic,
                Kategori: item.category,
                Nama_Barang: item.productName,
                Satuan: item.unit,
                Stok_Sistem: item.systemQty,
                Stok_Fisik: item.physicalQty,
                Selisih_Qty: item.diffQty,
                HPP_Per_Unit: Math.round(estCost),
                Dampak_Rupiah: Math.round(impactRp),
                Status_Selisih:
                  impactRp < 0 ? 'RUGI (-)' : impactRp > 0 ? 'SURPLUS (+)' : 'SESUAI',
                Keterangan_Item: item.notes || '-',
              };
            })
          );

      case 'customer_prices':
        return (db.customerPrices || [])
          .filter((cp) => matchCust(cp.customerName))
          .sort((a, b) => {
            const c = a.customerName.localeCompare(b.customerName, 'id');
            return c !== 0 ? c : a.productName.localeCompare(b.productName, 'id');
          })
          .map((cp, idx) => ({
            No: idx + 1,
            Nama_Customer: cp.customerName,
            Nama_Barang: cp.productName,
            Kategori: cp.category,
            Satuan: cp.unit,
            Harga_Jual_Khusus: cp.sellPrice,
            Catatan: cp.notes || '-',
          }));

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
  };

  const rowsByKey = useMemo(() => {
    const out = new Map<ExportSubKey, Record<string, string | number>[]>();
    for (const sub of EXPORT_SUBS) {
      out.set(sub.key, buildRowsForKey(sub.key));
    }
    return out;
  }, [
    db,
    orderSummaries,
    purchaseSummaries,
    inventoryList,
    opnameItemImpactByKey,
    fromDate,
    toDate,
    selectedPic,
    selectedCustomer,
    selectedSupplier,
    selectedStatus,
    onlyPendingToBuy,
  ]);

  const previewMeta = EXPORT_SUBS.find((s) => s.key === previewKey) || EXPORT_SUBS[0];
  const previewRows = rowsByKey.get(previewKey) || [];
  const columns = previewRows.length > 0 ? Object.keys(previewRows[0]) : [];

  const totalCheckedRows = checkedKeys.reduce(
    (sum, k) => sum + (rowsByKey.get(k)?.length || 0),
    0
  );

  const downloadCheckedExcel = () => {
    if (checkedKeys.length === 0) {
      alert('Ceklis minimal 1 laporan yang ingin didownload.');
      return;
    }
    const wb = XLSX.utils.book_new();
    let sheetsAdded = 0;

    for (const key of checkedKeys) {
      const sub = EXPORT_SUBS.find((s) => s.key === key)!;
      const rows = rowsByKey.get(key) || [];
      const ws =
        rows.length > 0
          ? XLSX.utils.json_to_sheet(rows)
          : XLSX.utils.json_to_sheet([{ Info: 'Tidak ada data pada periode/filter ini' }]);
      applyAutoColumnWidths(ws, rows);
      XLSX.utils.book_append_sheet(wb, ws, sub.sheetName.slice(0, 31));
      sheetsAdded++;
    }

    if (sheetsAdded === 0) {
      alert('Tidak ada data untuk diunduh.');
      return;
    }

    const slug =
      checkedKeys.length === 1
        ? `segarledger_${checkedKeys[0]}_${fromDate}_sd_${toDate}`
        : `segarledger_laporan_${checkedKeys.length}sheet_${fromDate}_sd_${toDate}`;
    XLSX.writeFile(wb, `${slug}.xlsx`);
  };

  const downloadCheckedPDF = async () => {
    if (checkedKeys.length === 0) {
      alert('Ceklis minimal 1 laporan yang ingin didownload.');
      return;
    }
    setExportingPdf(true);
    try {
      let exportedCount = 0;
      for (const key of checkedKeys) {
        const sub = EXPORT_SUBS.find((s) => s.key === key)!;
        const rows = rowsByKey.get(key) || [];
        if (rows.length === 0) continue;
        const activeFilters: { label: string; value: string }[] = [];
        if (sub.supportsDate) {
          activeFilters.push({ label: 'Periode', value: `${fromDate} s/d ${toDate}` });
        }
        if (sub.supportsCustomer) {
          activeFilters.push({
            label: 'Customer',
            value: selectedCustomer === 'ALL' ? 'Semua Customer' : selectedCustomer,
          });
        }
        if (sub.supportsSupplier) {
          activeFilters.push({
            label: 'Supplier',
            value: selectedSupplier === 'ALL' ? 'Semua Supplier' : selectedSupplier,
          });
        }
        if (sub.supportsPic) {
          activeFilters.push({
            label: 'PIC',
            value: selectedPic === 'ALL' ? 'Semua PIC' : selectedPic,
          });
        }
        if (key === 'order_items') {
          activeFilters.push({
            label: 'Filter Beli',
            value: onlyPendingToBuy
              ? 'Hanya Belum Diceklis & Belum Terkirim'
              : 'Semua Barang (Termasuk Sudah Ceklis/Terkirim)',
          });
        }
        await exportReportToPDF({
          title: sub.title,
          subtitle: sub.desc,
          filename: `segarledger_${sub.key}_${fromDate}_sd_${toDate}.pdf`,
          profile: db.profile,
          filters: activeFilters,
          rows,
        });
        exportedCount++;
      }
      if (exportedCount === 0) {
        alert('Semua laporan yang diceklis kosong pada filter tanggal/customer saat ini.');
      }
    } finally {
      setExportingPdf(false);
    }
  };

  const downloadPreviewCSV = () => {
    if (previewRows.length === 0) {
      alert('Tidak ada data pada laporan yang sedang dipratinjau.');
      return;
    }
    const ws = XLSX.utils.json_to_sheet(previewRows);
    const csv = XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `segarledger_${previewKey}_${fromDate}_sd_${toDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Download Laporan"
        subtitle="Ceklis satu atau beberapa laporan yang ingin diunduh sekaligus ke Excel (multi-sheet rapi) atau PDF. Termasuk rincian barang dipesan berurutan per PIC Pembeli."
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-2">
          <div className="flex items-center justify-between px-1 pb-1 border-b border-[#F1F5F9]">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Ceklis Laporan ({checkedKeys.length}/{EXPORT_SUBS.length})
            </p>
            <div className="flex items-center gap-2 text-[11px] font-semibold">
              <button
                type="button"
                onClick={selectAllReports}
                className="text-[#059669] hover:underline cursor-pointer"
              >
                Pilih Semua
              </button>
              <span className="text-[#CBD5E1]">|</span>
              <button
                type="button"
                onClick={clearAllReports}
                className="text-[#DC2626] hover:underline cursor-pointer"
              >
                Reset
              </button>
            </div>
          </div>

          <div className="space-y-1.5 max-h-[65vh] overflow-y-auto pr-0.5">
            {EXPORT_SUBS.map((sub) => {
              const checked = checkedKeys.includes(sub.key);
              const isPreview = previewKey === sub.key;
              const count = rowsByKey.get(sub.key)?.length || 0;
              return (
                <div
                  key={sub.key}
                  onClick={() => setPreviewKey(sub.key)}
                  className={`p-3 rounded-xl border transition cursor-pointer flex items-start gap-2.5 ${
                    isPreview
                      ? 'bg-[#0F172A] text-white border-[#0F172A]'
                      : checked
                        ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#0F172A]'
                        : 'bg-white border-[#E2E8F0] hover:bg-[#F8FAFC] text-[#0F172A]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleChecked(sub.key);
                    }}
                    className="mt-0.5 shrink-0 cursor-pointer"
                    title={checked ? 'Hapus ceklis' : 'Ceklis untuk didownload'}
                  >
                    {checked ? (
                      <CheckSquare
                        className={`w-4 h-4 ${isPreview ? 'text-[#34D399]' : 'text-[#059669]'}`}
                      />
                    ) : (
                      <Square
                        className={`w-4 h-4 ${isPreview ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}
                      />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold leading-snug">{sub.title}</p>
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0 ${
                          isPreview
                            ? 'bg-white/15 text-[#6EE7B7]'
                            : 'bg-[#F1F5F9] text-[#334155]'
                        }`}
                      >
                        {count}
                      </span>
                    </div>
                    <p
                      className={`text-[11px] mt-0.5 leading-snug ${
                        isPreview ? 'text-[#CBD5E1]' : 'text-[#64748B]'
                      }`}
                    >
                      {sub.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#0F172A]">
                  {checkedKeys.length} Laporan Diceklis Siap Unduh
                </h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Excel akan membuat 1 file rapi dengan sheet terpisah untuk setiap laporan yang diceklis.
                </p>
              </div>
              <Badge color="emerald">{totalCheckedRows} Total Baris</Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#F8FAFC] p-4 rounded-xl border border-[#E2E8F0]">
              <div>
                <label className="block text-xs font-semibold text-[#64748B] mb-1">
                  Filter Customer
                </label>
                <SearchableSelect
                  options={customerOptions}
                  value={selectedCustomer}
                  onChange={setSelectedCustomer}
                  placeholder="Pilih Customer..."
                  searchPlaceholder="Ketik nama customer..."
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#64748B] mb-1">
                  Filter Supplier
                </label>
                <SearchableSelect
                  options={supplierOptions}
                  value={selectedSupplier}
                  onChange={setSelectedSupplier}
                  placeholder="Pilih Supplier..."
                  searchPlaceholder="Ketik nama supplier..."
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#64748B] mb-1 flex items-center gap-1">
                  <Filter className="w-3 h-3" /> Dari Tanggal
                </label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1] bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#64748B] mb-1">
                  Sampai Tanggal
                </label>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1] bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#64748B] mb-1">
                  Status Pelunasan
                </label>
                <SearchableSelect
                  searchable={false}
                  options={[
                    { value: 'ALL', label: 'Semua Status' },
                    { value: 'UNPAID', label: 'Belum Lunas' },
                    { value: 'PAID', label: 'Sudah Lunas' },
                  ]}
                  value={selectedStatus}
                  onChange={(val) => setSelectedStatus(val as 'ALL' | 'UNPAID' | 'PAID')}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#64748B] mb-1">
                  Filter PIC / Pembeli
                </label>
                <SearchableSelect
                  options={allPicOptions}
                  value={selectedPic}
                  onChange={setSelectedPic}
                />
              </div>

              <div className="sm:col-span-2 pt-2 border-t border-[#E2E8F0]">
                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={onlyPendingToBuy}
                    onChange={(e) => setOnlyPendingToBuy(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1] accent-[#059669] cursor-pointer"
                  />
                  <span className="leading-snug">
                    <span className="block text-xs font-bold text-[#0F172A]">
                      Sembunyikan barang sudah diceklis & pesanan sudah terkirim (Daftar Beli)
                    </span>
                    <span className="block text-[11px] text-[#64748B] mt-0.5">
                      Otomatis menghilangkan item berstatus READY/Dibatalkan dan seluruh barang dari pesanan yang sudah terkirim agar tidak dibeli ulang.
                    </span>
                  </span>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={downloadCheckedExcel}
                disabled={checkedKeys.length === 0}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold rounded-xl bg-[#059669] text-white hover:bg-[#047857] disabled:opacity-40 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Download Excel ({checkedKeys.length} Laporan)
              </button>
              <button
                onClick={downloadCheckedPDF}
                disabled={exportingPdf || checkedKeys.length === 0}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold rounded-xl bg-[#0F172A] text-white hover:bg-[#1E293B] disabled:opacity-40 cursor-pointer"
              >
                <FileDown className="w-4 h-4" />
                {exportingPdf ? 'Membuat PDF...' : `Download PDF (${checkedKeys.length} Laporan)`}
              </button>
              <button
                onClick={downloadPreviewCSV}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-bold rounded-xl border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F8FAFC] cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                CSV Pratinjau
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#F1F5F9] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                Pratinjau: {previewMeta.title}
              </span>
              <span className="text-xs text-[#64748B] inline-flex items-center gap-1">
                <Download className="w-3.5 h-3.5" /> {previewRows.length} baris
              </span>
            </div>
            {previewRows.length === 0 ? (
              <p className="text-sm text-[#64748B] text-center py-10 px-4">
                {previewKey === 'order_items' && onlyPendingToBuy
                  ? 'Semua barang pada filter ini sudah diceklis READY atau pesanan sudah terkirim — tidak ada barang yang perlu dibeli.'
                  : 'Tidak ada data yang cocok dengan filter yang dipilih.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B] uppercase">
                      {columns.map((col) => (
                        <th key={col} className="py-2.5 px-3 text-left whitespace-nowrap">
                          {col.replace(/_/g, ' ')}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {previewRows.slice(0, 25).map((r, idx) => (
                      <tr key={idx} className="hover:bg-[#F8FAFC]">
                        {columns.map((col) => (
                          <td
                            key={col}
                            className="py-2 px-3 whitespace-nowrap font-mono tabular-nums text-[#0F172A]"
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
