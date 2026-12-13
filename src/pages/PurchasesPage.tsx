import React, { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  Leaf,
  Apple,
  CreditCard,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import {
  ActionButtons,
  Badge,
  ConfirmDialog,
  EmptyState,
  Modal,
  SearchInput,
  SectionHeader,
} from '../components/ui';
import { CurrencyInput } from '../components/CurrencyInput';
import { SearchableSelect, type SelectOption } from '../components/SearchableSelect';
import type {
  DatabaseState,
  ProductCategory,
  PurchaseLineItem,
  PurchasePaymentSummary,
  StockPurchase,
  SupplierPaymentRecord,
} from '../../shared/types';
import {
  formatDateID,
  formatNumber,
  formatRupiah,
  generateId,
  todayISO,
} from '../../shared/formatters';

interface EditablePurchaseLine {
  id: string;
  category: ProductCategory;
  productId: string;
  unit: string;
  qty: number;
  buyPrice: number;
}

export function PurchasesPage({
  viewMode,
  db,
  purchaseSummaries,
  onCreatePurchase,
  onUpdatePurchase,
  onDeletePurchase,
  onCreateSupplierPayment,
  onUpdateSupplierPayment,
  onDeleteSupplierPayment,
}: {
  viewMode: 'belanja' | 'bayar_supplier';
  db: DatabaseState;
  purchaseSummaries: PurchasePaymentSummary[];
  onCreatePurchase: (p: Partial<StockPurchase>, payImmediately?: boolean) => Promise<void>;
  onUpdatePurchase: (id: string, p: Partial<StockPurchase>) => Promise<void>;
  onDeletePurchase: (id: string) => Promise<void>;
  onCreateSupplierPayment: (sp: Partial<SupplierPaymentRecord>) => Promise<void>;
  onUpdateSupplierPayment: (id: string, sp: Partial<SupplierPaymentRecord>) => Promise<void>;
  onDeleteSupplierPayment: (id: string) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [filterPic, setFilterPic] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<StockPurchase | null>(null);
  const [viewSummary, setViewSummary] = useState<PurchasePaymentSummary | null>(null);
  const [deletePurchaseTarget, setDeletePurchaseTarget] = useState<StockPurchase | null>(null);

  const [payFormOpen, setPayFormOpen] = useState(false);
  const [editingPay, setEditingPay] = useState<SupplierPaymentRecord | null>(null);
  const [viewPay, setViewPay] = useState<SupplierPaymentRecord | null>(null);
  const [deletePayTarget, setDeletePayTarget] = useState<SupplierPaymentRecord | null>(null);

  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [supplierAddress, setSupplierAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');

  const supplierSelectOptions = useMemo<SelectOption[]>(
    () =>
      (db.suppliers || []).map((s) => ({
        value: s.name,
        label: s.name,
        badge: s.contactPerson || undefined,
        sublabel: s.address || 'Alamat belum diatur',
        searchText: `${s.name} ${s.address || ''} ${s.contactPerson || ''}`,
      })),
    [db.suppliers]
  );
  const [isCredit, setIsCredit] = useState(false);
  const [payImmediately, setPayImmediately] = useState(true);
  const [pic, setPic] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<EditablePurchaseLine[]>([]);
  const [saving, setSaving] = useState(false);

  const [spPurchaseId, setSpPurchaseId] = useState('');
  const [spVoucher, setSpVoucher] = useState('');
  const [spDate, setSpDate] = useState(todayISO());
  const [spAmount, setSpAmount] = useState<number>(0);
  const [spMethod, setSpMethod] = useState('');
  const [spPic, setSpPic] = useState('');
  const [spRefNo, setSpRefNo] = useState('');
  const [spNotes, setSpNotes] = useState('');
  const [savingPay, setSavingPay] = useState(false);

  const productsByCategory = useMemo(
    () => ({
      Sayur: db.products.filter((p) => p.category === 'Sayur'),
      Buah: db.products.filter((p) => p.category === 'Buah'),
    }),
    [db.products]
  );

  const productOptionsByCat = useMemo<Record<ProductCategory, SelectOption[]>>(
    () => ({
      Sayur: productsByCategory.Sayur.map((p) => ({
        value: p.id,
        label: p.name,
        badge: p.unit,
        sublabel: `${p.code} • Est. Beli ${formatRupiah(p.referenceBuyPrice)}/${p.unit}`,
        imageUrl: p.imageUrl,
        searchText: `${p.code} ${p.name} ${p.unit}`,
      })),
      Buah: productsByCategory.Buah.map((p) => ({
        value: p.id,
        label: p.name,
        badge: p.unit,
        sublabel: `${p.code} • Est. Beli ${formatRupiah(p.referenceBuyPrice)}/${p.unit}`,
        imageUrl: p.imageUrl,
        searchText: `${p.code} ${p.name} ${p.unit}`,
      })),
    }),
    [productsByCategory]
  );

  const purchaseSelectOptions = useMemo<SelectOption[]>(
    () =>
      purchaseSummaries.map((s) => ({
        value: s.purchase.id,
        label: `${s.purchase.invoiceNumber} — ${s.purchase.supplierName}`,
        badge: s.remainingDebt === 0 ? 'LUNAS' : `Utang ${formatRupiah(s.remainingDebt)}`,
        sublabel: `Tgl ${formatDateID(s.purchase.purchaseDate)} • Total ${formatRupiah(s.purchase.totalAmount)}`,
        searchText: `${s.purchase.invoiceNumber} ${s.purchase.supplierName}`,
      })),
    [purchaseSummaries]
  );

  const nonCreditMethods = useMemo(
    () => db.paymentMethods.filter((m) => m.type !== 'credit'),
    [db.paymentMethods]
  );

  const allMethodOptions = useMemo<SelectOption[]>(
    () =>
      db.paymentMethods.map((m) => ({
        value: m.name,
        label: m.name,
        badge: m.type === 'credit' ? 'Utang' : undefined,
        sublabel: m.accountInfo,
      })),
    [db.paymentMethods]
  );

  const nonCreditMethodOptions = useMemo<SelectOption[]>(
    () => nonCreditMethods.map((m) => ({ value: m.name, label: m.name, sublabel: m.accountInfo })),
    [nonCreditMethods]
  );

  const picFormOptions = useMemo<SelectOption[]>(
    () => db.pics.map((p) => ({ value: p.name, label: p.name, sublabel: p.role })),
    [db.pics]
  );

  const picFilterOptions = useMemo<SelectOption[]>(
    () => [{ value: 'ALL', label: 'Semua PIC' }, ...picFormOptions],
    [picFormOptions]
  );

  const statusFilterOptions: SelectOption[] = [
    { value: 'ALL', label: 'Semua Status Utang' },
    { value: 'BELUM_BAYAR', label: 'Belum Bayar (Utang)' },
    { value: 'SEBAGIAN', label: 'Dicicil Sebagian' },
    { value: 'LUNAS', label: 'Lunas' },
  ];

  const categoryOptions: SelectOption[] = [
    { value: 'Sayur', label: 'Sayur' },
    { value: 'Buah', label: 'Buah' },
  ];

  const nextPurchaseNumber = () => {
    const ym = todayISO().slice(0, 7).replace('-', '');
    return `BELI-${ym}-${String(db.purchases.length + 1).padStart(3, '0')}`;
  };

  const nextSupplierVoucher = () => {
    const ym = todayISO().slice(0, 7).replace('-', '');
    return `BYR-SUP-${ym}-${String((db.supplierPayments || []).length + 1).padStart(3, '0')}`;
  };

  const makeLine = (cat: ProductCategory = 'Sayur'): EditablePurchaseLine => {
    const first = productsByCategory[cat][0];
    return {
      id: generateId('pi'),
      category: cat,
      productId: first?.id || '',
      unit: first?.unit || 'Kg',
      qty: 10,
      buyPrice: first?.referenceBuyPrice || 0,
    };
  };

  const openCreatePurchase = () => {
    setEditing(null);
    setInvoiceNumber(nextPurchaseNumber());
    setPurchaseDate(todayISO());
    setDueDate('');
    const firstSup = (db.suppliers || [])[0];
    setSupplierName(firstSup?.name || '');
    setSupplierAddress(firstSup?.address || '');
    setPaymentMethod(db.paymentMethods[0]?.name || 'Tunai (Cash)');
    setIsCredit(false);
    setPayImmediately(true);
    setPic(db.pics[0]?.name || '');
    setNotes('');
    setLines([makeLine('Sayur')]);
    setFormOpen(true);
  };

  const openEditPurchase = (p: StockPurchase) => {
    setEditing(p);
    setInvoiceNumber(p.invoiceNumber);
    setPurchaseDate(p.purchaseDate);
    setDueDate(p.dueDate || '');
    setSupplierName(p.supplierName);
    const matchedSup = (db.suppliers || []).find((s) => s.name === p.supplierName);
    setSupplierAddress(p.supplierAddress || matchedSup?.address || '');
    setPaymentMethod(p.paymentMethod);
    setIsCredit(p.isCredit);
    setPayImmediately(false);
    setPic(p.pic);
    setNotes(p.notes || '');
    setLines(
      p.items.map((i) => ({
        id: i.id,
        category: i.category,
        productId: i.productId,
        unit: i.unit,
        qty: i.qty,
        buyPrice: i.buyPrice,
      }))
    );
    setFormOpen(true);
  };

  const handleMethodChange = (methodName: string) => {
    setPaymentMethod(methodName);
    const pm = db.paymentMethods.find((m) => m.name === methodName);
    const credit = pm?.type === 'credit';
    setIsCredit(credit);
    setPayImmediately(!credit);
  };

  const updateLine = (idx: number, patch: Partial<EditablePurchaseLine>) => {
    setLines((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        if (patch.category && patch.category !== row.category) {
          const first = productsByCategory[patch.category][0];
          next.productId = first?.id || '';
          next.unit = first?.unit || 'Kg';
          next.buyPrice = first?.referenceBuyPrice || 0;
        }
        if (patch.productId && patch.productId !== row.productId) {
          const prod = db.products.find((p) => p.id === patch.productId);
          if (prod) {
            next.unit = prod.unit;
            next.buyPrice = prod.referenceBuyPrice;
            next.category = prod.category;
          }
        }
        return next;
      })
    );
  };

  const totalPurchaseForm = lines.reduce(
    (s, l) => s + (Number(l.qty) || 0) * (Number(l.buyPrice) || 0),
    0
  );

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    const validItems: PurchaseLineItem[] = lines
      .filter((l) => l.productId && l.qty > 0)
      .map((l) => {
        const prod = db.products.find((p) => p.id === l.productId);
        const qty = Number(l.qty) || 0;
        const buyPrice = Number(l.buyPrice) || 0;
        return {
          id: l.id,
          productId: l.productId,
          productName: prod?.name || 'Barang',
          category: prod?.category || l.category,
          unit: prod?.unit || l.unit,
          qty,
          buyPrice,
          subtotal: qty * buyPrice,
        };
      });

    if (validItems.length === 0) {
      alert('Tambahkan minimal 1 barang pembelian.');
      return;
    }

    setSaving(true);
    try {
      const payload: Partial<StockPurchase> = {
        invoiceNumber: invoiceNumber.trim() || nextPurchaseNumber(),
        purchaseDate,
        dueDate: dueDate || undefined,
        supplierName: supplierName.trim(),
        supplierAddress: supplierAddress.trim() || undefined,
        paymentMethod,
        isCredit: isCredit || !payImmediately,
        pic,
        items: validItems,
        totalAmount: validItems.reduce((s, i) => s + i.subtotal, 0),
        notes: notes.trim(),
      };
      if (editing) await onUpdatePurchase(editing.id, payload);
      else await onCreatePurchase(payload, !isCredit && payImmediately);
      setFormOpen(false);
    } finally {
      setSaving(false);
    }
  };

  // Nominal bayar supplier DEFAULT = 0 & tidak boleh melebihi sisa utang!
  const openCreateSupplierPay = (targetPurchaseId?: string) => {
    setEditingPay(null);
    const chosen =
      purchaseSummaries.find((s) => s.purchase.id === targetPurchaseId) ||
      purchaseSummaries.find((s) => s.remainingDebt > 0) ||
      purchaseSummaries[0];

    setSpPurchaseId(chosen?.purchase.id || '');
    setSpVoucher(nextSupplierVoucher());
    setSpDate(todayISO());
    setSpAmount(0);
    setSpMethod(nonCreditMethods[0]?.name || 'Transfer Bank BCA');
    setSpPic(db.pics[0]?.name || '');
    setSpRefNo('');
    setSpNotes('');
    setPayFormOpen(true);
  };

  const openEditSupplierPay = (sp: SupplierPaymentRecord) => {
    setEditingPay(sp);
    setSpPurchaseId(sp.purchaseId);
    setSpVoucher(sp.voucherNumber);
    setSpDate(sp.paymentDate);
    setSpAmount(sp.amount);
    setSpMethod(sp.paymentMethod);
    setSpPic(sp.pic);
    setSpRefNo(sp.referenceNo || '');
    setSpNotes(sp.notes || '');
    setPayFormOpen(true);
  };

  const selectedPurchaseForPay = useMemo(
    () => purchaseSummaries.find((s) => s.purchase.id === spPurchaseId) || null,
    [purchaseSummaries, spPurchaseId]
  );

  const maxAllowedSupplierPay = useMemo(() => {
    if (!selectedPurchaseForPay) return 0;
    const base = selectedPurchaseForPay.remainingDebt;
    if (editingPay && editingPay.purchaseId === selectedPurchaseForPay.purchase.id) {
      return base + editingPay.amount;
    }
    return base;
  }, [selectedPurchaseForPay, editingPay]);

  const isSupplierOverLimit = spAmount > maxAllowedSupplierPay;
  const remainingDebtAfterPay = Math.max(0, maxAllowedSupplierPay - spAmount);

  const handleSaveSupplierPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPurchaseForPay) {
      alert('Pilih Nota Belanja Supplier yang akan dibayar.');
      return;
    }
    if (spAmount <= 0) {
      alert('Masukkan nominal pembayaran lebih dari Rp 0.');
      return;
    }
    if (isSupplierOverLimit) {
      alert(
        `Nominal bayar (${formatRupiah(spAmount)}) tidak boleh melebihi sisa utang supplier (${formatRupiah(maxAllowedSupplierPay)})!`
      );
      return;
    }
    setSavingPay(true);
    try {
      const payload: Partial<SupplierPaymentRecord> = {
        voucherNumber: spVoucher.trim() || nextSupplierVoucher(),
        purchaseId: selectedPurchaseForPay.purchase.id,
        invoiceNumber: selectedPurchaseForPay.purchase.invoiceNumber,
        supplierName: selectedPurchaseForPay.purchase.supplierName,
        paymentDate: spDate,
        amount: Number(spAmount),
        paymentMethod: spMethod,
        pic: spPic,
        referenceNo: spRefNo.trim(),
        notes: spNotes.trim(),
      };
      if (editingPay) await onUpdateSupplierPayment(editingPay.id, payload);
      else await onCreateSupplierPayment(payload);
      setPayFormOpen(false);
    } finally {
      setSavingPay(false);
    }
  };

  const filteredPurchases = useMemo(() => {
    const q = search.toLowerCase().trim();
    return purchaseSummaries.filter((s) => {
      if (filterPic !== 'ALL' && s.purchase.pic !== filterPic) return false;
      if (filterStatus !== 'ALL' && s.status !== filterStatus) return false;
      if (!q) return true;
      return (
        s.purchase.invoiceNumber.toLowerCase().includes(q) ||
        s.purchase.supplierName.toLowerCase().includes(q) ||
        s.purchase.items.some((i) => i.productName.toLowerCase().includes(q))
      );
    });
  }, [purchaseSummaries, search, filterPic, filterStatus]);

  const filteredSupplierPayments = useMemo(() => {
    const q = search.toLowerCase().trim();
    return [...(db.supplierPayments || [])]
      .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))
      .filter((sp) => {
        if (filterPic !== 'ALL' && sp.pic !== filterPic) return false;
        if (!q) return true;
        return (
          sp.voucherNumber.toLowerCase().includes(q) ||
          sp.invoiceNumber.toLowerCase().includes(q) ||
          sp.supplierName.toLowerCase().includes(q) ||
          sp.paymentMethod.toLowerCase().includes(q)
        );
      });
  }, [db.supplierPayments, search, filterPic]);

  const totalBelanjaAll = purchaseSummaries.reduce((s, p) => s + p.purchase.totalAmount, 0);
  const totalTerbayarSupplier = purchaseSummaries.reduce((s, p) => s + p.paidAmount, 0);
  const totalUtangSupplier = purchaseSummaries.reduce((s, p) => s + p.remainingDebt, 0);

  return (
    <div className="space-y-5">
      <SectionHeader
        title={
          viewMode === 'belanja'
            ? 'Belanja Stok Gudang (Kulakan)'
            : 'Riwayat Pembayaran & Pelunasan Utang Supplier'
        }
        subtitle={
          viewMode === 'belanja'
            ? 'Catat barang masuk dari supplier (otomatis membentuk batch stok FIFO) dan pantau sisa utang per nota.'
            : 'Catatan seluruh pembayaran kas/transfer ke supplier — otomatis masuk ke Arus Kas & mengurangi Utang Usaha di Neraca.'
        }
        actions={
          <>
            <button
              onClick={() => openCreateSupplierPay()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl border border-[#F0D5BC] bg-[#FBF0E6] text-[#9A4D1A] hover:bg-[#f6e3d0] cursor-pointer"
            >
              <CreditCard className="w-4 h-4" />
              Bayar Utang Supplier
            </button>
            <button
              onClick={openCreatePurchase}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl bg-[#181715] text-white hover:bg-[#2F2C28] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Input Belanja Stok
            </button>
          </>
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-xl border border-[#E2DCD2] p-4">
          <p className="text-[11px] font-semibold text-[#6C665E] uppercase">
            Total Belanja Stok (Kulakan)
          </p>
          <p className="text-xl font-mono font-bold text-[#181715] tabular-nums mt-1">
            {formatRupiah(totalBelanjaAll)}
          </p>
        </div>
        <div className="bg-[#E8F0EA] rounded-xl border border-[#CBE0D1] p-4">
          <p className="text-[11px] font-semibold text-[#234B31] uppercase">
            Sudah Dibayar ke Supplier
          </p>
          <p className="text-xl font-mono font-bold text-[#234B31] tabular-nums mt-1">
            {formatRupiah(totalTerbayarSupplier)}
          </p>
        </div>
        <div className="bg-[#FCECEC] rounded-xl border border-[#F2C9C9] p-4">
          <p className="text-[11px] font-semibold text-[#9E2A2B] uppercase">
            Total Sisa Utang Supplier
          </p>
          <p className="text-xl font-mono font-bold text-[#9E2A2B] tabular-nums mt-1">
            {formatRupiah(totalUtangSupplier)}
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-[#E2DCD2] p-4 flex flex-wrap items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Cari nomor nota, supplier, atau nama barang..."
          className="flex-1 min-w-[240px]"
        />
        {viewMode === 'belanja' && (
          <SearchableSelect
            searchable={false}
            options={statusFilterOptions}
            value={filterStatus}
            onChange={setFilterStatus}
            className="w-48"
          />
        )}
        <SearchableSelect
          searchable={false}
          options={picFilterOptions}
          value={filterPic}
          onChange={setFilterPic}
          className="w-44"
        />
      </div>

      {/* View 1: Daftar Belanja & Sisa Utang */}
      {viewMode === 'belanja' && (
        <div className="bg-white rounded-2xl border border-[#E2DCD2] overflow-hidden">
          {filteredPurchases.length === 0 ? (
            <EmptyState
              title="Belum ada data belanja stok"
              description="Catat pembelanjaan sayur atau buah untuk menambah stok gudang."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F9F7F3] border-b border-[#E2DCD2] text-[11px] uppercase text-[#6C665E]">
                    <th className="py-3 px-4 text-left">Tanggal</th>
                    <th className="py-3 px-4 text-left">No. Nota Beli</th>
                    <th className="py-3 px-4 text-left">Supplier / Lapak</th>
                    <th className="py-3 px-4 text-right">Total Belanja</th>
                    <th className="py-3 px-4 text-right">Sudah Bayar</th>
                    <th className="py-3 px-4 text-right">Sisa Utang</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE7DE]">
                  {filteredPurchases.map((s) => (
                    <tr key={s.purchase.id} className="hover:bg-[#FAF8F4]">
                      <td className="py-3 px-4 whitespace-nowrap text-[#6C665E]">
                        <p>{formatDateID(s.purchase.purchaseDate)}</p>
                        {s.purchase.dueDate && s.remainingDebt > 0 && (
                          <p className="text-[11px] text-[#9E2A2B] font-semibold">
                            JT: {formatDateID(s.purchase.dueDate)}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-mono font-bold text-[#181715]">
                          {s.purchase.invoiceNumber}
                        </p>
                        <p className="text-xs text-[#6C665E]">
                          {s.purchase.items.length} item • PIC: {s.purchase.pic}
                        </p>
                      </td>
                      <td className="py-3 px-4 font-medium text-[#181715]">
                        {s.purchase.supplierName}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                        {formatRupiah(s.purchase.totalAmount)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-[#2C553A] tabular-nums whitespace-nowrap">
                        {formatRupiah(s.paidAmount)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                        <span
                          className={
                            s.remainingDebt === 0 ? 'text-[#2C553A]' : 'text-[#9E2A2B]'
                          }
                        >
                          {formatRupiah(s.remainingDebt)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        {s.status === 'LUNAS' && <Badge color="emerald">Lunas</Badge>}
                        {s.status === 'SEBAGIAN' && <Badge color="amber">Sebagian</Badge>}
                        {s.status === 'BELUM_BAYAR' && <Badge color="rose">Utang</Badge>}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <ActionButtons
                          onView={() => setViewSummary(s)}
                          onEdit={() => openEditPurchase(s.purchase)}
                          onDelete={() => setDeletePurchaseTarget(s.purchase)}
                          extra={
                            s.remainingDebt > 0 ? (
                              <button
                                onClick={() => openCreateSupplierPay(s.purchase.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-[#FBF0E6] text-[#9A4D1A] border border-[#F0D5BC] hover:bg-[#f6e3d0] cursor-pointer mr-1"
                                title="Bayar Utang Nota Ini"
                              >
                                <CreditCard className="w-3.5 h-3.5" /> Bayar
                              </button>
                            ) : (
                              <span
                                className="inline-flex items-center text-[#2C553A] mr-1"
                                title="Sudah Lunas"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                              </span>
                            )
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* View 2: Riwayat Pembayaran ke Supplier */}
      {viewMode === 'bayar_supplier' && (
        <div className="bg-white rounded-2xl border border-[#E2DCD2] overflow-hidden">
          {filteredSupplierPayments.length === 0 ? (
            <EmptyState
              title="Belum ada pembayaran ke supplier"
              description="Klik Bayar Utang Supplier untuk mencatat pelunasan atau cicilan ke supplier."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F9F7F3] border-b border-[#E2DCD2] text-[11px] uppercase text-[#6C665E]">
                    <th className="py-3 px-4 text-left">Tanggal Bayar</th>
                    <th className="py-3 px-4 text-left">No. Bukti Bayar</th>
                    <th className="py-3 px-4 text-left">Nota Beli / Supplier</th>
                    <th className="py-3 px-4 text-left">Payment Method</th>
                    <th className="py-3 px-4 text-left">PIC</th>
                    <th className="py-3 px-4 text-right">Nominal Dibayar</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE7DE]">
                  {filteredSupplierPayments.map((sp) => (
                    <tr key={sp.id} className="hover:bg-[#FAF8F4]">
                      <td className="py-3 px-4 whitespace-nowrap text-[#6C665E]">
                        {formatDateID(sp.paymentDate)}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-[#181715] whitespace-nowrap">
                        {sp.voucherNumber}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-mono font-semibold text-[#2C553A]">{sp.invoiceNumber}</p>
                        <p className="text-xs text-[#6C665E]">{sp.supplierName}</p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <Badge color="blue">{sp.paymentMethod}</Badge>
                      </td>
                      <td className="py-3 px-4 text-[#47423B] whitespace-nowrap">{sp.pic}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-[#9E2A2B] tabular-nums whitespace-nowrap">
                        - {formatRupiah(sp.amount)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <ActionButtons
                          onView={() => setViewPay(sp)}
                          onEdit={() => openEditSupplierPay(sp)}
                          onDelete={() => setDeletePayTarget(sp)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal Form Belanja Stok */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={
          editing ? `Edit Belanja Stok — ${editing.invoiceNumber}` : 'Input Belanja Stok Gudang'
        }
        subtitle="Barang masuk otomatis dicatat ke stok gudang (FIFO). Pilih lunas langsung atau tempo utang supplier."
        size="2xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-xl border border-[#DCD5C9] text-[#47423B] hover:bg-[#ECE7DE] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              form="purchase-form"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold rounded-xl bg-[#181715] text-white hover:bg-[#2F2C28] cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Belanja Stok'}
            </button>
          </>
        }
      >
        <form id="purchase-form" onSubmit={handleSavePurchase} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 bg-[#F9F7F3] p-4 rounded-xl border border-[#E2DCD2]">
            <div>
              <label className="flex items-center justify-between text-xs font-semibold text-[#6C665E] mb-1">
                <span>No. Nota / Faktur Beli *</span>
                <span className="px-1.5 py-0.5 rounded-full bg-[#E8F0EA] text-[#234B31] text-[9px] font-bold">
                  AUTO
                </span>
              </label>
              <input
                required
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border font-semibold field-auto"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                Tanggal Belanja *
              </label>
              <input
                type="date"
                required
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9] bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                Nama Supplier / Lapak *
              </label>
              <SearchableSelect
                options={supplierSelectOptions}
                value={supplierName}
                onChange={(val) => {
                  setSupplierName(val);
                  const found = (db.suppliers || []).find((s) => s.name === val);
                  setSupplierAddress(found?.address || '');
                }}
                placeholder="Pilih supplier..."
                searchPlaceholder="Ketik nama supplier atau alamat..."
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                Payment Method *
              </label>
              <SearchableSelect
                searchable={false}
                options={allMethodOptions}
                value={paymentMethod}
                onChange={handleMethodChange}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                PIC Input *
              </label>
              <SearchableSelect
                searchable={false}
                options={picFormOptions}
                value={pic}
                onChange={setPic}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                Jatuh Tempo (Jika Utang)
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9] bg-white"
              />
            </div>
            {!editing && !isCredit && (
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#234B31] bg-[#E8F0EA] border border-[#CBE0D1] px-3 py-2 rounded-xl cursor-pointer">
                  <input
                    type="checkbox"
                    checked={payImmediately}
                    onChange={(e) => setPayImmediately(e.target.checked)}
                    className="rounded"
                  />
                  Langsung catat pembayaran LUNAS ke Supplier sekarang via {paymentMethod}
                </label>
              </div>
            )}
            {supplierAddress && (
              <div className="sm:col-span-2 lg:col-span-3 px-3.5 py-2.5 rounded-xl border field-auto text-xs flex items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-[#2C553A]">Alamat Supplier: </span>
                  {supplierAddress}
                </div>
                <span className="px-2 py-0.5 rounded-full bg-white/80 border border-[#BFD7C6] text-[#234B31] text-[10px] font-bold shrink-0">
                  AUTO
                </span>
              </div>
            )}
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">Catatan</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Keterangan belanja / termin tempo..."
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9] bg-white"
              />
            </div>
          </div>

          {/* Line items */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-[#181715]">Rincian Sayur & Buah Dibeli</h4>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setLines((prev) => [...prev, makeLine('Sayur')])}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-xl bg-[#E8F0EA] text-[#234B31] border border-[#CBE0D1] hover:bg-[#dce9df] cursor-pointer"
                >
                  <Leaf className="w-3.5 h-3.5" /> + Sayur
                </button>
                <button
                  type="button"
                  onClick={() => setLines((prev) => [...prev, makeLine('Buah')])}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-xl bg-[#FBF0E6] text-[#9A4D1A] border border-[#F0D5BC] hover:bg-[#f6e3d0] cursor-pointer"
                >
                  <Apple className="w-3.5 h-3.5" /> + Buah
                </button>
              </div>
            </div>

            <div className="border border-[#E2DCD2] rounded-xl overflow-visible">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F9F7F3] border-b border-[#E2DCD2] text-[11px] uppercase text-[#6C665E]">
                    <th className="py-2.5 px-2.5 text-left w-28">Kategori</th>
                    <th className="py-2.5 px-2.5 text-left min-w-[230px]">Nama Barang (Cari Cepat)</th>
                    <th className="py-2.5 px-2.5 text-right w-24">Qty Masuk</th>
                    <th className="py-2.5 px-2.5 text-center w-24">Satuan</th>
                    <th className="py-2.5 px-2.5 text-right w-40">Harga Beli (HPP)</th>
                    <th className="py-2.5 px-2.5 text-right w-36">Subtotal</th>
                    <th className="py-2.5 px-2 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE7DE]">
                  {lines.map((line, idx) => {
                    const sub = (Number(line.qty) || 0) * (Number(line.buyPrice) || 0);
                    return (
                      <tr key={line.id}>
                        <td className="p-2">
                          <SearchableSelect
                            compact
                            searchable={false}
                            options={categoryOptions}
                            value={line.category}
                            onChange={(val) =>
                              updateLine(idx, { category: val as ProductCategory })
                            }
                          />
                        </td>
                        <td className="p-2">
                          <SearchableSelect
                            compact
                            options={productOptionsByCat[line.category]}
                            value={line.productId}
                            onChange={(val) => updateLine(idx, { productId: val })}
                            placeholder={`Pilih ${line.category}...`}
                            searchPlaceholder={`Ketik nama ${line.category.toLowerCase()}...`}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min={0.1}
                            step="any"
                            value={line.qty}
                            onChange={(e) =>
                              updateLine(idx, { qty: parseFloat(e.target.value) || 0 })
                            }
                            className="w-full px-2.5 py-1.5 text-xs font-mono text-right rounded-xl border border-[#DCD5C9] bg-white tabular-nums font-semibold"
                          />
                        </td>
                        <td className="p-2 text-center">
                          <span className="inline-block px-2.5 py-1.5 rounded-xl border field-auto text-xs font-bold">
                            {line.unit}
                          </span>
                        </td>
                        <td className="p-2">
                          <CurrencyInput
                            compact
                            autoFilled
                            value={line.buyPrice}
                            onChange={(val) => updateLine(idx, { buyPrice: val })}
                          />
                        </td>
                        <td className="p-2 text-right font-mono font-bold tabular-nums whitespace-nowrap text-xs">
                          {formatRupiah(sub)}
                        </td>
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            disabled={lines.length <= 1}
                            onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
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

            <div className="flex items-center justify-between bg-[#181715] text-white rounded-2xl px-6 py-4">
              <div>
                <p className="text-[11px] text-[#A8A298] uppercase">Total Pembelanjaan Stok</p>
                <p className="text-xs text-[#D4CEC3] mt-0.5">
                  {!isCredit && payImmediately && !editing
                    ? `Masuk Stok Gudang (FIFO) + langsung lunas via ${paymentMethod}`
                    : 'Masuk Stok Gudang (FIFO) + dicatat sebagai Utang Supplier'}
                </p>
              </div>
              <p className="text-2xl font-mono font-bold text-[#A3D9B1] tabular-nums">
                {formatRupiah(totalPurchaseForm)}
              </p>
            </div>
          </div>
        </form>
      </Modal>

      {/* Modal Bayar Utang Supplier — Nominal Default 0 & Tidak Boleh Melebihi Sisa */}
      <Modal
        open={payFormOpen}
        onClose={() => setPayFormOpen(false)}
        title={
          editingPay
            ? `Edit Pembayaran Supplier — ${editingPay.voucherNumber}`
            : 'Bayar Belanja / Utang ke Supplier'
        }
        subtitle="Ketik nominal pembayaran (mulai dari Rp 0). Nominal tidak dapat melebihi sisa utang nota."
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPayFormOpen(false)}
              className="px-4 py-2 text-sm rounded-xl border border-[#DCD5C9] text-[#47423B] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              form="supplier-pay-form"
              disabled={savingPay || isSupplierOverLimit || spAmount <= 0}
              className="px-5 py-2 text-sm font-semibold rounded-xl bg-[#181715] text-white hover:bg-[#2F2C28] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {savingPay ? 'Menyimpan...' : 'Simpan Pembayaran Supplier'}
            </button>
          </>
        }
      >
        <form id="supplier-pay-form" onSubmit={handleSaveSupplierPay} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#6C665E] mb-1">
              Pilih Nota Belanja Supplier *
            </label>
            <SearchableSelect
              options={purchaseSelectOptions}
              value={spPurchaseId}
              onChange={(val) => {
                setSpPurchaseId(val);
                if (!editingPay) setSpAmount(0);
              }}
              placeholder="Pilih nota belanja..."
              searchPlaceholder="Ketik nomor nota atau nama supplier..."
            />
          </div>

          {selectedPurchaseForPay && (
            <div className="grid grid-cols-3 gap-2 bg-[#F9F7F3] border border-[#E2DCD2] rounded-xl p-3 text-xs">
              <div>
                <p className="text-[#6C665E]">Total Nota</p>
                <p className="font-mono font-bold tabular-nums mt-0.5">
                  {formatRupiah(selectedPurchaseForPay.purchase.totalAmount)}
                </p>
              </div>
              <div>
                <p className="text-[#6C665E]">Sudah Dibayar</p>
                <p className="font-mono font-bold text-[#2C553A] tabular-nums mt-0.5">
                  {formatRupiah(selectedPurchaseForPay.paidAmount)}
                </p>
              </div>
              <div>
                <p className="text-[#6C665E]">Sisa Utang</p>
                <p className="font-mono font-bold text-[#9E2A2B] tabular-nums mt-0.5">
                  {formatRupiah(maxAllowedSupplierPay)}
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="flex items-center justify-between text-xs font-semibold text-[#6C665E] mb-1">
                <span>No. Bukti Bayar *</span>
                <span className="px-1.5 py-0.5 rounded-full bg-[#E8F0EA] text-[#234B31] text-[9px] font-bold">
                  AUTO
                </span>
              </label>
              <input
                required
                value={spVoucher}
                onChange={(e) => setSpVoucher(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border font-semibold field-auto"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                Tanggal Bayar *
              </label>
              <input
                type="date"
                required
                value={spDate}
                onChange={(e) => setSpDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-[#6C665E]">
                Nominal Dibayar (Rp) *
              </label>
              {maxAllowedSupplierPay > 0 && (
                <button
                  type="button"
                  onClick={() => setSpAmount(maxAllowedSupplierPay)}
                  className="text-[11px] font-semibold text-[#2C553A] hover:underline cursor-pointer"
                >
                  Isi Lunas ({formatRupiah(maxAllowedSupplierPay)})
                </button>
              )}
            </div>
            <CurrencyInput
              required
              value={spAmount}
              onChange={setSpAmount}
              max={maxAllowedSupplierPay}
              error={isSupplierOverLimit}
            />
            {isSupplierOverLimit ? (
              <div className="mt-2 p-2.5 rounded-xl bg-[#FCECEC] border border-[#F2C9C9] text-[#9E2A2B] text-xs flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Nominal tidak boleh melebihi sisa utang ({formatRupiah(maxAllowedSupplierPay)})!
              </div>
            ) : (
              selectedPurchaseForPay && (
                <div className="mt-2 flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#181715] text-white text-xs">
                  <span className="text-[#D4CEC3]">Sisa Utang Setelah Pembayaran Ini:</span>
                  <span className="font-mono font-bold text-sm text-[#A3D9B1] tabular-nums">
                    {remainingDebtAfterPay === 0 && spAmount > 0
                      ? 'Rp 0 (LUNAS)'
                      : formatRupiah(remainingDebtAfterPay)}
                  </span>
                </div>
              )
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                Payment Method *
              </label>
              <SearchableSelect
                searchable={false}
                options={nonCreditMethodOptions}
                value={spMethod}
                onChange={setSpMethod}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                PIC Input *
              </label>
              <SearchableSelect
                searchable={false}
                options={picFormOptions}
                value={spPic}
                onChange={setSpPic}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                No. Referensi Transfer
              </label>
              <input
                value={spRefNo}
                onChange={(e) => setSpRefNo(e.target.value)}
                placeholder="Misal: BCA-OUT-9921"
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">Catatan</label>
              <input
                value={spNotes}
                onChange={(e) => setSpNotes(e.target.value)}
                placeholder="Misal: Cicilan termin 1 / Pelunasan"
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
              />
            </div>
          </div>
        </form>
      </Modal>

      {/* Modal Detail Belanja */}
      <Modal
        open={!!viewSummary}
        onClose={() => setViewSummary(null)}
        title={`Detail Belanja Stok — ${viewSummary?.purchase.invoiceNumber || ''}`}
        subtitle={
          viewSummary
            ? `${viewSummary.purchase.supplierName} • ${formatDateID(viewSummary.purchase.purchaseDate)}`
            : ''
        }
        size="xl"
        footer={
          viewSummary && (
            <>
              {viewSummary.remainingDebt > 0 && (
                <button
                  onClick={() => {
                    const id = viewSummary.purchase.id;
                    setViewSummary(null);
                    openCreateSupplierPay(id);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl bg-[#2C553A] text-white hover:bg-[#21422C] cursor-pointer"
                >
                  <CreditCard className="w-4 h-4" /> Bayar Sisa Utang
                </button>
              )}
              <button
                onClick={() => setViewSummary(null)}
                className="px-4 py-2 text-sm rounded-xl border border-[#DCD5C9] text-[#47423B] cursor-pointer"
              >
                Tutup
              </button>
            </>
          )
        }
      >
        {viewSummary && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-[#F9F7F3] p-3 rounded-xl border border-[#E2DCD2]">
                <p className="text-[#6C665E]">Total Belanja</p>
                <p className="font-mono font-bold text-[#181715] mt-0.5 tabular-nums">
                  {formatRupiah(viewSummary.purchase.totalAmount)}
                </p>
              </div>
              <div className="bg-[#E8F0EA] p-3 rounded-xl border border-[#CBE0D1]">
                <p className="text-[#234B31]">Sudah Dibayar</p>
                <p className="font-mono font-bold text-[#234B31] mt-0.5 tabular-nums">
                  {formatRupiah(viewSummary.paidAmount)}
                </p>
              </div>
              <div className="bg-[#FCECEC] p-3 rounded-xl border border-[#F2C9C9]">
                <p className="text-[#9E2A2B]">Sisa Utang</p>
                <p className="font-mono font-bold text-[#9E2A2B] mt-0.5 tabular-nums">
                  {formatRupiah(viewSummary.remainingDebt)}
                </p>
              </div>
              <div className="bg-[#F9F7F3] p-3 rounded-xl border border-[#E2DCD2]">
                <p className="text-[#6C665E]">PIC Input</p>
                <p className="font-bold text-[#181715] mt-0.5">{viewSummary.purchase.pic}</p>
              </div>
            </div>

            <div className="border border-[#E2DCD2] rounded-xl overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F9F7F3] border-b border-[#E2DCD2] text-[11px] uppercase text-[#6C665E]">
                    <th className="py-2.5 px-3 text-left">Barang</th>
                    <th className="py-2.5 px-3 text-left">Kategori</th>
                    <th className="py-2.5 px-3 text-right">Qty</th>
                    <th className="py-2.5 px-3 text-center">Satuan</th>
                    <th className="py-2.5 px-3 text-right">Harga Beli</th>
                    <th className="py-2.5 px-3 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE7DE]">
                  {viewSummary.purchase.items.map((i) => (
                    <tr key={i.id}>
                      <td className="py-2.5 px-3 font-semibold">{i.productName}</td>
                      <td className="py-2.5 px-3">
                        <Badge color={i.category === 'Sayur' ? 'emerald' : 'orange'}>
                          {i.category}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatNumber(i.qty)}
                      </td>
                      <td className="py-2.5 px-3 text-center">{i.unit}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatRupiah(i.buyPrice)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">
                        {formatRupiah(i.subtotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {viewSummary.payments.length > 0 && (
              <div>
                <h4 className="text-xs font-bold uppercase text-[#6C665E] mb-2">
                  Riwayat Pembayaran Nota Ini
                </h4>
                <div className="space-y-1.5">
                  {viewSummary.payments.map((sp) => (
                    <div
                      key={sp.id}
                      className="flex justify-between items-center text-xs bg-[#F9F7F3] px-3 py-2 rounded-xl border border-[#E2DCD2]"
                    >
                      <span>
                        <strong className="font-mono">{sp.voucherNumber}</strong> •{' '}
                        {formatDateID(sp.paymentDate)} • {sp.paymentMethod} ({sp.pic})
                      </span>
                      <span className="font-mono font-bold text-[#2C553A] tabular-nums">
                        {formatRupiah(sp.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Modal Detail Bayar Supplier */}
      <Modal
        open={!!viewPay}
        onClose={() => setViewPay(null)}
        title={`Detail Pembayaran Supplier — ${viewPay?.voucherNumber || ''}`}
        size="sm"
      >
        {viewPay && (
          <div className="space-y-3 text-sm">
            <div className="bg-[#FCECEC] border border-[#F2C9C9] rounded-xl p-4 text-center">
              <p className="text-xs text-[#9E2A2B] font-semibold uppercase">Nominal Dibayar</p>
              <p className="text-2xl font-mono font-bold text-[#9E2A2B] tabular-nums mt-1">
                {formatRupiah(viewPay.amount)}
              </p>
            </div>
            <div className="divide-y divide-[#ECE7DE] border border-[#E2DCD2] rounded-xl px-4">
              <div className="py-2.5 flex justify-between">
                <span className="text-[#6C665E]">No. Nota Beli</span>
                <span className="font-mono font-bold">{viewPay.invoiceNumber}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#6C665E]">Supplier</span>
                <span className="font-semibold text-right">{viewPay.supplierName}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#6C665E]">Tanggal Bayar</span>
                <span>{formatDateID(viewPay.paymentDate)}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#6C665E]">Payment Method</span>
                <Badge color="blue">{viewPay.paymentMethod}</Badge>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#6C665E]">PIC Input</span>
                <span className="font-semibold">{viewPay.pic}</span>
              </div>
              {viewPay.referenceNo && (
                <div className="py-2.5 flex justify-between">
                  <span className="text-[#6C665E]">Ref Transfer</span>
                  <span>{viewPay.referenceNo}</span>
                </div>
              )}
              {viewPay.notes && (
                <div className="py-2.5 flex justify-between gap-4">
                  <span className="text-[#6C665E]">Catatan</span>
                  <span className="text-right">{viewPay.notes}</span>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deletePurchaseTarget}
        message={`Hapus nota belanja ${deletePurchaseTarget?.invoiceNumber}? Layer stok gudang (FIFO) dan seluruh riwayat pembayaran supplier untuk nota ini juga akan dihapus.`}
        onCancel={() => setDeletePurchaseTarget(null)}
        onConfirm={async () => {
          if (deletePurchaseTarget) {
            await onDeletePurchase(deletePurchaseTarget.id);
            setDeletePurchaseTarget(null);
          }
        }}
      />

      <ConfirmDialog
        open={!!deletePayTarget}
        message={`Hapus pembayaran supplier ${deletePayTarget?.voucherNumber} (${formatRupiah(deletePayTarget?.amount || 0)})? Sisa utang supplier dan Arus Kas akan otomatis dihitung ulang.`}
        onCancel={() => setDeletePayTarget(null)}
        onConfirm={async () => {
          if (deletePayTarget) {
            await onDeleteSupplierPayment(deletePayTarget.id);
            setDeletePayTarget(null);
          }
        }}
      />
    </div>
  );
}
