import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  FileText,
  Receipt,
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
  OrderPaymentSummary,
  PaymentRecord,
} from '../../shared/types';
import { formatDateID, formatRupiah, generateInvoiceNumber, todayISO } from '../../shared/formatters';

export function PaymentsPage({
  viewMode,
  db,
  orderSummaries,
  preselectedOrderId,
  onClearPreselected,
  onCreatePayment,
  onUpdatePayment,
  onDeletePayment,
  onOpenInvoice,
  onOpenKwitansi,
}: {
  viewMode: 'tagihan' | 'riwayat';
  db: DatabaseState;
  orderSummaries: OrderPaymentSummary[];
  preselectedOrderId: string | null;
  onClearPreselected: () => void;
  onCreatePayment: (p: Partial<PaymentRecord>) => Promise<void>;
  onUpdatePayment: (id: string, p: Partial<PaymentRecord>) => Promise<void>;
  onDeletePayment: (id: string) => Promise<void>;
  onOpenInvoice: (summary: OrderPaymentSummary) => void;
  onOpenKwitansi: (payment: PaymentRecord, summary?: OrderPaymentSummary) => void;
}) {
  const [search, setSearch] = useState('');
  const [filterMethod, setFilterMethod] = useState('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState<PaymentRecord | null>(null);
  const [viewPayment, setViewPayment] = useState<PaymentRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PaymentRecord | null>(null);

  const [orderId, setOrderId] = useState('');
  const [receiptNumber, setReceiptNumber] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const [amount, setAmount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState('');
  const [pic, setPic] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const nonCreditMethods = useMemo(
    () => db.paymentMethods.filter((m) => m.type !== 'credit'),
    [db.paymentMethods]
  );

  const methodFilterOptions = useMemo<SelectOption[]>(
    () => [
      { value: 'ALL', label: 'Semua Metode Bayar' },
      ...nonCreditMethods.map((m) => ({ value: m.name, label: m.name })),
    ],
    [nonCreditMethods]
  );

  const methodFormOptions = useMemo<SelectOption[]>(
    () => nonCreditMethods.map((m) => ({ value: m.name, label: m.name, sublabel: m.accountInfo })),
    [nonCreditMethods]
  );

  const picFormOptions = useMemo<SelectOption[]>(
    () => db.pics.map((p) => ({ value: p.name, label: p.name, sublabel: p.role })),
    [db.pics]
  );

  const orderSelectOptions = useMemo<SelectOption[]>(
    () =>
      orderSummaries.map((s) => ({
        value: s.order.id,
        label: `${s.order.noPr} — ${s.order.customerName}`,
        badge: s.status === 'LUNAS' ? 'LUNAS' : `Sisa ${formatRupiah(s.remainingAmount)}`,
        sublabel: `${s.order.noPo} • ${s.order.department} • Total ${formatRupiah(s.order.totalAmount)}`,
        searchText: `${s.order.noPr} ${s.order.noPo} ${s.order.customerName} ${s.order.department}`,
      })),
    [orderSummaries]
  );

  const nextReceiptNumber = () => {
    const ym = todayISO().slice(0, 7).replace('-', '');
    return `KWT-${ym}-${String(db.payments.length + 1).padStart(3, '0')}`;
  };

  const openNewPayment = (targetOrderId?: string) => {
    setEditingPayment(null);
    const chosen =
      orderSummaries.find((s) => s.order.id === targetOrderId) ||
      orderSummaries.find((s) => s.remainingAmount > 0) ||
      orderSummaries[0];

    setOrderId(chosen?.order.id || '');
    setReceiptNumber(nextReceiptNumber());
    setPaymentDate(todayISO());
    setAmount(0);
    setPaymentMethod(nonCreditMethods[0]?.name || '');
    setPic(db.pics[0]?.name || '');
    setReferenceNo('');
    setNotes('');
    setFormOpen(true);
  };

  useEffect(() => {
    if (preselectedOrderId) {
      openNewPayment(preselectedOrderId);
      onClearPreselected();
    }
  }, [preselectedOrderId]);

  const openEditPayment = (p: PaymentRecord) => {
    setEditingPayment(p);
    setOrderId(p.orderId);
    setReceiptNumber(p.receiptNumber);
    setPaymentDate(p.paymentDate);
    setAmount(p.amount);
    setPaymentMethod(p.paymentMethod);
    setPic(p.pic);
    setReferenceNo(p.referenceNo || '');
    setNotes(p.notes || '');
    setFormOpen(true);
  };

  const selectedOrderSummary = useMemo(
    () => orderSummaries.find((s) => s.order.id === orderId) || null,
    [orderSummaries, orderId]
  );

  const maxAllowedAmount = useMemo(() => {
    if (!selectedOrderSummary) return 0;
    const baseRemaining = selectedOrderSummary.remainingAmount;
    if (editingPayment && editingPayment.orderId === selectedOrderSummary.order.id) {
      return baseRemaining + editingPayment.amount;
    }
    return baseRemaining;
  }, [selectedOrderSummary, editingPayment]);

  const isOverLimit = amount > maxAllowedAmount;
  const remainingAfterThisPayment = Math.max(0, maxAllowedAmount - amount);

  const handleSelectOrder = (newId: string) => {
    setOrderId(newId);
    if (!editingPayment) {
      setAmount(0);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrderSummary) {
      alert('Pilih No. PR yang akan dibayar.');
      return;
    }
    if (amount <= 0) {
      alert('Masukkan nominal pembayaran lebih dari Rp 0.');
      return;
    }
    if (isOverLimit) {
      alert(
        `Nominal bayar (${formatRupiah(amount)}) tidak boleh melebihi sisa tagihan (${formatRupiah(maxAllowedAmount)})!`
      );
      return;
    }

    setSaving(true);
    try {
      const payload: Partial<PaymentRecord> = {
        receiptNumber: receiptNumber.trim() || nextReceiptNumber(),
        orderId: selectedOrderSummary.order.id,
        noPr: selectedOrderSummary.order.noPr,
        noPo: selectedOrderSummary.order.noPo,
        customerName: selectedOrderSummary.order.customerName,
        paymentDate,
        amount: Number(amount),
        paymentMethod,
        pic,
        referenceNo: referenceNo.trim(),
        notes: notes.trim(),
      };
      if (editingPayment) {
        await onUpdatePayment(editingPayment.id, payload);
      } else {
        await onCreatePayment(payload);
      }
      setFormOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const filteredSummaries = useMemo(() => {
    const q = search.toLowerCase().trim();
    return orderSummaries.filter((s) => {
      if (!q) return true;
      return (
        s.order.noPr.toLowerCase().includes(q) ||
        s.order.noPo.toLowerCase().includes(q) ||
        s.order.customerName.toLowerCase().includes(q) ||
        s.order.department.toLowerCase().includes(q)
      );
    });
  }, [orderSummaries, search]);

  const filteredPayments = useMemo(() => {
    const q = search.toLowerCase().trim();
    return [...db.payments]
      .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))
      .filter((p) => {
        if (filterMethod !== 'ALL' && p.paymentMethod !== filterMethod) return false;
        if (!q) return true;
        return (
          p.receiptNumber.toLowerCase().includes(q) ||
          p.noPr.toLowerCase().includes(q) ||
          p.noPo.toLowerCase().includes(q) ||
          p.customerName.toLowerCase().includes(q) ||
          p.pic.toLowerCase().includes(q)
        );
      });
  }, [db.payments, search, filterMethod]);

  const totalTagihan = orderSummaries.reduce((s, o) => s + o.order.totalAmount, 0);
  const totalTerbayar = orderSummaries.reduce((s, o) => s + o.paidAmount, 0);
  const totalSisa = orderSummaries.reduce((s, o) => s + o.remainingAmount, 0);

  return (
    <div className="space-y-5">
      <SectionHeader
        title={
          viewMode === 'tagihan'
            ? 'Status Tagihan Per No. PR & Invoice'
            : 'Riwayat Pembayaran Customer & Kwitansi'
        }
        subtitle={
          viewMode === 'tagihan'
            ? 'Pantau total tagihan, sudah dibayar, sisa piutang per No. PR, dan cetak Invoice (dengan Terbilang).'
            : 'Daftar seluruh penerimaan pembayaran dari customer beserta cetak Kwitansi resmi.'
        }
        actions={
          <button
            onClick={() => openNewPayment()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl bg-[#059669] text-white hover:bg-[#047857] transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Input Pembayaran
          </button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-xl border border-[#E2E8F0] p-4">
          <p className="text-[11px] font-semibold text-[#64748B] uppercase">Total Tagihan Semua PR</p>
          <p className="text-xl font-mono font-bold text-[#0F172A] tabular-nums mt-1">
            {formatRupiah(totalTagihan)}
          </p>
        </div>
        <div className="bg-[#ECFDF5] rounded-xl border border-[#A7F3D0] p-4">
          <p className="text-[11px] font-semibold text-[#047857] uppercase">Total Sudah Dibayar</p>
          <p className="text-xl font-mono font-bold text-[#047857] tabular-nums mt-1">
            {formatRupiah(totalTerbayar)}
          </p>
        </div>
        <div className="bg-[#FFFBEB] rounded-xl border border-[#FDE68A] p-4">
          <p className="text-[11px] font-semibold text-[#B45309] uppercase">Total Sisa Piutang</p>
          <p className="text-xl font-mono font-bold text-[#B45309] tabular-nums mt-1">
            {formatRupiah(totalSisa)}
          </p>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 flex flex-wrap items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Cari No. PR, No. PO, Kwitansi, atau nama customer..."
          className="flex-1 min-w-[240px]"
        />
        {viewMode === 'riwayat' && (
          <SearchableSelect
            searchable={false}
            options={methodFilterOptions}
            value={filterMethod}
            onChange={setFilterMethod}
            className="w-52"
          />
        )}
      </div>

      {viewMode === 'tagihan' && (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase text-[#64748B]">
                  <th className="py-3 px-4 text-left">No. PR / PO</th>
                  <th className="py-3 px-4 text-left">Customer & Dept</th>
                  <th className="py-3 px-4 text-right">Total Tagihan</th>
                  <th className="py-3 px-4 text-right">Sudah Dibayar</th>
                  <th className="py-3 px-4 text-right">Sisa Tagihan</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {filteredSummaries.map((s) => (
                  <tr key={s.order.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-mono font-bold text-[#059669]">{s.order.noPr}</p>
                      <p className="font-mono text-[11px] text-[#0F172A]">
                        {s.order.invoiceNumber ||
                          generateInvoiceNumber(
                            s.order.customerName,
                            s.order.invoiceSeq || 1,
                            s.order.orderDate
                          )}
                      </p>
                      <p className="text-[10px] text-[#94A3B8]">
                        {s.order.noPo} • {formatDateID(s.order.orderDate)}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#0F172A]">{s.order.customerName}</p>
                      <p className="text-xs text-[#64748B]">{s.order.department}</p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                      {formatRupiah(s.order.totalAmount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-[#059669] tabular-nums whitespace-nowrap">
                      {formatRupiah(s.paidAmount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                      <span
                        className={
                          s.remainingAmount === 0 ? 'text-[#059669]' : 'text-[#B45309]'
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
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => onOpenInvoice(s)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" /> Invoice
                        </button>
                        {s.remainingAmount > 0 ? (
                          <button
                            onClick={() => openNewPayment(s.order.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-[#059669] text-white hover:bg-[#047857] cursor-pointer"
                          >
                            <CreditCard className="w-3.5 h-3.5" /> Bayar
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#059669]">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Lunas
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {viewMode === 'riwayat' && (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden">
          {filteredPayments.length === 0 ? (
            <EmptyState
              title="Belum ada riwayat pembayaran"
              description="Klik Input Pembayaran untuk mencatat penerimaan uang per No. PR."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase text-[#64748B]">
                    <th className="py-3 px-4 text-left">Tanggal</th>
                    <th className="py-3 px-4 text-left">No. Kwitansi</th>
                    <th className="py-3 px-4 text-left">No. PR / Customer</th>
                    <th className="py-3 px-4 text-left">Payment Method</th>
                    <th className="py-3 px-4 text-left">PIC</th>
                    <th className="py-3 px-4 text-right">Nominal Bayar</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredPayments.map((pay) => {
                    const summary = orderSummaries.find((s) => s.order.id === pay.orderId);
                    return (
                      <tr key={pay.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-3 px-4 whitespace-nowrap text-[#64748B]">
                          {formatDateID(pay.paymentDate)}
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-[#0F172A] whitespace-nowrap">
                          {pay.receiptNumber}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-mono font-semibold text-[#059669]">{pay.noPr}</p>
                          <p className="text-xs text-[#64748B]">{pay.customerName}</p>
                        </td>
                        <td className="py-3 px-4">
                          <Badge color="blue">{pay.paymentMethod}</Badge>
                        </td>
                        <td className="py-3 px-4 text-[#334155] whitespace-nowrap">{pay.pic}</td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-[#059669] tabular-nums whitespace-nowrap">
                          {formatRupiah(pay.amount)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <ActionButtons
                            onView={() => setViewPayment(pay)}
                            onEdit={() => openEditPayment(pay)}
                            onDelete={() => setDeleteTarget(pay)}
                            extra={
                              <button
                                onClick={() => onOpenKwitansi(pay, summary)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded-lg bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0] hover:bg-[#D1FAE5] cursor-pointer mr-1"
                                title="Cetak Kwitansi"
                              >
                                <Receipt className="w-3.5 h-3.5" /> Kwitansi
                              </button>
                            }
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={
          editingPayment
            ? `Edit Pembayaran — ${editingPayment.receiptNumber}`
            : 'Input Pembayaran Customer'
        }
        subtitle="Ketik nominal pembayaran (dimulai dari Rp 0). Nominal tidak dapat melebihi sisa tagihan PR."
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-xl border border-[#CBD5E1] text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              form="payment-form"
              disabled={saving || isOverLimit || amount <= 0}
              className="px-5 py-2 text-sm font-semibold rounded-xl bg-[#059669] text-white hover:bg-[#047857] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Pembayaran'}
            </button>
          </>
        }
      >
        <form id="payment-form" onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#64748B] mb-1">
              Pilih Nomor PR *
            </label>
            <SearchableSelect
              options={orderSelectOptions}
              value={orderId}
              onChange={handleSelectOrder}
              placeholder="Pilih No. PR customer..."
              searchPlaceholder="Ketik No. PR atau nama customer..."
            />
          </div>

          {selectedOrderSummary && (
            <div className="grid grid-cols-3 gap-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3 text-xs">
              <div>
                <p className="text-[#64748B]">Total Tagihan</p>
                <p className="font-mono font-bold text-[#0F172A] tabular-nums mt-0.5">
                  {formatRupiah(selectedOrderSummary.order.totalAmount)}
                </p>
              </div>
              <div>
                <p className="text-[#64748B]">Sudah Dibayar</p>
                <p className="font-mono font-bold text-[#059669] tabular-nums mt-0.5">
                  {formatRupiah(selectedOrderSummary.paidAmount)}
                </p>
              </div>
              <div>
                <p className="text-[#64748B]">Sisa Tagihan</p>
                <p className="font-mono font-bold text-[#B45309] tabular-nums mt-0.5">
                  {formatRupiah(maxAllowedAmount)}
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="flex items-center justify-between text-xs font-semibold text-[#64748B] mb-1">
                <span>No. Kwitansi *</span>
                <span className="px-1.5 py-0.5 rounded-full bg-[#ECFDF5] text-[#047857] text-[9px] font-bold">
                  AUTO
                </span>
              </label>
              <input
                required
                value={receiptNumber}
                onChange={(e) => setReceiptNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono font-semibold rounded-xl border field-auto"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">
                Tanggal Bayar *
              </label>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-[#64748B]">
                Nominal Bayar (Rp) *
              </label>
              {maxAllowedAmount > 0 && (
                <button
                  type="button"
                  onClick={() => setAmount(maxAllowedAmount)}
                  className="text-[11px] font-semibold text-[#059669] hover:underline cursor-pointer"
                >
                  Isi Lunas ({formatRupiah(maxAllowedAmount)})
                </button>
              )}
            </div>
            <CurrencyInput
              required
              value={amount}
              onChange={setAmount}
              max={maxAllowedAmount}
              error={isOverLimit}
            />

            {isOverLimit ? (
              <div className="mt-2 p-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] text-xs flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Nominal tidak boleh melebihi sisa tagihan ({formatRupiah(maxAllowedAmount)})!
              </div>
            ) : (
              selectedOrderSummary && (
                <div className="mt-2 flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#059669] text-white text-xs">
                  <span className="text-[#CBD5E1]">Sisa Tagihan Setelah Pembayaran Ini:</span>
                  <span className="font-mono font-bold text-sm text-[#6EE7B7] tabular-nums">
                    {remainingAfterThisPayment === 0 && amount > 0
                      ? 'Rp 0 (LUNAS)'
                      : formatRupiah(remainingAfterThisPayment)}
                  </span>
                </div>
              )
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">
                Payment Method *
              </label>
              <SearchableSelect
                searchable={false}
                options={methodFormOptions}
                value={paymentMethod}
                onChange={setPaymentMethod}
                placeholder="Pilih metode bayar..."
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">
                PIC Input *
              </label>
              <SearchableSelect
                searchable={false}
                options={picFormOptions}
                value={pic}
                onChange={setPic}
                placeholder="Pilih PIC..."
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">
                No. Referensi Transfer / Bukti
              </label>
              <input
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                placeholder="Masukkan no. referensi transfer / bukti"
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">Catatan</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Masukkan catatan pembayaran..."
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
              />
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!viewPayment}
        onClose={() => setViewPayment(null)}
        title={`Detail Pembayaran — ${viewPayment?.receiptNumber || ''}`}
        size="md"
        footer={
          viewPayment && (
            <>
              <button
                onClick={() => {
                  const p = viewPayment;
                  const s = orderSummaries.find((x) => x.order.id === p.orderId);
                  setViewPayment(null);
                  onOpenKwitansi(p, s);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl bg-[#059669] text-white hover:bg-[#047857] cursor-pointer"
              >
                <Receipt className="w-4 h-4" /> Cetak Kwitansi
              </button>
              <button
                onClick={() => setViewPayment(null)}
                className="px-4 py-2 text-sm font-medium rounded-xl border border-[#CBD5E1] text-[#334155] cursor-pointer"
              >
                Tutup
              </button>
            </>
          )
        }
      >
        {viewPayment && (
          <div className="space-y-3 text-sm">
            <div className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl p-4 text-center">
              <p className="text-xs text-[#047857] font-semibold uppercase">Nominal Diterima</p>
              <p className="text-2xl font-mono font-bold text-[#047857] tabular-nums mt-1">
                {formatRupiah(viewPayment.amount)}
              </p>
            </div>
            <div className="divide-y divide-[#F1F5F9] border border-[#E2E8F0] rounded-xl px-4">
              <div className="py-2.5 flex justify-between">
                <span className="text-[#64748B]">No. Kwitansi</span>
                <span className="font-mono font-bold">{viewPayment.receiptNumber}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#64748B]">No. PR / No. PO</span>
                <span className="font-mono font-semibold">
                  {viewPayment.noPr} / {viewPayment.noPo}
                </span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#64748B]">Customer</span>
                <span className="font-semibold">{viewPayment.customerName}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#64748B]">Tanggal Bayar</span>
                <span>{formatDateID(viewPayment.paymentDate)}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#64748B]">Payment Method</span>
                <Badge color="blue">{viewPayment.paymentMethod}</Badge>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#64748B]">PIC Input</span>
                <span className="font-semibold">{viewPayment.pic}</span>
              </div>
              {viewPayment.referenceNo && (
                <div className="py-2.5 flex justify-between">
                  <span className="text-[#64748B]">No. Referensi</span>
                  <span>{viewPayment.referenceNo}</span>
                </div>
              )}
              {viewPayment.notes && (
                <div className="py-2.5 flex justify-between gap-4">
                  <span className="text-[#64748B]">Catatan</span>
                  <span className="text-right">{viewPayment.notes}</span>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        message={`Hapus transaksi pembayaran ${deleteTarget?.receiptNumber} (${formatRupiah(deleteTarget?.amount || 0)})? Sisa tagihan PR dan Arus Kas akan otomatis dihitung ulang.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeletePayment(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
