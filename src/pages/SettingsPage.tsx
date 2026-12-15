import React, { useEffect, useRef, useState } from 'react';
import { Plus, RotateCcw, Save, Wallet, Camera, X, MapPin, KeyRound, Shield, Lock, UserX, UserCheck } from 'lucide-react';
import {
  ActionButtons,
  Badge,
  ConfirmDialog,
  Modal,
  SectionHeader,
} from '../components/ui';
import { CurrencyInput } from '../components/CurrencyInput';
import { SearchableSelect } from '../components/SearchableSelect';
import { CustomerPricePanel } from '../components/CustomerPricePanel';
import { TransactionHistoryPanel } from '../components/TransactionHistoryPanel';
import { api, type CollectionKey } from '../api';
import {
  isMasterRole,
  type Customer,
  type DatabaseState,
  type Department,
  type PaymentMethod,
  type PaymentMethodType,
  type PicPerson,
  type StoreProfile,
  type Supplier,
  type UnitItem,
  type UserAccount,
} from '../../shared/types';
import { formatDateID, formatRupiah, todayISO } from '../../shared/formatters';

export type SettingsSection =
  | 'paymentMethods'
  | 'customers'
  | 'customerPrices'
  | 'suppliers'
  | 'units'
  | 'departments'
  | 'pics'
  | 'users'
  | 'profile'
  | 'transactions';

