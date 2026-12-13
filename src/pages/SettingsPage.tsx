import React, { useEffect, useRef, useState } from 'react';
import { Plus, RotateCcw, Save, Wallet, Camera, X, MapPin } from 'lucide-react';
import {
  ActionButtons,
  Badge,
  ConfirmDialog,
  Modal,
  SectionHeader,
} from '../components/ui';
import { CurrencyInput } from '../components/CurrencyInput';
import { SearchableSelect } from '../components/SearchableSelect';
import { TransactionHistoryPanel } from '../components/TransactionHistoryPanel';
import { api, type CollectionKey } from '../api';
import type {
  Customer,
  DatabaseState,
  Department,
  PaymentMethod,
  PaymentMethodType,
  PicPerson,
  StoreProfile,
  Supplier,
  UnitItem,
  UserAccount,
} from '../../shared/types';
import { formatDateID, formatRupiah, todayISO } from '../../shared/formatters';

export type SettingsSection =
  | 'paymentMethods'
  | 'customers'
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
  onCreate,
  onUpdate,
  onDelete,
  onUpdateProfile,
  onResetDemo,
  onAfterRollback,
}: {
  activeSection: SettingsSection;
  db: DatabaseState;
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
      setFormData({ username: '', password: '', fullName: '', role: 'Admin Gudang' });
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
    if (activeSection === 'profile' || activeSection === 'transactions') return;
    const payload = { ...formData };
    if (activeSection === 'paymentMethods') {
      payload.openingBalance =
        payload.type === 'credit' ? 0 : Number(payload.openingBalance) || 0;
    }
    if (activeSection === 'customers') {
      // Jika user masih mengetik departemen belum klik tambah, ikutkan otomatis!
      let depts = Array.isArray(payload.departments) ? [...(payload.departments as string[])] : [];
      if (newDeptInput.trim() && !depts.includes(newDeptInput.trim())) {
        depts.push(newDeptInput.trim());
      }
      payload.departments = depts;
      payload.defaultDepartment = depts[0] || String(payload.defaultDepartment || '');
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
          activeSection !== 'transactions' && (
            <button
              onClick={openAdd}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-xl bg-[#181715] text-white hover:bg-[#2F2C28] cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Tambah Data
            </button>
          )
        }
      />

      {/* Payment Method + Saldo Awal */}
      {activeSection === 'paymentMethods' && (
        <div className="space-y-4">
          <div className="bg-[#181715] text-white rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-[#A8A298] flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-[#A3D9B1]" /> Total Saldo Awal Semua Kas & Rekening
              </p>
              <p className="text-xs text-[#D4CEC3] mt-1">
                Akumulasi saldo awal seluruh payment method di bawah otomatis menjadi dasar kas awal & modal disetor pada Neraca.
              </p>
            </div>
            <p className="text-2xl font-mono font-bold text-[#A3D9B1] tabular-nums whitespace-nowrap">
              {formatRupiah(totalOpeningBalance)}
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-[#E2DCD2] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F9F7F3] border-b border-[#E2DCD2] text-[11px] uppercase text-[#6C665E]">
                    <th className="py-3 px-4 text-left">Nama Metode Pembayaran</th>
                    <th className="py-3 px-4 text-left">Tipe</th>
                    <th className="py-3 px-4 text-left">Info Rekening / Keterangan</th>
                    <th className="py-3 px-4 text-left">Tgl Saldo Awal</th>
                    <th className="py-3 px-4 text-right">Saldo Awal (Rp)</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE7DE]">
                  {db.paymentMethods.map((m: PaymentMethod) => (
                    <tr key={m.id} className="hover:bg-[#FAF8F4]">
                      <td className="py-3 px-4 font-bold text-[#181715]">{m.name}</td>
                      <td className="py-3 px-4">
                        <Badge color={m.type === 'credit' ? 'amber' : 'blue'}>
                          {m.type.toUpperCase()}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-[#6C665E]">{m.accountInfo || '-'}</td>
                      <td className="py-3 px-4 text-[#6C665E] whitespace-nowrap">
                        {m.type === 'credit'
                          ? '-'
                          : formatDateID(
                              m.openingBalanceDate || db.profile.initialCapitalDate || todayISO()
                            )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-[#2C553A] tabular-nums whitespace-nowrap">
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
                                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-[#E8F0EA] text-[#234B31] border border-[#CBE0D1] hover:bg-[#dce9df] cursor-pointer mr-1"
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

      {/* Master Customer + Alamat + Multi-Departemen */}
      {activeSection === 'customers' && (
        <div className="bg-white rounded-2xl border border-[#E2DCD2] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F9F7F3] border-b border-[#E2DCD2] text-[11px] uppercase text-[#6C665E]">
                  <th className="py-3 px-4 text-left">Nama Customer</th>
                  <th className="py-3 px-4 text-left">Daftar Departemen (Alamat Sama)</th>
                  <th className="py-3 px-4 text-left">Alamat</th>
                  <th className="py-3 px-4 text-left">Telepon</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE7DE]">
                {db.customers.map((c: Customer) => {
                  const depts =
                    c.departments && c.departments.length > 0
                      ? c.departments
                      : c.defaultDepartment
                        ? [c.defaultDepartment]
                        : [];
                  return (
                    <tr key={c.id} className="hover:bg-[#FAF8F4]">
                      <td className="py-3 px-4 font-bold text-[#181715] whitespace-nowrap">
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
                            <span className="text-xs text-[#8A8379]">Belum diatur</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#47423B] max-w-xs">
                        {c.address || '-'}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-[#6C665E] whitespace-nowrap">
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

      {/* Master Supplier + Alamat */}
      {activeSection === 'suppliers' && (
        <div className="bg-white rounded-2xl border border-[#E2DCD2] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F9F7F3] border-b border-[#E2DCD2] text-[11px] uppercase text-[#6C665E]">
                  <th className="py-3 px-4 text-left">Nama Supplier / Lapak</th>
                  <th className="py-3 px-4 text-left">Alamat Supplier</th>
                  <th className="py-3 px-4 text-left">Kontak / PIC</th>
                  <th className="py-3 px-4 text-left">Catatan</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE7DE]">
                {(db.suppliers || []).map((s: Supplier) => (
                  <tr key={s.id} className="hover:bg-[#FAF8F4]">
                    <td className="py-3 px-4 font-bold text-[#181715]">{s.name}</td>
                    <td className="py-3 px-4 text-xs text-[#47423B] max-w-xs">
                      <span className="inline-flex items-start gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#8A8379] shrink-0 mt-0.5" />
                        {s.address || '-'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <p className="font-semibold text-[#181715]">{s.contactPerson || '-'}</p>
                      <p className="font-mono text-[#6C665E]">{s.phone || ''}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#6C665E] max-w-xs truncate">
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
        <div className="bg-white rounded-2xl border border-[#E2DCD2] overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F9F7F3] border-b border-[#E2DCD2] text-[11px] uppercase text-[#6C665E]">
                <th className="py-3 px-4 text-left">Nama Satuan</th>
                <th className="py-3 px-4 text-left">Keterangan Penggunaan</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE7DE]">
              {db.units.map((u: UnitItem) => (
                <tr key={u.id} className="hover:bg-[#FAF8F4]">
                  <td className="py-3 px-4">
                    <Badge color="indigo">{u.name}</Badge>
                  </td>
                  <td className="py-3 px-4 text-[#6C665E]">{u.description}</td>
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
        <div className="bg-white rounded-2xl border border-[#E2DCD2] overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F9F7F3] border-b border-[#E2DCD2] text-[11px] uppercase text-[#6C665E]">
                <th className="py-3 px-4 text-left">Nama Departemen</th>
                <th className="py-3 px-4 text-left">Deskripsi</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE7DE]">
              {db.departments.map((d: Department) => (
                <tr key={d.id} className="hover:bg-[#FAF8F4]">
                  <td className="py-3 px-4 font-bold text-[#181715]">{d.name}</td>
                  <td className="py-3 px-4 text-[#6C665E]">{d.description || '-'}</td>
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
        <div className="bg-white rounded-2xl border border-[#E2DCD2] overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F9F7F3] border-b border-[#E2DCD2] text-[11px] uppercase text-[#6C665E]">
                <th className="py-3 px-4 text-left">Nama PIC</th>
                <th className="py-3 px-4 text-left">Jabatan / Peran</th>
                <th className="py-3 px-4 text-left">No. HP</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE7DE]">
              {db.pics.map((p: PicPerson) => (
                <tr key={p.id} className="hover:bg-[#FAF8F4]">
                  <td className="py-3 px-4 font-bold text-[#181715]">{p.name}</td>
                  <td className="py-3 px-4 text-[#47423B]">{p.role}</td>
                  <td className="py-3 px-4 text-[#6C665E] font-mono">{p.phone || '-'}</td>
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

      {activeSection === 'users' && (
        <div className="bg-white rounded-2xl border border-[#E2DCD2] overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F9F7F3] border-b border-[#E2DCD2] text-[11px] uppercase text-[#6C665E]">
                <th className="py-3 px-4 text-left">Username</th>
                <th className="py-3 px-4 text-left">Nama Lengkap</th>
                <th className="py-3 px-4 text-left">Role / Jabatan</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE7DE]">
              {(db.users || []).map((u: UserAccount) => (
                <tr key={u.id} className="hover:bg-[#FAF8F4]">
                  <td className="py-3 px-4 font-mono font-bold text-[#181715]">{u.username}</td>
                  <td className="py-3 px-4 font-semibold">{u.fullName}</td>
                  <td className="py-3 px-4">
                    <Badge color="slate">{u.role}</Badge>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <ActionButtons
                      onView={() =>
                        setViewObj({ username: u.username, fullName: u.fullName, role: u.role })
                      }
                      onEdit={() => openEdit(u as unknown as Record<string, unknown>)}
                      onDelete={() =>
                        setDeleteTarget({ col: 'users', id: u.id, label: u.username })
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Profil Toko & Upload Logo Toko */}
      {activeSection === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="bg-white rounded-2xl border border-[#E2DCD2] p-6 space-y-5 max-w-3xl"
        >
          {/* Logo Toko Uploader */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 rounded-xl bg-[#F9F7F3] border border-[#E2DCD2]">
            <img
              src={profileForm.logoUrl || '/store-logo-default.svg'}
              alt="Logo Toko"
              className="w-20 h-20 rounded-xl object-contain bg-white border border-[#DCD5C9] p-1.5 shrink-0"
            />
            <div className="flex-1">
              <p className="text-sm font-bold text-[#181715]">Logo Toko / Perusahaan</p>
              <p className="text-xs text-[#6C665E] mt-0.5">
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
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#181715] text-white hover:bg-[#2F2C28] cursor-pointer"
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
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#DCD5C9] bg-white text-[#6C665E] hover:text-[#181715] cursor-pointer"
                  >
                    Pakai Logo Default
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                Nama Toko / Perusahaan (Kop Invoice)
              </label>
              <input
                value={profileForm.storeName}
                onChange={(e) => setProfileForm({ ...profileForm, storeName: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">Tagline</label>
              <input
                value={profileForm.tagline}
                onChange={(e) => setProfileForm({ ...profileForm, tagline: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">Alamat</label>
              <input
                value={profileForm.address}
                onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                No. Telepon
              </label>
              <input
                value={profileForm.phone}
                onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">Email</label>
              <input
                value={profileForm.email}
                onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                Informasi Rekening Pembayaran (Muncul di Invoice)
              </label>
              <input
                value={profileForm.bankInfo}
                onChange={(e) => setProfileForm({ ...profileForm, bankInfo: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                Nama Penandatangan Invoice
              </label>
              <input
                value={profileForm.signerName}
                onChange={(e) => setProfileForm({ ...profileForm, signerName: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">Jabatan</label>
              <input
                value={profileForm.signerTitle}
                onChange={(e) => setProfileForm({ ...profileForm, signerTitle: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#ECE7DE]">
            <button
              type="button"
              onClick={() => setResetConfirm(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl border border-[#F2C9C9] text-[#9E2A2B] hover:bg-[#FCECEC] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Database (Kosongkan)
            </button>
            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl bg-[#181715] text-white hover:bg-[#2F2C28] cursor-pointer"
            >
              <Save className="w-4 h-4" /> {savingProfile ? 'Menyimpan...' : 'Simpan Profil'}
            </button>
          </div>
        </form>
      )}

      {activeSection === 'transactions' && (
        <TransactionHistoryPanel
          onAfterRollback={(msg, type) => onAfterRollback?.(msg, type)}
        />
      )}

      {/* Modal Add / Edit Master */}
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
              className="px-4 py-2 text-sm rounded-xl border border-[#DCD5C9] text-[#47423B] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              form="master-form"
              className="px-5 py-2 text-sm font-semibold rounded-xl bg-[#181715] text-white hover:bg-[#2F2C28] cursor-pointer"
            >
              Simpan
            </button>
          </>
        }
      >
        <form id="master-form" onSubmit={handleSaveMaster} className="space-y-3.5">
          {activeSection !== 'users' && (
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">Nama *</label>
              <input
                required
                value={String(formData.name || '')}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
              />
            </div>
          )}

          {(activeSection === 'units' || activeSection === 'departments') && (
            <div>
              <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                Keterangan / Deskripsi
              </label>
              <input
                value={String(formData.description || '')}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
              />
            </div>
          )}

          {activeSection === 'customers' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                  Alamat Customer (Otomatis berlaku untuk semua departemen) *
                </label>
                <textarea
                  required
                  rows={2}
                  value={String(formData.address || '')}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  placeholder="Contoh: Jl. Aipda KS Tubun No. 7, Jakarta Barat"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6C665E] mb-1">Telepon</label>
                <input
                  value={String(formData.phone || '')}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  placeholder="Contoh: 021-5361777"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
                />
              </div>

              {/* Multi-Departemen Manual Ketik */}
              <div className="p-3.5 rounded-xl bg-[#F9F7F3] border border-[#E2DCD2] space-y-2.5">
                <label className="block text-xs font-bold text-[#181715]">
                  Daftar Departemen Customer (Ketik manual — bisa banyak departemen)
                </label>
                <p className="text-[11px] text-[#6C665E]">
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
                    placeholder="Ketik nama departemen (misal: Kitchen, Banquet, Pantry)..."
                    className="flex-1 px-3 py-2 text-xs rounded-xl border border-[#DCD5C9] bg-white"
                  />
                  <button
                    type="button"
                    onClick={addDepartmentTag}
                    className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-[#2C553A] text-white hover:bg-[#21422C] cursor-pointer shrink-0"
                  >
                    + Tambah
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {((formData.departments as string[]) || []).map((dept) => (
                    <span
                      key={dept}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#E8F0EA] text-[#234B31] border border-[#CBE0D1] text-xs font-semibold"
                    >
                      {dept}
                      <button
                        type="button"
                        onClick={() => removeDepartmentTag(dept)}
                        className="hover:text-[#9E2A2B] cursor-pointer"
                        title="Hapus departemen"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                  {((formData.departments as string[]) || []).length === 0 && (
                    <span className="text-[11px] text-[#8A8379] italic">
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
                <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                  Alamat Supplier / Lapak *
                </label>
                <textarea
                  required
                  rows={2}
                  value={String(formData.address || '')}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  placeholder="Contoh: Pasar Induk Kramat Jati Los B No. 14, Jakarta Timur"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                    Nama Kontak / Pemilik
                  </label>
                  <input
                    value={String(formData.contactPerson || '')}
                    onChange={(e) => setFormData({ ...formData, contactPerson: e.target.value })}
                    placeholder="Contoh: H. Ahmad"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                    No. Telepon / WA
                  </label>
                  <input
                    value={String(formData.phone || '')}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="0812-xxxx-xxxx"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6C665E] mb-1">Catatan</label>
                <input
                  value={String(formData.notes || '')}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  placeholder="Spesialisasi barang / syarat tempo..."
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
                />
              </div>
            </>
          )}

          {activeSection === 'pics' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                  Jabatan / Peran *
                </label>
                <input
                  required
                  value={String(formData.role || '')}
                  onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6C665E] mb-1">No. HP</label>
                <input
                  value={String(formData.phone || '')}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
                />
              </div>
            </>
          )}

          {activeSection === 'users' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                  Username *
                </label>
                <input
                  required
                  value={String(formData.username || '')}
                  onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[#DCD5C9]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                  Password *
                </label>
                <input
                  required
                  type="text"
                  value={String(formData.password || '')}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-[#DCD5C9]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                  Nama Lengkap *
                </label>
                <input
                  required
                  value={String(formData.fullName || '')}
                  onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                  Jabatan / Role *
                </label>
                <input
                  required
                  value={String(formData.role || '')}
                  onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
                />
              </div>
            </>
          )}

          {activeSection === 'paymentMethods' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-[#6C665E] mb-1">Tipe *</label>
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
                <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                  Info Rekening / Keterangan
                </label>
                <input
                  value={String(formData.accountInfo || '')}
                  onChange={(e) => setFormData({ ...formData, accountInfo: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
                />
              </div>
              {formData.type !== 'credit' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-[#6C665E] mb-1">
                      Saldo Awal (Rp)
                    </label>
                    <CurrencyInput
                      value={Number(formData.openingBalance) || 0}
                      onChange={(val) => setFormData({ ...formData, openingBalance: val })}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#6C665E] mb-1">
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
                      className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD5C9]"
                    />
                  </div>
                </>
              )}
            </>
          )}
        </form>
      </Modal>

      {/* Modal Detail */}
      <Modal open={!!viewObj} onClose={() => setViewObj(null)} title="Detail Master Data" size="sm">
        {viewObj && (
          <div className="divide-y divide-[#ECE7DE] border border-[#E2DCD2] rounded-xl px-4 text-sm">
            {Object.entries(viewObj)
              .filter(([k]) => k !== 'id' && k !== 'createdAt' && k !== 'password')
              .map(([k, v]) => (
                <div key={k} className="py-2.5 flex justify-between gap-4">
                  <span className="text-[#6C665E] capitalize">{k}</span>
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
