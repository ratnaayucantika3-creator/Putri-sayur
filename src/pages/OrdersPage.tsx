import React, { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  FileText,
  CreditCard,
  Lock,
  Unlock,
  Leaf,
  Apple,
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
  OrderLineItem,
  OrderPaymentSummary,
  ProductCategory,
  SalesOrder,
} from '../../shared/types';
import {
  formatDateID,
  formatNumber,
  formatRupiah,
  generateId,
  generateInvoiceNumber,
  todayISO,
} from '../../shared/formatters';

interface EditableLine {
  id: string;
  category: ProductCategory;
  productId: string;
  unit: string;
  unitUnlocked: boolean;
  qty: number;
  catalogPrice: number;
}

export function OrdersPage({
  db,
  orderSummaries,
  onCreateOrder,
  onUpdateOrder,
  onDeleteOrder,
  onOpenInvoice,
  onQuickPay,
}: {
  db: DatabaseState;
  orderSummaries: OrderPaymentSummary[];
  onCreateOrder: (order: Partial<SalesOrder>) => Promise<void>;
  onUpdateOrder: (id: string, order: Partial<SalesOrder>) => Promise<void>;
  onDeleteOrder: (id: string) => Promise<void>;
  onOpenInvoice: (summary: OrderPaymentSummary) => void;
  onQuickPay: (summary: OrderPaymentSummary) => void;
}) {
  const [search, setSearch] = useState('');
  const [filterDept, setFilterDept] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterPic, setFilterPic] = useState('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<SalesOrder | null>(null);
  const [viewSummary, setViewSummary] = useState<OrderPaymentSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SalesOrder | null>(null);

  const [noPo, setNoPo] = useState('');
  const [noPr, setNoPr] = useState('');
  const [orderDate, setOrderDate] = useState(todayISO());
  const [customerName, setCustomerName] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [department, setDepartment] = useState('');
  const [pic, setPic] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<EditableLine[]>([]);
  const [saving, setSaving] = useState(false);

  const customerSelectOptions = useMemo<SelectOption[]>(
    () =>
      db.customers.map((c) => {
        const depts =
          c.departments && c.departments.length > 0
            ? c.departments
            : c.defaultDepartment
              ? [c.defaultDepartment]
              : [];
        return {
          value: c.name,
          label: c.name,
          badge: `${depts.length} Dept`,
          sublabel: c.address || 'Alamat belum diatur',
          searchText: `${c.name} ${c.address || ''} ${depts.join(' ')}`,
        };
      }),
    [db.customers]
  );

  // Departemen otomatis menyesuaikan Customer yang dipilih (alamat otomatis sama!)
  const availableDepartmentsForCustomer = useMemo(() => {
    const matched = db.customers.find((c) => c.name === customerName);
    const set = new Set<string>();
    if (matched) {
      if (matched.departments) matched.departments.forEach((d) => set.add(d));
      if (matched.defaultDepartment) set.add(matched.defaultDepartment);
    }
    if (set.size === 0) {
      db.departments.forEach((d) => set.add(d.name));
    }
    if (department && !set.has(department)) set.add(department);
    return Array.from(set);
  }, [db.customers, db.departments, customerName, department]);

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
        sublabel: `${p.code} • Katalog ${formatRupiah(p.catalogPrice)}/${p.unit}`,
        imageUrl: p.imageUrl,
        searchText: `${p.code} ${p.name} ${p.unit}`,
      })),
      Buah: productsByCategory.Buah.map((p) => ({
        value: p.id,
        label: p.name,
        badge: p.unit,
        sublabel: `${p.code} • Katalog ${formatRupiah(p.catalogPrice)}/${p.unit}`,
        imageUrl: p.imageUrl,
        searchText: `${p.code} ${p.name} ${p.unit}`,
      })),
    }),
    [productsByCategory]
  );

  const nextPrNumber = () => {
    const ym = todayISO().slice(0, 7).replace('-', '');
    const count = db.orders.length + 1;
    return `PR-${ym}-${String(count).padStart(3, '0')}`;
  };

  const previewInvoiceNumber = useMemo(() => {
    const maxSeq = db.orders.reduce((max, o, idx) => Math.max(max, o.invoiceSeq || idx + 1), 0);
    const seq = editingOrder?.invoiceSeq || maxSeq + 1;
    return generateInvoiceNumber(customerName || 'UMUM', seq, orderDate);
  }, [db.orders, editingOrder, customerName, orderDate]);

  const deptFilterOptions = useMemo<SelectOption[]>(
    () => [
      { value: 'ALL', label: 'Semua Departemen' },
      ...db.departments.map((d) => ({ value: d.name, label: d.name })),
    ],
    [db.departments]
  );

  const statusFilterOptions: SelectOption[] = [
    { value: 'ALL', label: 'Semua Status Bayar' },
    { value: 'BELUM_BAYAR', label: 'Belum Bayar' },
    { value: 'SEBAGIAN', label: 'Dibayar Sebagian' },
    { value: 'LUNAS', label: 'Lunas' },
  ];

  const picFilterOptions = useMemo<SelectOption[]>(
    () => [
      { value: 'ALL', label: 'Semua PIC' },
      ...db.pics.map((p) => ({ value: p.name, label: p.name, sublabel: p.role })),
    ],
    [db.pics]
  );

  const picFormOptions = useMemo<SelectOption[]>(
    () => db.pics.map((p) => ({ value: p.name, label: p.name, sublabel: p.role })),
    [db.pics]
  );

  const unitOptions = useMemo<SelectOption[]>(
    () => db.units.map((u) => ({ value: u.name, label: u.name, sublabel: u.description })),
    [db.units]
  );

  const categoryOptions: SelectOption[] = [
    { value: 'Sayur', label: 'Sayur' },
    { value: 'Buah', label: 'Buah' },
  ];

  const makeBlankLine = (category: ProductCategory = 'Sayur'): EditableLine => {
    const first = productsByCategory[category][0];
    return {
      id: generateId('oi'),
      category,
      productId: first?.id || '',
      unit: first?.unit || 'Kg',
      unitUnlocked: false,
      qty: 1,
      catalogPrice: first?.catalogPrice || 0,
    };
  };

  const openCreateModal = () => {
    setEditingOrder(null);
    setNoPo('');
    setNoPr(nextPrNumber());
    setOrderDate(todayISO());
    const defaultCust = db.customers[0];
    setCustomerName(defaultCust?.name || '');
    setCustomerAddress(defaultCust?.address || '');
    const firstDept =
      (defaultCust?.departments && defaultCust.departments[0]) ||
      defaultCust?.defaultDepartment ||
      db.departments[0]?.name ||
      '';
    setDepartment(firstDept);
    setPic(db.pics[0]?.name || '');
    setNotes('');
    setLines([makeBlankLine('Sayur')]);
    setFormOpen(true);
  };

  const openEditModal = (order: SalesOrder) => {
    setEditingOrder(order);
    setNoPo(order.noPo);
    setNoPr(order.noPr);
    setOrderDate(order.orderDate);
    setCustomerName(order.customerName);
    const matched = db.customers.find((c) => c.name === order.customerName);
    setCustomerAddress(order.customerAddress || matched?.address || '');
    setDepartment(order.department);
    setPic(order.pic);
    setNotes(order.notes || '');
    setLines(
      order.items.map((item) => ({
        id: item.id,
        category: item.category,
        productId: item.productId,
        unit: item.unit,
        unitUnlocked: false,
        qty: item.qty,
        catalogPrice: item.catalogPrice,
      }))
    );
    setFormOpen(true);
  };

  const handleCustomerSelect = (name: string) => {
    setCustomerName(name);
    const matched = db.customers.find((c) => c.name === name);
    if (matched) {
      setCustomerAddress(matched.address || '');
      const depts =
        matched.departments && matched.departments.length > 0
          ? matched.departments
          : matched.defaultDepartment
            ? [matched.defaultDepartment]
            : [];
      if (depts.length > 0) setDepartment(depts[0]);
    } else {
      setCustomerAddress('');
    }
  };

  const updateLine = (idx: number, patch: Partial<EditableLine>) => {
    setLines((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };

        if (patch.category && patch.category !== row.category) {
          const first = productsByCategory[patch.category][0];
          next.productId = first?.id || '';
          next.unit = first?.unit || 'Kg';
          next.catalogPrice = first?.catalogPrice || 0;
          next.unitUnlocked = false;
        }

        if (patch.productId && patch.productId !== row.productId) {
          const prod = db.products.find((p) => p.id === patch.productId);
          if (prod) {
            next.unit = prod.unit;
            next.catalogPrice = prod.catalogPrice;
            next.category = prod.category;
            next.unitUnlocked = false;
          }
        }
        return next;
      })
    );
  };

  const grandTotal = useMemo(
    () => lines.reduce((sum, l) => sum + (Number(l.qty) || 0) * (Number(l.catalogPrice) || 0), 0),
    [lines]
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noPo.trim() || !noPr.trim() || !customerName.trim() || !department.trim() || !pic.trim()) {
      alert('Mohon lengkapi No. PO, No. PR, Nama Pemesan, Departemen, dan PIC.');
      return;
    }
    const validItems: OrderLineItem[] = lines
      .filter((l) => l.productId && l.qty > 0)
      .map((l) => {
        const prod = db.products.find((p) => p.id === l.productId);
        const price = Number(l.catalogPrice) || 0;
        const qty = Number(l.qty) || 0;
        return {
          id: l.id,
          productId: l.productId,
          productName: prod?.name || 'Barang',
          category: prod?.category || l.category,
          unit: l.unit || prod?.unit || 'Kg',
          qty,
          catalogPrice: price,
          subtotal: price * qty,
        };
      });

    if (validItems.length === 0) {
      alert('Tambahkan minimal 1 rincian barang sayur atau buah dengan Qty > 0.');
      return;
    }

    setSaving(true);
    try {
      const payload: Partial<SalesOrder> = {
        noPo: noPo.trim(),
        noPr: noPr.trim(),
        orderDate,
        customerName: customerName.trim(),
        customerAddress: customerAddress.trim() || undefined,
        department: department.trim(),
        pic: pic.trim(),
        items: validItems,
        totalAmount: validItems.reduce((s, i) => s + i.subtotal, 0),
        notes: notes.trim(),
      };
      if (editingOrder) {
        await onUpdateOrder(editingOrder.id, payload);
      } else {
        await onCreateOrder(payload);
      }
      setFormOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    return orderSummaries.filter((s) => {
      const q = search.toLowerCase().trim();
      if (q) {
        const match =
          s.order.noPo.toLowerCase().includes(q) ||
          s.order.noPr.toLowerCase().includes(q) ||
          s.order.customerName.toLowerCase().includes(q) ||
          s.order.department.toLowerCase().includes(q) ||
          s.order.items.some((i) => i.productName.toLowerCase().includes(q));
        if (!match) return false;
      }
      if (filterDept !== 'ALL' && s.order.department !== filterDept) return false;
      if (filterStatus !== 'ALL' && s.status !== filterStatus) return false;
      if (filterPic !== 'ALL' && s.order.pic !== filterPic) return false;
      return true;
    });
  }, [orderSummaries, search, filterDept, filterStatus, filterPic]);

  const totalFilteredValue = filtered.reduce((s, o) => s + o.order.totalAmount, 0);
  const totalFilteredRemaining = filtered.reduce((s, o) => s + o.remainingAmount, 0);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Pesanan Customer (PO & PR)"
        subtitle="Catat order sayur & buah per No. PO / No. PR. Pilih barang cepat lewat pencarian — satuan & harga otomatis mengikuti katalog."
        actions={
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl bg-[#181715] text-white hover:bg-[#2F2C28] transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Buat Pesanan Baru
          </button>
        }
      />

      {/* Filter Bar — Semua Dropdown Custom Rounded */}
      <div className="bg-white rounded-2xl border border-[#E2DCD2] p-4 flex flex-wrap items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Cari No. PO, No. PR, No. Invoice, customer, atau nama barang..."
          className="flex-1 min-w-[240px]"
        />
        <SearchableSelect
          searchable={false}
          options={deptFilterOptions}
          value={filterDept}
          onChange={setFilterDept}
          className="w-48"
        />
        <SearchableSelect
          searchable={false}
          options={statusFilterOptions}
          value={filterStatus}
          onChange={setFilterStatus}
          className="w-44"
        />
        <SearchableSelect
          searchable={false}
          options={picFilterOptions}
          value={filterPic}
          onChange={setFilterPic}
          className="w-44"
        />
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-xl border border-[#E2DCD2] px-4 py-3 flex justify-between items-center">
          <span className="text-xs font-medium text-[#6C665E]">Jumlah Pesanan</span>
          <span className="text-base font-bold text-[#181715]">{filtered.length} Order</span>
        </div>
        <div className="bg-white rounded-xl border border-[#E2DCD2] px-4 py-3 flex justify-between items-center">
          <span className="text-xs font-medium text-[#6C665E]">Total Nilai Pesanan</span>
          <span className="text-base font-mono font-bold text-[#2C553A] tabular-nums">
            {formatRupiah(totalFilteredValue)}
          </span>
        </div>
        <div className="bg-white rounded-xl border border-[#E2DCD2] px-4 py-3 flex justify-between items-center">
          <span className="text-xs font-medium text-[#6C665E]">Sisa Belum Dibayar</span>
          <span className="text-base font-mono font-bold text-[#9A4D1A] tabular-nums">
            {formatRupiah(totalFilteredRemaining)}
          </span>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-[#E2DCD2] overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState
            title="Belum ada pesanan ditemukan"
            description="Buat pesanan baru atau ubah kata kunci pencarian Anda."
            action={
              <button
                onClick={openCreateModal}
                className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#181715] text-white hover:bg-[#2F2C28] cursor-pointer"
              >
                + Buat Pesanan Pertama
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F9F7F3] border-b border-[#E2DCD2] text-[11px] uppercase tracking-wider text-[#6C665E]">
                  <th className="py-3 px-4 text-left">Tanggal</th>
                  <th className="py-3 px-4 text-left">No. PR / No. PO</th>
                  <th className="py-3 px-4 text-left">Pemesan & Departemen</th>
                  <th className="py-3 px-4 text-center">Item</th>
                  <th className="py-3 px-4 text-left">PIC</th>
                  <th className="py-3 px-4 text-right">Total Tagihan</th>
                  <th className="py-3 px-4 text-right">Sisa Bayar</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE7DE]">
                {filtered.map((s) => (
                  <tr key={s.order.id} className="hover:bg-[#FAF8F4] transition">
                    <td className="py-3 px-4 whitespace-nowrap text-[#6C665E]">
                      {formatDateID(s.order.orderDate)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-mono font-bold text-[#2C553A]">{s.order.noPr}</p>
                      <p className="font-mono text-[11px] text-[#181715]">
                        {s.order.invoiceNumber ||
                          generateInvoiceNumber(
                            s.order.customerName,
                            s.order.invoiceSeq || 1,
                            s.order.orderDate
                          )}
                      </p>
                      <p className="font-mono text-[10px] text-[#8A8379]">{s.order.noPo}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#181715]">{s.order.customerName}</p>
                      <p className="text-xs text-[#6C665E]">{s.order.department}</p>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <Badge color="slate">{s.order.items.length} jenis</Badge>
                    </td>
                    <td className="py-3 px-4 text-[#47423B] whitespace-nowrap">{s.order.pic}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-[#181715] tabular-nums whitespace-nowrap">
                      {formatRupiah(s.order.totalAmount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                      <span
                        className={
                          s.remainingAmount === 0 ? 'text-[#2C553A]' : 'text-[#9A4D1A]'
                        }
                      >
                        {formatRupiah(s.remainingAmount)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      {s.status === 'LUNAS' && <Badge color="emerald">Lunas</Badge>}
                      {s.status === 'SEBAGIAN' && <Badge color="amber">Sebagian</Badge>}
                      {s.status === 'BELUM_BAYAR' && <Badge color="rose">Belum Bayar</Badge>}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <ActionButtons
                        onView={() => setViewSummary(s)}
                        onEdit={() => openEditModal(s.order)}
                        onDelete={() => setDeleteTarget(s.order)}
                        extra={
                          <>
                            <button
                              onClick={() => onOpenInvoice(s)}
                              className="p-1.5 rounded-lg text-[#6C665E] hover:text-[#181715] hover:bg-[#ECE7DE] transition cursor-pointer"
                              title="Cetak Invoice"
                            >
                              <FileText className="w-4 h-4" />
                            </button>
                            {s.remainingAmount > 0 && (
                              <button
                                onClick={() => onQuickPay(s)}
                                className="p-1.5 rounded-lg text-[#6C665E] hover:text-[#2C553A] hover:bg-[#E8F0EA] transition cursor-pointer"
                                title="Bayar No. PR ini"
                              >
                                <CreditCard className="w-4 h-4" />
                              </button>
                            )}
                          </>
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

      {/* Modal Create / Edit Pesanan */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingOrder ? `Edit Pesanan — ${editingOrder.noPr}` : 'Buat Pesanan Customer Baru'}
        subtitle="Cari nama sayur atau buah di dropdown — satuan & harga otomatis mengikuti katalog."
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
              form="order-form"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold rounded-xl bg-[#181715] text-white hover:bg-[#2F2C28] disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Menyimpan...' : editingOrder ? 'Simpan Perubahan' : 'Simpan Pesanan'}
            </button>
          </>
        }
      >
        <form id="order-form" onSubmit={handleSave} className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 bg-[#F9F7F3] p-4 rounded-2xl border border-[#E2DCD2]">
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                No. PO (Purchase Order) *
              </label>
              <input
                required
                value={noPo}
                onChange={(e) => setNoPo(e.target.value)}
                placeholder="Contoh: PO-HSP-2026-099"
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[#DCD5C9] bg-white"
              />
            </div>
            <div>
              <label className="flex items-center justify-between text-xs font-semibold text-[#6C665E] mb-1">
                <span>No. PR (Acuan Pembayaran) *</span>
                <span className="px-1.5 py-0.5 rounded-full bg-[#E8F0EA] text-[#234B31] text-[9px] font-bold">
                  AUTO
                </span>
              </label>
              <input
                required
                value={noPr}
                onChange={(e) => setNoPr(e.target.value)}
                placeholder="Contoh: PR-202612-005"
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border font-semibold field-auto"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                Tanggal Pesan *
              </label>
              <input
                type="date"
                required
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9] bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                Nama Pemesan / Customer *
              </label>
              <SearchableSelect
                options={customerSelectOptions}
                value={customerName}
                onChange={handleCustomerSelect}
                placeholder="Pilih customer..."
                searchPlaceholder="Ketik nama customer..."
              />
            </div>
            <div>
              <label className="flex items-center justify-between text-xs font-semibold text-[#6C665E] mb-1">
                <span>Departemen (Sesuai Customer) *</span>
                <span className="px-1.5 py-0.5 rounded-full bg-[#E8F0EA] text-[#234B31] text-[9px] font-bold">
                  AUTO
                </span>
              </label>
              <SearchableSelect
                autoFilled={!!department}
                searchable={availableDepartmentsForCustomer.length > 5}
                options={availableDepartmentsForCustomer.map((dName) => ({
                  value: dName,
                  label: dName,
                }))}
                value={department}
                onChange={setDepartment}
                placeholder="Pilih departemen..."
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                PIC (Person In Charge) *
              </label>
              <SearchableSelect
                searchable={false}
                options={picFormOptions}
                value={pic}
                onChange={setPic}
                placeholder="Pilih PIC..."
              />
            </div>

            {/* Preview Nomor Invoice & Alamat Otomatis (Warna Pembeda Sage) */}
            <div className="sm:col-span-2 lg:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="px-3.5 py-2.5 rounded-xl border field-auto text-xs flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#2C553A] block">
                    No. Invoice Otomatis (Format SYR)
                  </span>
                  <span className="font-mono font-bold text-sm text-[#1B4229]">
                    {previewInvoiceNumber}
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-white/80 border border-[#BFD7C6] text-[#234B31] text-[10px] font-bold">
                  AUTO
                </span>
              </div>
              <div className="px-3.5 py-2.5 rounded-xl border field-auto text-xs flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#2C553A] block">
                    Alamat Customer (Otomatis)
                  </span>
                  <span className="font-medium text-[#1B4229] truncate block">
                    {customerAddress || 'Belum ada alamat di Master Customer'}
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-white/80 border border-[#BFD7C6] text-[#234B31] text-[10px] font-bold shrink-0">
                  AUTO
                </span>
              </div>
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                Catatan Pengiriman (Opsional)
              </label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Misal: Kirim jam 06.00 pagi ke loading dock..."
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9] bg-white"
              />
            </div>
          </div>

          {/* Rincian Barang */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-[#181715]">
                  Rincian Barang Dipesan (Sayur & Buah)
                </h4>
                <p className="text-xs text-[#6C665E]">
                  Klik dropdown nama barang untuk mencari cepat — satuan & harga otomatis terisi.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLines((prev) => [...prev, makeBlankLine('Sayur')])}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-[#E8F0EA] text-[#234B31] border border-[#CBE0D1] hover:bg-[#dce9df] cursor-pointer"
                >
                  <Leaf className="w-3.5 h-3.5" /> + Tambah Sayur
                </button>
                <button
                  type="button"
                  onClick={() => setLines((prev) => [...prev, makeBlankLine('Buah')])}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-[#FBF0E6] text-[#9A4D1A] border border-[#F0D5BC] hover:bg-[#f6e3d0] cursor-pointer"
                >
                  <Apple className="w-3.5 h-3.5" /> + Tambah Buah
                </button>
              </div>
            </div>

            <div className="border border-[#E2DCD2] rounded-xl overflow-visible">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F9F7F3] border-b border-[#E2DCD2] text-[11px] uppercase text-[#6C665E]">
                    <th className="py-2.5 px-2.5 text-left w-28">Kategori</th>
                    <th className="py-2.5 px-2.5 text-left min-w-[240px]">Nama Barang (Cari Cepat)</th>
                    <th className="py-2.5 px-2.5 text-right w-24">Qty</th>
                    <th className="py-2.5 px-2.5 text-left w-32">Satuan</th>
                    <th className="py-2.5 px-2.5 text-right w-40">Harga Katalog</th>
                    <th className="py-2.5 px-2.5 text-right w-36">Subtotal</th>
                    <th className="py-2.5 px-2 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE7DE]">
                  {lines.map((line, idx) => {
                    const subtotal = (Number(line.qty) || 0) * (Number(line.catalogPrice) || 0);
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
                        <td className="p-2">
                          <div className="flex items-center gap-1">
                            {line.unitUnlocked ? (
                              <SearchableSelect
                                compact
                                options={unitOptions}
                                value={line.unit}
                                onChange={(val) => updateLine(idx, { unit: val })}
                                className="flex-1"
                              />
                            ) : (
                              <div className="flex-1 px-2 py-1.5 text-xs font-bold rounded-xl border field-auto text-center">
                                {line.unit}
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                updateLine(idx, { unitUnlocked: !line.unitUnlocked })
                              }
                              className="p-1.5 rounded-lg text-[#8A8379] hover:text-[#181715] hover:bg-[#ECE7DE] cursor-pointer"
                              title={
                                line.unitUnlocked
                                  ? 'Kunci satuan katalog'
                                  : 'Ubah satuan manual'
                              }
                            >
                              {line.unitUnlocked ? (
                                <Unlock className="w-3.5 h-3.5 text-[#9A4D1A]" />
                              ) : (
                                <Lock className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </td>
                        <td className="p-2">
                          <CurrencyInput
                            compact
                            autoFilled
                            value={line.catalogPrice}
                            onChange={(val) => updateLine(idx, { catalogPrice: val })}
                          />
                        </td>
                        <td className="p-2 text-right font-mono font-bold text-[#181715] tabular-nums whitespace-nowrap text-xs">
                          {formatRupiah(subtotal)}
                        </td>
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            disabled={lines.length <= 1}
                            onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1.5 rounded-lg text-[#8A8379] hover:text-[#9E2A2B] hover:bg-[#FCECEC] disabled:opacity-30 cursor-pointer"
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

            {/* Total di Paling Bawah */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#181715] text-white rounded-2xl px-6 py-4">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#A8A298]">
                  Total Keseluruhan Pesanan (Harga Katalog × Qty)
                </p>
                <p className="text-xs text-[#D4CEC3] mt-0.5">
                  {lines.length} baris barang • PIC: {pic || '-'}
                </p>
              </div>
              <p className="text-2xl font-mono font-bold tabular-nums text-[#A3D9B1]">
                {formatRupiah(grandTotal)}
              </p>
            </div>
          </div>
        </form>
      </Modal>

      {/* Modal View Detail */}
      <Modal
        open={!!viewSummary}
        onClose={() => setViewSummary(null)}
        title={`Detail Pesanan — ${viewSummary?.order.noPr || ''}`}
        subtitle={`No. PO: ${viewSummary?.order.noPo || ''} • ${viewSummary?.order.customerName || ''}`}
        size="xl"
        footer={
          viewSummary && (
            <>
              <button
                onClick={() => {
                  const s = viewSummary;
                  setViewSummary(null);
                  onOpenInvoice(s);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl border border-[#DCD5C9] bg-[#F9F7F3] text-[#181715] hover:bg-[#ECE7DE] cursor-pointer"
              >
                <FileText className="w-4 h-4" /> Buka Invoice
              </button>
              {viewSummary.remainingAmount > 0 && (
                <button
                  onClick={() => {
                    const s = viewSummary;
                    setViewSummary(null);
                    onQuickPay(s);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl bg-[#2C553A] text-white hover:bg-[#21422C] cursor-pointer"
                >
                  <CreditCard className="w-4 h-4" /> Input Pembayaran
                </button>
              )}
              <button
                onClick={() => setViewSummary(null)}
                className="px-4 py-2 text-sm font-medium rounded-xl border border-[#DCD5C9] text-[#47423B] cursor-pointer"
              >
                Tutup
              </button>
            </>
          )
        }
      >
        {viewSummary && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-[#F9F7F3] p-3 rounded-xl border border-[#E2DCD2]">
                <p className="text-[#6C665E]">Tanggal Pesan</p>
                <p className="font-bold text-[#181715] mt-0.5">
                  {formatDateID(viewSummary.order.orderDate)}
                </p>
              </div>
              <div className="bg-[#F9F7F3] p-3 rounded-xl border border-[#E2DCD2]">
                <p className="text-[#6C665E]">Departemen</p>
                <p className="font-bold text-[#181715] mt-0.5">{viewSummary.order.department}</p>
              </div>
              <div className="bg-[#F9F7F3] p-3 rounded-xl border border-[#E2DCD2]">
                <p className="text-[#6C665E]">PIC Penanggung Jawab</p>
                <p className="font-bold text-[#181715] mt-0.5">{viewSummary.order.pic}</p>
              </div>
              <div className="bg-[#E8F0EA] p-3 rounded-xl border border-[#CBE0D1]">
                <p className="text-[#234B31]">Margin Kotor (FIFO)</p>
                <p className="font-mono font-bold text-[#234B31] mt-0.5 tabular-nums">
                  {formatRupiah(viewSummary.grossProfit)}
                </p>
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
                    <th className="py-2.5 px-3 text-right">Harga Katalog</th>
                    <th className="py-2.5 px-3 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE7DE]">
                  {viewSummary.order.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 px-3 font-semibold text-[#181715]">
                        {item.productName}
                      </td>
                      <td className="py-2.5 px-3">
                        <Badge color={item.category === 'Sayur' ? 'emerald' : 'orange'}>
                          {item.category}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatNumber(item.qty)}
                      </td>
                      <td className="py-2.5 px-3 text-center font-medium">{item.unit}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatRupiah(item.catalogPrice)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">
                        {formatRupiah(item.subtotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-[#181715] text-white">
                <p className="text-xs text-[#A8A298]">Total Tagihan</p>
                <p className="text-lg font-mono font-bold tabular-nums mt-0.5">
                  {formatRupiah(viewSummary.order.totalAmount)}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[#E8F0EA] border border-[#CBE0D1]">
                <p className="text-xs text-[#234B31]">Sudah Dibayar</p>
                <p className="text-lg font-mono font-bold text-[#234B31] tabular-nums mt-0.5">
                  {formatRupiah(viewSummary.paidAmount)}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[#FBF0E6] border border-[#F0D5BC]">
                <p className="text-xs text-[#9A4D1A]">Sisa Tagihan</p>
                <p className="text-lg font-mono font-bold text-[#9A4D1A] tabular-nums mt-0.5">
                  {formatRupiah(viewSummary.remainingAmount)}
                </p>
              </div>
            </div>

            {viewSummary.order.notes && (
              <p className="text-xs text-[#47423B] bg-[#F9F7F3] p-3 rounded-xl border border-[#E2DCD2]">
                <strong>Catatan:</strong> {viewSummary.order.notes}
              </p>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        message={`Hapus pesanan ${deleteTarget?.noPr} (${deleteTarget?.customerName})? Stok gudang (FIFO) akan otomatis dikembalikan dan riwayat pembayaran terkait No. PR ini juga akan dihapus.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeleteOrder(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
