import React, { useMemo, useState } from 'react';
import { Plus, Info } from 'lucide-react';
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
import {
  EXPENSE_CATEGORY_PRESETS,
  type DatabaseState,
  type ExpenseGroup,
  type StoreExpense,
} from '../../shared/types';
import { formatDateID, formatRupiah, todayISO } from '../../shared/formatters';

export function ExpensesPage({
  db,
  onCreateExpense,
  onUpdateExpense,
  onDeleteExpense,
}: {
  db: DatabaseState;
  onCreateExpense: (e: Partial<StoreExpense>) => Promise<void>;
  onUpdateExpense: (id: string, e: Partial<StoreExpense>) => Promise<void>;
  onDeleteExpense: (id: string) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [filterGroup, setFilterGroup] = useState('ALL');
  const [filterPic, setFilterPic] = useState('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<StoreExpense | null>(null);
  const [viewItem, setViewItem] = useState<StoreExpense | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StoreExpense | null>(null);

  const [voucherNumber, setVoucherNumber] = useState('');
  const [expenseDate, setExpenseDate] = useState(todayISO());
  const [category, setCategory] = useState(EXPENSE_CATEGORY_PRESETS[0].category);
  const [group, setGroup] = useState<ExpenseGroup>('operasional');
  const [direction, setDirection] = useState<'out' | 'in'>('out');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState('');
  const [pic, setPic] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const nonCreditMethods = useMemo(
    () => db.paymentMethods.filter((m) => m.type !== 'credit'),
    [db.paymentMethods]
  );

  const expenseCategoryOptions = useMemo<SelectOption[]>(
    () =>
      EXPENSE_CATEGORY_PRESETS.map((p) => ({
        value: p.category,
        label: p.category,
        sublabel: p.impactHint,
        group:
          p.group === 'operasional'
            ? '1. Beban Operasional Toko'
            : p.group === 'investasi'
              ? '2. Investasi / Aset Tetap'
              : '3. Pendanaan / Prive / Modal',
      })),
    []
  );

  const nextVoucher = () => {
    const ym = todayISO().slice(0, 7).replace('-', '');
    return `BKK-${ym}-${String(db.expenses.length + 1).padStart(3, '0')}`;
  };

  const openCreate = () => {
    setEditing(null);
    setVoucherNumber(nextVoucher());
    setExpenseDate(todayISO());
    const preset = EXPENSE_CATEGORY_PRESETS[3];
    setCategory(preset.category);
    setGroup(preset.group);
    setDirection(preset.direction);
    setDescription('');
    setAmount(0);
    setPaymentMethod(nonCreditMethods[0]?.name || 'Tunai (Cash)');
    setPic(db.pics[0]?.name || '');
    setNotes('');
    setFormOpen(true);
  };

  const openEdit = (exp: StoreExpense) => {
    setEditing(exp);
    setVoucherNumber(exp.voucherNumber);
    setExpenseDate(exp.expenseDate);
    setCategory(exp.category);
    setGroup(exp.group);
    setDirection(exp.direction);
    setDescription(exp.description);
    setAmount(exp.amount);
    setPaymentMethod(exp.paymentMethod);
    setPic(exp.pic);
    setNotes(exp.notes || '');
    setFormOpen(true);
  };

  const handleCategoryChange = (cat: string) => {
    setCategory(cat);
    const preset = EXPENSE_CATEGORY_PRESETS.find((p) => p.category === cat);
    if (preset) {
      setGroup(preset.group);
      setDirection(preset.direction);
    }
  };

  const selectedPreset = EXPENSE_CATEGORY_PRESETS.find((p) => p.category === category);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (amount <= 0) {
      alert('Nominal harus lebih dari Rp 0.');
      return;
    }
    setSaving(true);
    try {
      const payload: Partial<StoreExpense> = {
        voucherNumber: voucherNumber.trim() || nextVoucher(),
        expenseDate,
        group,
        category,
        direction,
        description: description.trim(),
        amount: Number(amount),
        paymentMethod,
        pic,
        notes: notes.trim(),
      };
      if (editing) await onUpdateExpense(editing.id, payload);
      else await onCreateExpense(payload);
      setFormOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return [...db.expenses]
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate))
      .filter((e) => {
        if (filterGroup !== 'ALL' && e.group !== filterGroup) return false;
        if (filterPic !== 'ALL' && e.pic !== filterPic) return false;
        if (!q) return true;
        return (
          e.voucherNumber.toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q) ||
          e.description.toLowerCase().includes(q) ||
          e.pic.toLowerCase().includes(q)
        );
      });
  }, [db.expenses, search, filterGroup, filterPic]);

  const totalOp = db.expenses
    .filter((e) => e.group === 'operasional')
    .reduce((s, e) => s + e.amount, 0);
  const totalInv = db.expenses
    .filter((e) => e.group === 'investasi')
    .reduce((s, e) => s + e.amount, 0);
  const totalFinOut = db.expenses
    .filter((e) => e.group === 'pendanaan' && e.direction === 'out')
    .reduce((s, e) => s + e.amount, 0);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Pengeluaran Operasional Toko & Kas"
        subtitle="Catat biaya operasional gudang/toko, pembelian aset tetap, prive, atau tambah modal — langsung masuk Arus Kas & Neraca."
        actions={
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl bg-[#181715] text-white hover:bg-[#2F2C28] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Catat Pengeluaran
          </button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-xl border border-[#E2DCD2] p-4">
          <p className="text-[11px] font-semibold text-[#6C665E] uppercase">
            Beban Operasional Toko
          </p>
          <p className="text-xl font-mono font-bold text-[#9E2A2B] tabular-nums mt-1">
            {formatRupiah(totalOp)}
          </p>
          <p className="text-[11px] text-[#8A8379] mt-0.5">Arus Kas Operasional & Laba Rugi</p>
        </div>
        <div className="bg-white rounded-xl border border-[#E2DCD2] p-4">
          <p className="text-[11px] font-semibold text-[#6C665E] uppercase">
            Belanja Aset Tetap (Investasi)
          </p>
          <p className="text-xl font-mono font-bold text-[#181715] tabular-nums mt-1">
            {formatRupiah(totalInv)}
          </p>
          <p className="text-[11px] text-[#8A8379] mt-0.5">Arus Kas Investasi & Aset Tetap</p>
        </div>
        <div className="bg-white rounded-xl border border-[#E2DCD2] p-4">
          <p className="text-[11px] font-semibold text-[#6C665E] uppercase">
            Prive / Penarikan Modal
          </p>
          <p className="text-xl font-mono font-bold text-[#9A4D1A] tabular-nums mt-1">
            {formatRupiah(totalFinOut)}
          </p>
          <p className="text-[11px] text-[#8A8379] mt-0.5">Arus Kas Pendanaan & Ekuitas</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-[#E2DCD2] p-4 flex flex-wrap items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Cari nomor bukti, kategori, atau keterangan..."
          className="flex-1 min-w-[240px]"
        />
        <SearchableSelect
          searchable={false}
          options={[
            { value: 'ALL', label: 'Semua Kelompok Akun' },
            { value: 'operasional', label: 'Operasional (Beban Usaha)' },
            { value: 'investasi', label: 'Investasi (Aset Tetap)' },
            { value: 'pendanaan', label: 'Pendanaan (Prive / Modal)' },
          ]}
          value={filterGroup}
          onChange={setFilterGroup}
          className="w-56"
        />
        <SearchableSelect
          searchable={false}
          options={[
            { value: 'ALL', label: 'Semua PIC' },
            ...db.pics.map((p) => ({ value: p.name, label: p.name, sublabel: p.role })),
          ]}
          value={filterPic}
          onChange={setFilterPic}
          className="w-44"
        />
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-[#E2DCD2] overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState
            title="Belum ada pengeluaran tercatat"
            description="Klik Catat Pengeluaran untuk mencatat biaya operasional, aset tetap, atau transaksi modal."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F9F7F3] border-b border-[#E2DCD2] text-[11px] uppercase text-[#6C665E]">
                  <th className="py-3 px-4 text-left">Tanggal</th>
                  <th className="py-3 px-4 text-left">No. Bukti</th>
                  <th className="py-3 px-4 text-left">Kelompok Akun</th>
                  <th className="py-3 px-4 text-left">Kategori & Keterangan</th>
                  <th className="py-3 px-4 text-left">Payment Method</th>
                  <th className="py-3 px-4 text-left">PIC</th>
                  <th className="py-3 px-4 text-right">Nominal</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE7DE]">
                {filtered.map((exp) => (
                  <tr key={exp.id} className="hover:bg-[#FAF8F4]">
                    <td className="py-3 px-4 whitespace-nowrap text-[#6C665E]">
                      {formatDateID(exp.expenseDate)}
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-[#181715] whitespace-nowrap">
                      {exp.voucherNumber}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {exp.group === 'operasional' && <Badge color="rose">Operasional</Badge>}
                      {exp.group === 'investasi' && <Badge color="indigo">Aset Tetap</Badge>}
                      {exp.group === 'pendanaan' && (
                        <Badge color={exp.direction === 'in' ? 'emerald' : 'amber'}>
                          {exp.direction === 'in' ? 'Modal Masuk' : 'Pendanaan'}
                        </Badge>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#181715]">{exp.category}</p>
                      <p className="text-xs text-[#6C665E]">{exp.description}</p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <Badge color="blue">{exp.paymentMethod}</Badge>
                    </td>
                    <td className="py-3 px-4 text-[#47423B] whitespace-nowrap">{exp.pic}</td>
                    <td
                      className={`py-3 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                        exp.direction === 'in' ? 'text-[#2C553A]' : 'text-[#9E2A2B]'
                      }`}
                    >
                      {exp.direction === 'in' ? '+' : '-'} {formatRupiah(exp.amount)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <ActionButtons
                        onView={() => setViewItem(exp)}
                        onEdit={() => openEdit(exp)}
                        onDelete={() => setDeleteTarget(exp)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Form */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Pengeluaran — ${editing.voucherNumber}` : 'Catat Pengeluaran Toko'}
        subtitle="Pilih kategori pengeluaran yang sesuai agar klasifikasi Arus Kas & Neraca akurat."
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-xl border border-[#DCD5C9] text-[#47423B] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              form="expense-form"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold rounded-xl bg-[#181715] text-white hover:bg-[#2F2C28] cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Transaksi'}
            </button>
          </>
        }
      >
        <form id="expense-form" onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="flex items-center justify-between text-xs font-semibold text-[#6C665E] mb-1">
                <span>No. Bukti Kas *</span>
                <span className="px-1.5 py-0.5 rounded-full bg-[#E8F0EA] text-[#234B31] text-[9px] font-bold">
                  AUTO
                </span>
              </label>
              <input
                required
                value={voucherNumber}
                onChange={(e) => setVoucherNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border font-semibold field-auto"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">Tanggal *</label>
              <input
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#6C665E] mb-1">
              Nama Kategori Pengeluaran (Akun Arus Kas & Neraca) *
            </label>
            <SearchableSelect
              searchable
              options={expenseCategoryOptions}
              value={category}
              onChange={handleCategoryChange}
              placeholder="Pilih kategori pengeluaran..."
              searchPlaceholder="Ketik nama beban / akun..."
            />
            {selectedPreset && (
              <p className="text-[11px] text-[#234B31] bg-[#E8F0EA] border border-[#CBE0D1] rounded-lg px-2.5 py-1.5 mt-1.5 flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 shrink-0" />
                {selectedPreset.impactHint}
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#6C665E] mb-1">
              Rincian / Keterangan Pengeluaran *
            </label>
            <input
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Contoh: Beli plastik wrapping 5 roll & mika buah 200 pcs"
              className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                Nominal (Rp) *
              </label>
              <CurrencyInput required value={amount} onChange={setAmount} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                Payment Method *
              </label>
              <SearchableSelect
                searchable={false}
                options={nonCreditMethods.map((m) => ({
                  value: m.name,
                  label: m.name,
                  sublabel: m.accountInfo,
                }))}
                value={paymentMethod}
                onChange={setPaymentMethod}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                PIC Input *
              </label>
              <SearchableSelect
                searchable={false}
                options={db.pics.map((p) => ({ value: p.name, label: p.name, sublabel: p.role }))}
                value={pic}
                onChange={setPic}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                Catatan Tambahan
              </label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Opsional..."
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
              />
            </div>
          </div>
        </form>
      </Modal>

      {/* Detail Modal */}
      <Modal
        open={!!viewItem}
        onClose={() => setViewItem(null)}
        title={`Detail Pengeluaran — ${viewItem?.voucherNumber || ''}`}
        size="md"
      >
        {viewItem && (
          <div className="space-y-3 text-sm">
            <div className="bg-[#181715] text-white rounded-xl p-4 text-center">
              <p className="text-xs text-[#A8A298] uppercase">{viewItem.category}</p>
              <p className="text-2xl font-mono font-bold tabular-nums mt-1">
                {formatRupiah(viewItem.amount)}
              </p>
            </div>
            <div className="divide-y divide-[#ECE7DE] border border-[#E2DCD2] rounded-xl px-4">
              <div className="py-2.5 flex justify-between">
                <span className="text-[#6C665E]">Tanggal</span>
                <span>{formatDateID(viewItem.expenseDate)}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#6C665E]">Kelompok Akun</span>
                <span className="font-semibold capitalize">{viewItem.group}</span>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <span className="text-[#6C665E]">Keterangan</span>
                <span className="text-right font-medium">{viewItem.description}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#6C665E]">Payment Method</span>
                <Badge color="blue">{viewItem.paymentMethod}</Badge>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#6C665E]">PIC Input</span>
                <span className="font-semibold">{viewItem.pic}</span>
              </div>
              {viewItem.notes && (
                <div className="py-2.5 flex justify-between gap-4">
                  <span className="text-[#6C665E]">Catatan</span>
                  <span className="text-right">{viewItem.notes}</span>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        message={`Hapus transaksi ${deleteTarget?.voucherNumber} (${deleteTarget?.category}) senilai ${formatRupiah(deleteTarget?.amount || 0)}?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeleteExpense(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