function compressLogoToDataUrl(file: File, maxSize = 360): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = reject;
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function SettingsPage({
  activeSection,
  db,
  isMaster = false,
  onCreate,
  onUpdate,
  onDelete,
  onUpdateProfile,
  onResetDemo,
  onAfterRollback,
}: {
  activeSection: SettingsSection;
  db: DatabaseState;
  isMaster?: boolean;
  onCreate: (col: CollectionKey, data: Record<string, unknown>) => Promise<void>;
  onUpdate: (col: CollectionKey, id: string, data: Record<string, unknown>) => Promise<void>;
  onDelete: (col: CollectionKey, id: string) => Promise<void>;
  onUpdateProfile: (profile: Partial<StoreProfile>) => Promise<void>;
  onResetDemo: () => Promise<void>;
  onAfterRollback?: (message: string, type?: 'ok' | 'err') => Promise<void> | void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState<Record<string, unknown>>({});
  const [newDeptInput, setNewDeptInput] = useState('');
  const [viewObj, setViewObj] = useState<Record<string, unknown> | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    col: CollectionKey;
    id: string;
    label: string;
  } | null>(null);
  const [resetConfirm, setResetConfirm] = useState(false);
  const [passwordTarget, setPasswordTarget] = useState<UserAccount | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const [profileForm, setProfileForm] = useState<StoreProfile>(db.profile);
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const logoFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setProfileForm(db.profile);
  }, [db.profile]);

  const openAdd = () => {
    setEditingId(null);
    setNewDeptInput('');
    if (activeSection === 'units') setFormData({ name: '', description: '' });
    if (activeSection === 'departments') setFormData({ name: '', description: '' });
    if (activeSection === 'customers')
      setFormData({
        name: '',
        address: '',
        phone: '',
        departments: [],
        defaultDepartment: '',
        notes: '',
      });
    if (activeSection === 'suppliers')
      setFormData({
        name: '',
        address: '',
        phone: '',
        contactPerson: '',
        notes: '',
      });
    if (activeSection === 'pics') setFormData({ name: '', role: '', phone: '' });
    if (activeSection === 'users')
      setFormData({ username: '', password: '', fullName: '', role: 'Admin' });
    if (activeSection === 'paymentMethods')
      setFormData({
        name: '',
        type: 'bank',
        accountInfo: '',
        openingBalance: 0,
        openingBalanceDate: db.profile.initialCapitalDate || todayISO(),
      });
    setModalOpen(true);
  };

  const openEdit = (item: Record<string, unknown>) => {
    setEditingId(String(item.id));
    setNewDeptInput('');
    const copy: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(item)) {
      if (k !== 'id' && k !== 'createdAt') {
        copy[k] = v;
      }
    }
    if (activeSection === 'customers') {
      const existingDepts = Array.isArray(item.departments)
        ? [...(item.departments as string[])]
        : item.defaultDepartment
          ? [String(item.defaultDepartment)]
          : [];
      copy.departments = existingDepts;
    }
    if (activeSection === 'users') {
      copy.password = '';
      copy.isActive = item.isActive !== false;
    }
    setFormData(copy);
    setModalOpen(true);
  };

  const addDepartmentTag = () => {
    const clean = newDeptInput.trim();
    if (!clean) return;
    const current = Array.isArray(formData.departments) ? (formData.departments as string[]) : [];
    if (current.some((d) => d.toLowerCase() === clean.toLowerCase())) {
      setNewDeptInput('');
      return;
    }
    setFormData({
      ...formData,
      departments: [...current, clean],
      defaultDepartment: current.length === 0 ? clean : formData.defaultDepartment || clean,
    });
    setNewDeptInput('');
  };

  const removeDepartmentTag = (dept: string) => {
    const current = Array.isArray(formData.departments) ? (formData.departments as string[]) : [];
    const next = current.filter((d) => d !== dept);
    setFormData({
      ...formData,
      departments: next,
      defaultDepartment: next[0] || '',
    });
  };

  const handleSaveMaster = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      activeSection === 'profile' ||
      activeSection === 'transactions' ||
      activeSection === 'customerPrices'
    )
      return;
    const payload = { ...formData };
    if (activeSection === 'paymentMethods') {
      payload.openingBalance =
        payload.type === 'credit' ? 0 : Number(payload.openingBalance) || 0;
    }
    if (activeSection === 'customers') {
      let depts = Array.isArray(payload.departments) ? [...(payload.departments as string[])] : [];
      if (newDeptInput.trim() && !depts.includes(newDeptInput.trim())) {
        depts.push(newDeptInput.trim());
      }
      payload.departments = depts;
      payload.defaultDepartment = depts[0] || String(payload.defaultDepartment || '');
    }
    if (activeSection === 'users') {
      if (editingId && !String(payload.password || '').trim()) {
        delete payload.password;
      }
      delete payload.passwordMasked;
    }
    if (editingId) await onUpdate(activeSection, editingId, payload);
    else await onCreate(activeSection, payload);
    setModalOpen(false);
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const dataUrl = await compressLogoToDataUrl(file);
      const res = await api.uploadImage(dataUrl, 'store_logo');
      setProfileForm((prev) => ({ ...prev, logoUrl: res.url }));
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Gagal mengunggah logo toko.');
    } finally {
      setUploadingLogo(false);
      if (logoFileRef.current) logoFileRef.current.value = '';
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await onUpdateProfile(profileForm);
    } finally {
      setSavingProfile(false);
    }
  };

  const totalOpeningBalance = db.paymentMethods
    .filter((m) => m.type !== 'credit')
    .reduce((s, m) => s + (m.openingBalance || 0), 0);

  const sectionMeta: Record<SettingsSection, { title: string; subtitle: string }> = {
    paymentMethods: {
      title: 'Saldo Awal & Payment Method',
      subtitle:
        'Atur saldo awal masing-masing kas/rekening (Tunai, BCA, Mandiri, QRIS, dll). Otomatis menjadi Modal Awal di Arus Kas & Neraca.',
    },
    customers: {
      title: 'Master Customer, Alamat & Multi-Departemen',
      subtitle:
        '1 Customer cukup input alamat sekali saja, lalu ketik manual semua nama departemennya — alamat otomatis sama untuk semua departemen customer tsb.',
    },
    customerPrices: {
      title: 'Harga Jual Per Konsumen (Customer Price List)',
      subtitle:
        'Kelola harga jual khusus tiap barang per masing-masing konsumen. Otomatis terisi saat membuat pesanan untuk konsumen tersebut.',
    },
    suppliers: {
      title: 'Master Supplier & Alamat',
      subtitle:
        'Daftar supplier / lapak sayur & buah lengkap dengan alamat dan kontak — otomatis terisi saat input belanja stok.',
    },
    units: {
      title: 'Master Satuan Barang',
      subtitle: 'Kelola daftar satuan baku (Kg, Ikat, Pack, Pcs, Papan, Buah, Sisir, Butir, dll).',
    },
    departments: {
      title: 'Master Departemen Umum',
      subtitle: 'Daftar referensi departemen umum (sebagai tambahan selain departemen per customer).',
    },
    pics: {
      title: 'Master PIC (Person In Charge)',
      subtitle: 'Daftar staf gudang, kasir, dan finance yang menginput transaksi.',
    },
    users: {
      title: 'Pengaturan Akun Login',
      subtitle: 'Kelola username & password staf yang dapat masuk ke sistem.',
    },
    profile: {
      title: 'Profil & Logo Toko',
      subtitle: 'Upload logo toko dan atur informasi usaha yang tampil di Web, Login, Invoice, Kwitansi, dan PDF Laporan.',
    },
    transactions: {
      title: 'Transaksi Database, Rollback & Auto-Backup',
      subtitle:
        'Pantau seluruh transaksi database, kembalikan data yang tidak sengaja terhapus (Rollback), serta kelola arsip backup otomatis 1 bulan / kapasitas disk.',
    },
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title={sectionMeta[activeSection].title}
        subtitle={sectionMeta[activeSection].subtitle}
        actions={
          activeSection !== 'profile' &&
          activeSection !== 'transactions' &&
          activeSection !== 'customerPrices' &&
          (isMaster || (activeSection !== 'users' && activeSection !== 'paymentMethods')) && (
            <button
              onClick={openAdd}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-xl bg-[#059669] text-white hover:bg-[#047857] cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Tambah Data
            </button>
          )
        }
      />

      {activeSection === 'paymentMethods' && isMaster && (
        <div className="space-y-4">
          <div className="bg-[#0F172A] text-white rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-[#94A3B8] flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-[#6EE7B7]" /> Total Saldo Awal Semua Kas & Rekening
              </p>
              <p className="text-xs text-[#CBD5E1] mt-1">
                Akumulasi saldo awal seluruh payment method di bawah otomatis menjadi dasar kas awal & modal disetor pada Neraca.
              </p>
            </div>
            <p className="text-2xl font-mono font-bold text-[#6EE7B7] tabular-nums whitespace-nowrap">
              {formatRupiah(totalOpeningBalance)}
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase text-[#64748B]">
                    <th className="py-3 px-4 text-left">Nama Metode Pembayaran</th>
                    <th className="py-3 px-4 text-left">Tipe</th>
                    <th className="py-3 px-4 text-left">Info Rekening / Keterangan</th>
                    <th className="py-3 px-4 text-left">Tgl Saldo Awal</th>
                    <th className="py-3 px-4 text-right">Saldo Awal (Rp)</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {db.paymentMethods.map((m: PaymentMethod) => (
                    <tr key={m.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-4 font-bold text-[#0F172A]">{m.name}</td>
                      <td className="py-3 px-4">
                        <Badge color={m.type === 'credit' ? 'amber' : 'blue'}>
                          {m.type.toUpperCase()}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-[#64748B]">{m.accountInfo || '-'}</td>
                      <td className="py-3 px-4 text-[#64748B] whitespace-nowrap">
                        {m.type === 'credit'
                          ? '-'
                          : formatDateID(
                              m.openingBalanceDate || db.profile.initialCapitalDate || todayISO()
                            )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-[#059669] tabular-nums whitespace-nowrap">
                        {m.type === 'credit' ? '-' : formatRupiah(m.openingBalance || 0)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <ActionButtons
                          onView={() => setViewObj(m as unknown as Record<string, unknown>)}
                          onEdit={() => openEdit(m as unknown as Record<string, unknown>)}
                          onDelete={() =>
                            setDeleteTarget({ col: 'paymentMethods', id: m.id, label: m.name })
                          }
                          extra={
                            m.type !== 'credit' ? (
                              <button
                                onClick={() => openEdit(m as unknown as Record<string, unknown>)}
                                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0] hover:bg-[#D1FAE5] cursor-pointer mr-1"
                              >
                                Atur Saldo
                              </button>
                            ) : undefined
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeSection === 'customers' && (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase text-[#64748B]">
                  <th className="py-3 px-4 text-left">Nama Customer</th>
                  <th className="py-3 px-4 text-left">Daftar Departemen (Alamat Sama)</th>
                  <th className="py-3 px-4 text-left">Alamat</th>
                  <th className="py-3 px-4 text-left">Telepon</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {db.customers.map((c: Customer) => {
                  const depts =
                    c.departments && c.departments.length > 0
                      ? c.departments
                      : c.defaultDepartment
                        ? [c.defaultDepartment]
                        : [];
                  return (
                    <tr key={c.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-4 font-bold text-[#0F172A] whitespace-nowrap">
                        {c.name}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1">
                          {depts.map((d) => (
                            <Badge key={d} color="emerald">
                              {d}
                            </Badge>
                          ))}
                          {depts.length === 0 && (
                            <span className="text-xs text-[#94A3B8]">Belum diatur</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#334155] max-w-xs">
                        {c.address || '-'}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-[#64748B] whitespace-nowrap">
                        {c.phone || '-'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <ActionButtons
                          onView={() => setViewObj(c as unknown as Record<string, unknown>)}
                          onEdit={() => openEdit(c as unknown as Record<string, unknown>)}
                          onDelete={() =>
                            setDeleteTarget({ col: 'customers', id: c.id, label: c.name })
                          }
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeSection === 'suppliers' && (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase text-[#64748B]">
                  <th className="py-3 px-4 text-left">Nama Supplier / Lapak</th>
                  <th className="py-3 px-4 text-left">Alamat Supplier</th>
                  <th className="py-3 px-4 text-left">Kontak / PIC</th>
                  <th className="py-3 px-4 text-left">Catatan</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {(db.suppliers || []).map((s: Supplier) => (
                  <tr key={s.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-3 px-4 font-bold text-[#0F172A]">{s.name}</td>
                    <td className="py-3 px-4 text-xs text-[#334155] max-w-xs">
                      <span className="inline-flex items-start gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#94A3B8] shrink-0 mt-0.5" />
                        {s.address || '-'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <p className="font-semibold text-[#0F172A]">{s.contactPerson || '-'}</p>
                      <p className="font-mono text-[#64748B]">{s.phone || ''}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#64748B] max-w-xs truncate">
                      {s.notes || '-'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <ActionButtons
                        onView={() => setViewObj(s as unknown as Record<string, unknown>)}
                        onEdit={() => openEdit(s as unknown as Record<string, unknown>)}
                        onDelete={() =>
                          setDeleteTarget({ col: 'suppliers', id: s.id, label: s.name })
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeSection === 'units' && (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase text-[#64748B]">
                <th className="py-3 px-4 text-left">Nama Satuan</th>
                <th className="py-3 px-4 text-left">Keterangan Penggunaan</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {db.units.map((u: UnitItem) => (
                <tr key={u.id} className="hover:bg-[#F8FAFC]">
                  <td className="py-3 px-4">
                    <Badge color="indigo">{u.name}</Badge>
                  </td>
                  <td className="py-3 px-4 text-[#64748B]">{u.description}</td>
                  <td className="py-3 px-4 text-right">
                    <ActionButtons
                      onView={() => setViewObj(u as unknown as Record<string, unknown>)}
                      onEdit={() => openEdit(u as unknown as Record<string, unknown>)}
                      onDelete={() => setDeleteTarget({ col: 'units', id: u.id, label: u.name })}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeSection === 'departments' && (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase text-[#64748B]">
                <th className="py-3 px-4 text-left">Nama Departemen</th>
                <th className="py-3 px-4 text-left">Deskripsi</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {db.departments.map((d: Department) => (
                <tr key={d.id} className="hover:bg-[#F8FAFC]">
                  <td className="py-3 px-4 font-bold text-[#0F172A]">{d.name}</td>
                  <td className="py-3 px-4 text-[#64748B]">{d.description || '-'}</td>
                  <td className="py-3 px-4 text-right">
                    <ActionButtons
                      onView={() => setViewObj(d as unknown as Record<string, unknown>)}
                      onEdit={() => openEdit(d as unknown as Record<string, unknown>)}
                      onDelete={() =>
                        setDeleteTarget({ col: 'departments', id: d.id, label: d.name })
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeSection === 'pics' && (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase text-[#64748B]">
                <th className="py-3 px-4 text-left">Nama PIC</th>
                <th className="py-3 px-4 text-left">Jabatan / Peran</th>
                <th className="py-3 px-4 text-left">No. HP</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {db.pics.map((p: PicPerson) => (
                <tr key={p.id} className="hover:bg-[#F8FAFC]">
                  <td className="py-3 px-4 font-bold text-[#0F172A]">{p.name}</td>
                  <td className="py-3 px-4 text-[#334155]">{p.role}</td>
                  <td className="py-3 px-4 text-[#64748B] font-mono">{p.phone || '-'}</td>
                  <td className="py-3 px-4 text-right">
                    <ActionButtons
                      onView={() => setViewObj(p as unknown as Record<string, unknown>)}
                      onEdit={() => openEdit(p as unknown as Record<string, unknown>)}
                      onDelete={() => setDeleteTarget({ col: 'pics', id: p.id, label: p.name })}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeSection === 'customerPrices' && (
        <CustomerPricePanel
          db={db}
          onCreate={(data) => onCreate('customerPrices', data)}
          onUpdate={(id, data) => onUpdate('customerPrices', id, data)}
          onDelete={(id) => onDelete('customerPrices', id)}
        />
      )}

      {activeSection === 'users' && isMaster && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-xs flex items-start gap-2.5">
            <Shield className="w-4 h-4 shrink-0 mt-0.5 text-[#059669]" />
            <div>
              <p className="font-bold">Kebijakan Akun Single-Master</p>
              <p className="mt-0.5">
                Hanya diperbolehkan <strong>1 akun Master</strong> di sistem. Pendaftaran karyawan
                baru (role <strong>Admin</strong>) dan perubahan password seluruh akun dilakukan
                khusus melalui akun Master ini.
              </p>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase text-[#64748B]">
                  <th className="py-3 px-4 text-left">Username</th>
                  <th className="py-3 px-4 text-left">Nama Lengkap</th>
                  <th className="py-3 px-4 text-left">Password</th>
                  <th className="py-3 px-4 text-left">Status</th>
                  <th className="py-3 px-4 text-left">Role Akses</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {(db.users || []).map((u: UserAccount) => {
                  const isMaster = isMasterRole(u.role);
                  const active = u.isActive !== false;
                  return (
                    <tr
                      key={u.id}
                      className={`hover:bg-[#F8FAFC] ${!active ? 'opacity-65 bg-[#F8FAFC]/60' : ''}`}
                    >
                      <td className="py-3 px-4 font-mono font-bold text-[#0F172A]">{u.username}</td>
                      <td className="py-3 px-4 font-semibold">{u.fullName}</td>
                      <td className="py-3 px-4">
                        <span
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[11px] font-mono text-[#475569]"
                          title={u.passwordMasked || 'scrypt hash'}
                        >
                          <Lock className="w-3 h-3 text-[#059669]" />
                          Terenkripsi (Hash)
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <Badge color={active ? 'emerald' : 'rose'}>
                          {active ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                      </td>
                      <td className="py-3 px-4">
                        <Badge color={isMaster ? 'emerald' : 'slate'}>{u.role}</Badge>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <ActionButtons
                          onView={() =>
                            setViewObj({
                              username: u.username,
                              fullName: u.fullName,
                              role: u.role,
                              status: active ? 'Aktif' : 'Nonaktif',
                              password: u.passwordMasked || 'Terenkripsi (scrypt)',
                            })
                          }
                          onEdit={() => openEdit(u as unknown as Record<string, unknown>)}
                          onDelete={
                            isMaster
                              ? undefined
                              : () => setDeleteTarget({ col: 'users', id: u.id, label: u.username })
                          }
                          extra={
                            <div className="inline-flex items-center gap-1 mr-1">
                              {!isMaster && (
                                <button
                                  type="button"
                                  onClick={() => onUpdate('users', u.id, { isActive: !active })}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border cursor-pointer ${
                                    active
                                      ? 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA] hover:bg-[#f7d9d9]'
                                      : 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0] hover:bg-[#D1FAE5]'
                                  }`}
                                  title={active ? 'Nonaktifkan akun ini' : 'Aktifkan kembali akun ini'}
                                >
                                  {active ? (
                                    <>
                                      <UserX className="w-3 h-3" /> Nonaktifkan
                                    </>
                                  ) : (
                                    <>
                                      <UserCheck className="w-3 h-3" /> Aktifkan
                                    </>
                                  )}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setPasswordTarget(u);
                                  setNewPassword('');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-[#F8FAFC] text-[#0F172A] border border-[#CBD5E1] hover:bg-[#F1F5F9] cursor-pointer"
                              >
                                <KeyRound className="w-3 h-3" /> Ganti PW
                              </button>
                            </div>
                          }
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeSection === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="bg-white rounded-2xl border border-[#E2E8F0] p-6 space-y-5 max-w-3xl"
        >
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
            <img
              src={profileForm.logoUrl || '/store-logo-default.svg'}
              alt="Logo Toko"
              className="w-20 h-20 rounded-xl object-contain bg-white border border-[#CBD5E1] p-1.5 shrink-0"
            />
            <div className="flex-1">
              <p className="text-sm font-bold text-[#0F172A]">Logo Toko / Perusahaan</p>
              <p className="text-xs text-[#64748B] mt-0.5">
                Tampil otomatis di Sidebar Web, Halaman Login, Kop Invoice, Kwitansi, dan Laporan PDF.
              </p>
              <input
                ref={logoFileRef}
                type="file"
                accept="image/*"
                onChange={handleLogoUpload}
                className="hidden"
              />
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={uploadingLogo}
                  onClick={() => logoFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#059669] text-white hover:bg-[#047857] cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  {uploadingLogo ? 'Mengunggah...' : 'Upload Logo Toko'}
                </button>
                {profileForm.logoUrl && profileForm.logoUrl !== '/store-logo-default.svg' && (
                  <button
                    type="button"
                    onClick={() =>
                      setProfileForm({ ...profileForm, logoUrl: '/store-logo-default.svg' })
                    }
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#CBD5E1] bg-white text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                  >
                    Pakai Logo Default
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">
                Nama Toko / Perusahaan (Kop Invoice)
              </label>
              <input
                value={profileForm.storeName}
                onChange={(e) => setProfileForm({ ...profileForm, storeName: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">Tagline</label>
              <input
                value={profileForm.tagline}
                onChange={(e) => setProfileForm({ ...profileForm, tagline: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#64748B] mb-1">Alamat</label>
              <input
                value={profileForm.address}
                onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">
                No. Telepon
              </label>
              <input
                value={profileForm.phone}
                onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">Email</label>
              <input
                value={profileForm.email}
                onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
              />
            </div>
            {isMaster && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#64748B] mb-1">
                  Informasi Rekening Pembayaran (Muncul di Invoice)
                </label>
                <input
                  value={profileForm.bankInfo}
                  onChange={(e) => setProfileForm({ ...profileForm, bankInfo: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">
                Nama Penandatangan Invoice
              </label>
              <input
                value={profileForm.signerName}
                onChange={(e) => setProfileForm({ ...profileForm, signerName: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">Jabatan</label>
              <input
                value={profileForm.signerTitle}
                onChange={(e) => setProfileForm({ ...profileForm, signerTitle: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#F1F5F9]">
            {isMaster ? (
              <button
                type="button"
                onClick={() => setResetConfirm(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl border border-[#FECACA] text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset Database (Kosongkan)
              </button>
            ) : (
              <span className="text-xs text-[#64748B]">
                Pengaturan rekening, akun, & reset database hanya dapat diubah oleh Master.
              </span>
            )}
            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl bg-[#059669] text-white hover:bg-[#047857] cursor-pointer"
            >
              <Save className="w-4 h-4" /> {savingProfile ? 'Menyimpan...' : 'Simpan Profil'}
            </button>
          </div>
        </form>
      )}

      {activeSection === 'transactions' && isMaster && (
        <TransactionHistoryPanel
          onAfterRollback={(msg, type) => onAfterRollback?.(msg, type)}
        />
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Master Data' : 'Tambah Master Data'}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm rounded-xl border border-[#CBD5E1] text-[#334155] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              form="master-form"
              className="px-5 py-2 text-sm font-semibold rounded-xl bg-[#059669] text-white hover:bg-[#047857] cursor-pointer"
            >
              Simpan
            </button>
          </>
        }
      >
        <form id="master-form" onSubmit={handleSaveMaster} className="space-y-3.5">
          {activeSection !== 'users' && (
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">Nama *</label>
              <input
                required
                value={String(formData.name || '')}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
              />
            </div>
          )}

          {(activeSection === 'units' || activeSection === 'departments') && (
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">
                Keterangan / Deskripsi
              </label>
              <input
                value={String(formData.description || '')}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
              />
            </div>
          )}

          {activeSection === 'customers' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-[#64748B] mb-1">
                  Alamat Customer (Otomatis berlaku untuk semua departemen) *
                </label>
                <textarea
                  required
                  rows={2}
                  value={String(formData.address || '')}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  placeholder="Masukkan alamat customer..."
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#64748B] mb-1">Telepon</label>
                <input
                  value={String(formData.phone || '')}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  placeholder="Masukkan nomor telepon..."
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2.5">
                <label className="block text-xs font-bold text-[#0F172A]">
                  Daftar Departemen Customer (Ketik manual — bisa banyak departemen)
                </label>
                <p className="text-[11px] text-[#64748B]">
                  Semua departemen di bawah otomatis memakai alamat customer yang sama tanpa perlu input ulang.
                </p>
                <div className="flex gap-2">
                  <input
                    value={newDeptInput}
                    onChange={(e) => setNewDeptInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addDepartmentTag();
                      }
                    }}
                    placeholder="Ketik nama departemen..."
                    className="flex-1 px-3 py-2 text-xs rounded-xl border border-[#CBD5E1] bg-white"
                  />
                  <button
                    type="button"
                    onClick={addDepartmentTag}
                    className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-[#059669] text-white hover:bg-[#047857] cursor-pointer shrink-0"
                  >
                    + Tambah
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {((formData.departments as string[]) || []).map((dept) => (
                    <span
                      key={dept}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0] text-xs font-semibold"
                    >
                      {dept}
                      <button
                        type="button"
                        onClick={() => removeDepartmentTag(dept)}
                        className="hover:text-[#DC2626] cursor-pointer"
                        title="Hapus departemen"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                  {((formData.departments as string[]) || []).length === 0 && (
                    <span className="text-[11px] text-[#94A3B8] italic">
                      Belum ada departemen ditambahkan.
                    </span>
                  )}
                </div>
              </div>
            </>
          )}

          {activeSection === 'suppliers' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-[#64748B] mb-1">
                  Alamat Supplier / Lapak *
                </label>
                <textarea
                  required
                  rows={2}
                  value={String(formData.address || '')}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  placeholder="Masukkan alamat supplier / lapak..."
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#64748B] mb-1">
                    Nama Kontak / Pemilik
                  </label>
                  <input
                    value={String(formData.contactPerson || '')}
                    onChange={(e) => setFormData({ ...formData, contactPerson: e.target.value })}
                    placeholder="Masukkan nama kontak / pemilik..."
                    className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#64748B] mb-1">
                    No. Telepon / WA
                  </label>
                  <input
                    value={String(formData.phone || '')}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="Masukkan nomor telepon / WA..."
                    className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#64748B] mb-1">Catatan</label>
                <input
                  value={String(formData.notes || '')}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  placeholder="Spesialisasi barang / syarat tempo..."
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
                />
              </div>
            </>
          )}

          {activeSection === 'pics' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-[#64748B] mb-1">
                  Jabatan / Peran *
                </label>
                <input
                  required
                  value={String(formData.role || '')}
                  onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#64748B] mb-1">No. HP</label>
                <input
                  value={String(formData.phone || '')}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
                />
              </div>
            </>
          )}

          {activeSection === 'users' && isMaster && (
            <>
              <div>
                <label className="block text-xs font-semibold text-[#64748B] mb-1">
                  Username *
                </label>
                <input
                  required
                  value={String(formData.username || '')}
                  onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[#CBD5E1]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#64748B] mb-1">
                  {editingId ? 'Password Baru (Opsional — Kosongkan jika tidak diubah)' : 'Password *'}
                </label>
                <input
                  required={!editingId}
                  type="password"
                  value={String(formData.password || '')}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  placeholder={
                    editingId
                      ? 'Kosongkan untuk mempertahankan password lama...'
                      : 'Masukkan password akun...'
                  }
                  className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[#CBD5E1]"
                />
                <p className="text-[11px] text-[#64748B] mt-1">
                  Password otomatis dienkripsi dengan hash <strong>scrypt</strong> saat disimpan di database.
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#64748B] mb-1">
                  Nama Lengkap *
                </label>
                <input
                  required
                  value={String(formData.fullName || '')}
                  onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#64748B] mb-1">
                  Role Akses *
                </label>
                {(() => {
                  const hasMaster = (db.users || []).some((u) => isMasterRole(u.role));
                  const editingIsMaster = isMasterRole(String(formData.role || ''));
                  const canChooseMaster = !hasMaster || editingIsMaster;
                  return (
                    <>
                      <select
                        required
                        disabled={editingIsMaster}
                        value={editingIsMaster ? 'Master' : 'Admin'}
                        onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                        className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1] bg-white disabled:bg-[#F8FAFC]"
                      >
                        <option value="Admin">Admin (Karyawan — Tanpa Laporan Keuangan)</option>
                        {canChooseMaster && (
                          <option value="Master">Master (Akun Tunggal — Akses Penuh)</option>
                        )}
                      </select>
                      {!canChooseMaster && (
                        <p className="text-[11px] text-[#64748B] mt-1">
                          Akun Master sudah ada (hanya boleh 1 Master). Akun karyawan baru otomatis menjadi <strong>Admin</strong>.
                        </p>
                      )}
                    </>
                  );
                })()}
              </div>
            </>
          )}

          {activeSection === 'paymentMethods' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-[#64748B] mb-1">Tipe *</label>
                <SearchableSelect
                  searchable={false}
                  options={[
                    { value: 'cash', label: 'Cash / Tunai' },
                    { value: 'bank', label: 'Transfer Bank / Giro' },
                    { value: 'ewallet', label: 'QRIS / E-Wallet' },
                    { value: 'credit', label: 'Tempo / Utang Supplier' },
                  ]}
                  value={(formData.type as PaymentMethodType) || 'bank'}
                  onChange={(val) => setFormData({ ...formData, type: val })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#64748B] mb-1">
                  Info Rekening / Keterangan
                </label>
                <input
                  value={String(formData.accountInfo || '')}
                  onChange={(e) => setFormData({ ...formData, accountInfo: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
                />
              </div>
              {formData.type !== 'credit' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-[#64748B] mb-1">
                      Saldo Awal (Rp)
                    </label>
                    <CurrencyInput
                      value={Number(formData.openingBalance) || 0}
                      onChange={(val) => setFormData({ ...formData, openingBalance: val })}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#64748B] mb-1">
                      Tanggal Saldo Awal
                    </label>
                    <input
                      type="date"
                      value={String(
                        formData.openingBalanceDate ||
                          db.profile.initialCapitalDate ||
                          todayISO()
                      )}
                      onChange={(e) =>
                        setFormData({ ...formData, openingBalanceDate: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm rounded-xl border border-[#CBD5E1]"
                    />
                  </div>
                </>
              )}
            </>
          )}
        </form>
      </Modal>

      <Modal open={!!viewObj} onClose={() => setViewObj(null)} title="Detail Master Data" size="sm">
        {viewObj && (
          <div className="divide-y divide-[#F1F5F9] border border-[#E2E8F0] rounded-xl px-4 text-sm">
            {Object.entries(viewObj)
              .filter(([k]) => k !== 'id' && k !== 'createdAt' && k !== 'password')
              .map(([k, v]) => (
                <div key={k} className="py-2.5 flex justify-between gap-4">
                  <span className="text-[#64748B] capitalize">{k}</span>
                  <span className="font-semibold text-right">
                    {k === 'openingBalance'
                      ? formatRupiah(Number(v) || 0)
                      : Array.isArray(v)
                        ? v.join(', ') || '-'
                        : String(v || '-')}
                  </span>
                </div>
              ))}
          </div>
        )}
      </Modal>

      <Modal
        open={!!passwordTarget}
        onClose={() => setPasswordTarget(null)}
        title={`Ganti Password — ${passwordTarget?.fullName || ''}`}
        subtitle={`Username: ${passwordTarget?.username || ''} (${passwordTarget?.role || ''})`}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPasswordTarget(null)}
              className="px-4 py-2 text-sm rounded-xl border border-[#CBD5E1] text-[#334155] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              form="change-pw-form"
              disabled={savingPassword || !newPassword.trim()}
              className="px-5 py-2 text-sm font-semibold rounded-xl bg-[#059669] text-white hover:bg-[#047857] disabled:opacity-50 cursor-pointer"
            >
              {savingPassword ? 'Menyimpan...' : 'Simpan Password'}
            </button>
          </>
        }
      >
        <form
          id="change-pw-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!passwordTarget || !newPassword.trim()) return;
            setSavingPassword(true);
            try {
              await onUpdate('users', passwordTarget.id, { password: newPassword.trim() });
              setPasswordTarget(null);
              setNewPassword('');
            } finally {
              setSavingPassword(false);
            }
          }}
          className="space-y-3"
        >
          <div>
            <label className="block text-xs font-semibold text-[#64748B] mb-1">
              Password Baru *
            </label>
            <input
              required
              autoFocus
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Masukkan password baru..."
              className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[#CBD5E1]"
            />
            <p className="text-[11px] text-[#64748B] mt-1">
              Otomatis disimpan dalam bentuk hash terenkripsi (scrypt).
            </p>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        message={`Hapus "${deleteTarget?.label}" dari master data?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDelete(deleteTarget.col, deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />

      <ConfirmDialog
        open={resetConfirm}
        title="Reset Database"
        message="Kosongkan seluruh data transaksi & master database (akun login tetap dipertahankan)? Aksi ini tetap tercatat di log transaksi sehingga bisa di-rollback jika tidak sengaja."
        onCancel={() => setResetConfirm(false)}
        onConfirm={async () => {
          await onResetDemo();
          setResetConfirm(false);
        }}
      />
    </div>
  );
}
