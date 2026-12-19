import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard,
  ShoppingBag,
  Truck,
  Wallet,
  Settings,
  Menu,
  X,
  AlertCircle,
  ChevronDown,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import { api, type CollectionKey } from './api';
import {
  isMasterRole,
  type DatabaseState,
  type OrderPaymentSummary,
  type PaymentRecord,
  type Product,
  type SalesOrder,
  type StockOpname,
  type StockPurchase,
  type StoreExpense,
  type StoreProfile,
  type SupplierPaymentRecord,
} from '../shared/types';
import {
  computeBalanceSheet,
  computeFifoInventory,
  computeOrderSummaries,
  computePurchaseSummaries,
} from '../shared/financeEngine';
import { todayISO } from '../shared/formatters';
import {
  patchCreateInState,
  patchDeleteInState,
  patchProfileInState,
  patchUpdateInState,
} from './lib/statePatch';
import { subscribeSupabaseRealtime } from './lib/realtimeSync';
import { DashboardPage } from './pages/DashboardPage';
import { OrdersPage } from './pages/OrdersPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { PurchasesPage } from './pages/PurchasesPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { InventoryPage } from './pages/InventoryPage';
import { OpnamePage } from './pages/OpnamePage';
import { CashFlowPage } from './pages/CashFlowPage';
import { BalanceSheetPage } from './pages/BalanceSheetPage';
import { ExportPage } from './pages/ExportPage';
import { CatalogPage } from './pages/CatalogPage';
import { SettingsPage, type SettingsSection } from './pages/SettingsPage';
import { InvoiceModal } from './components/InvoiceModal';
import { KwitansiModal } from './components/KwitansiModal';
import { EntryLoadingScreen } from './components/EntryLoadingScreen';
import {
  CrudFeedbackPopup,
  type CrudPopupKind,
  type CrudPopupState,
} from './components/CrudFeedbackPopup';
import { LoginPage, DaysheetCopyright, type AuthSession } from './pages/LoginPage';

const AUTH_STORAGE_KEY = 'segarledger_auth_user';
const MASTER_ONLY_TABS = new Set([
  'settings_paymentMethods',
  'settings_users',
  'settings_transactions',
  'expenses',
  'cashflow',
  'balance',
  'export',
]);

interface NavGroup {
  id: string;
  label: string;
  icon: React.ReactNode;
  children: { key: string; label: string; badge?: number }[];
}

const DEFAULT_TITLES: Record<CrudPopupKind, string> = {
  create: 'Data Berhasil Ditambahkan',
  update: 'Perubahan Berhasil Disimpan',
  delete: 'Data Berhasil Dihapus',
  rollback: 'Data Berhasil Dipulihkan',
  sync: 'Sinkronisasi Realtime',
  error: 'Proses Gagal',
};

export function App() {
  const [authUser, setAuthUser] = useState<AuthSession | null>(() => {
    try {
      const saved = localStorage.getItem(AUTH_STORAGE_KEY);
      if (!saved) return null;
      const parsed = JSON.parse(saved) as AuthSession;
      if (!parsed?.id || !parsed?.username || !parsed?.token) {
        localStorage.removeItem(AUTH_STORAGE_KEY);
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  });
  const [publicProfile, setPublicProfile] = useState<StoreProfile | null>(null);
  const [db, setDb] = useState<DatabaseState | null>(null);
  const [booting, setBooting] = useState(true);
  const [entryLoading, setEntryLoading] = useState<{
    active: boolean;
    mode: 'boot' | 'entering';
    stage: number;
    user?: AuthSession;
  }>({ active: true, mode: 'boot', stage: 1 });
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [syncChecking, setSyncChecking] = useState(false);

  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    penjualan: true,
    gudang: true,
    keuangan: true,
    pengaturan: false,
  });

  const [invoiceTarget, setInvoiceTarget] = useState<OrderPaymentSummary | null>(null);
  const [kwitansiTarget, setKwitansiTarget] = useState<{
    payment: PaymentRecord;
    summary?: OrderPaymentSummary;
  } | null>(null);
  const [preselectedOrderId, setPreselectedOrderId] = useState<string | null>(null);
  const [popup, setPopup] = useState<CrudPopupState | null>(null);
  const popupIdRef = useRef(0);

  const showPopup = useCallback(
    (
      kind: CrudPopupKind,
      message: string,
      opts?: { title?: string; undoTxId?: string; durationMs?: number }
    ) => {
      popupIdRef.current += 1;
      setPopup({
        id: popupIdRef.current,
        kind,
        title: opts?.title || DEFAULT_TITLES[kind],
        message,
        undoTxId: opts?.undoTxId,
        durationMs: opts?.durationMs,
      });
    },
    []
  );

  const fetchStateIfChanged = useCallback(
    async (opts?: { force?: boolean; silent?: boolean }): Promise<boolean> => {
      try {
        const res = await api.getState({ force: opts?.force });
        if (res.changed && res.data) {
          setDb(res.data);
          setPublicProfile(res.data.profile);
          setError(null);
          return true;
        }
        setError(null);
        return false;
      } catch (err) {
        if (!opts?.silent) {
          setError(err instanceof Error ? err.message : 'Gagal memuat data dari server.');
        }
        return false;
      }
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!authUser) {
          setEntryLoading({ active: true, mode: 'boot', stage: 2 });
          const prof = await api.getPublicProfile().catch(() => ({ changed: false, data: null }));
          if (!cancelled && prof.data) setPublicProfile(prof.data);
          if (!cancelled) {
            setBooting(false);
            setEntryLoading((prev) => ({ ...prev, active: false, stage: 4 }));
          }
          return;
        }

        setEntryLoading({ active: true, mode: 'boot', stage: 1, user: authUser });
        await new Promise((r) => setTimeout(r, 140));
        if (cancelled) return;
        setEntryLoading({ active: true, mode: 'boot', stage: 2, user: authUser });
        await fetchStateIfChanged({ force: true });
        if (cancelled) return;
        setEntryLoading({ active: true, mode: 'boot', stage: 3, user: authUser });
        await new Promise((r) => setTimeout(r, 180));
        if (cancelled) return;
        setEntryLoading({ active: true, mode: 'boot', stage: 4, user: authUser });
        await new Promise((r) => setTimeout(r, 180));
      } finally {
        if (!cancelled) {
          setBooting(false);
          setEntryLoading((prev) => ({ ...prev, active: false }));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!authUser) return;

    const unsubscribe = subscribeSupabaseRealtime({
      onStatusChange: () => {},
      onExternalChange: async (evt) => {
        const changed = await fetchStateIfChanged({ force: false, silent: true });
        if (changed) {
          showPopup(
            'sync',
            `Perubahan terbaru pada tabel ${evt.table} otomatis disinkronkan.`,
            { durationMs: 2400 }
          );
        }
      },
    });

    return unsubscribe;
  }, [authUser, fetchStateIfChanged, showPopup]);

  useEffect(() => {
    if (!authUser || !db?.users?.length) return;
    const latest = db.users.find(
      (u) =>
        u.id === authUser.id ||
        u.username.trim().toLowerCase() === authUser.username.trim().toLowerCase()
    );
    if (
      latest &&
      (latest.username !== authUser.username ||
        latest.role !== authUser.role ||
        latest.fullName !== authUser.fullName)
    ) {
      const synced: AuthSession = {
        ...authUser,
        id: latest.id,
        username: latest.username,
        fullName: latest.fullName,
        role: latest.role,
      };
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(synced));
      setAuthUser(synced);
    }
  }, [authUser, db?.users]);

  const canViewFinance = isMasterRole(authUser?.role);

  useEffect(() => {
    if (authUser && !canViewFinance && MASTER_ONLY_TABS.has(activeTab)) {
      setActiveTab('dashboard');
    }
  }, [authUser, canViewFinance, activeTab]);

  const fifo = useMemo(() => (db ? computeFifoInventory(db) : null), [db]);
  const orderSummaries = useMemo(
    () => (db && fifo ? computeOrderSummaries(db, fifo) : []),
    [db, fifo]
  );
  const purchaseSummaries = useMemo(
    () => (db ? computePurchaseSummaries(db) : []),
    [db]
  );
  const balanceSheet = useMemo(
    () => (db ? computeBalanceSheet(db, todayISO()) : null),
    [db]
  );

  const handleManualSyncCheck = async () => {
    setSyncChecking(true);
    try {
      const changed = await fetchStateIfChanged({ force: false, silent: true });
      if (changed) {
        showPopup('sync', 'Data terbaru dari Supabase berhasil disinkronkan.', {
          durationMs: 3200,
        });
      } else {
        showPopup('sync', 'Data sudah paling baru (304 — tidak ada perubahan di Supabase).', {
          title: 'Sudah Tersinkron',
          durationMs: 2600,
        });
      }
    } finally {
      setSyncChecking(false);
    }
  };

  const handleCreate = async (
    col: CollectionKey,
    data: Record<string, unknown>,
    msg = 'Data baru berhasil disimpan',
    rethrow = false
  ) => {
    try {
      const created = await api.createItem<Record<string, unknown>>(col, data);
      const txId = api.getLastTxId();
      setDb((prev) => (prev ? patchCreateInState(prev, col, created) : prev));
      showPopup('create', msg, { undoTxId: txId });
    } catch (err) {
      showPopup('error', err instanceof Error ? err.message : 'Gagal menyimpan data.');
      if (rethrow) throw err;
    }
  };

  const handleUpdate = async (
    col: CollectionKey,
    id: string,
    data: Record<string, unknown>,
    msg = 'Perubahan data berhasil disimpan',
    rethrow = false
  ) => {
    try {
      const updated = await api.updateItem<Record<string, unknown>>(col, id, data);
      const txId = api.getLastTxId();
      setDb((prev) => (prev ? patchUpdateInState(prev, col, id, updated) : prev));
      showPopup('update', msg, { undoTxId: txId });
    } catch (err) {
      showPopup('error', err instanceof Error ? err.message : 'Gagal memperbarui data.');
      if (rethrow) throw err;
    }
  };

  const handleDelete = async (
    col: CollectionKey,
    id: string,
    msg = 'Data berhasil dihapus dari sistem'
  ) => {
    try {
      const res = await api.deleteItem(col, id);
      const txId = res.txId || api.getLastTxId();
      setDb((prev) => (prev ? patchDeleteInState(prev, col, id) : prev));
      showPopup('delete', msg, { undoTxId: txId });
    } catch (err) {
      showPopup('error', err instanceof Error ? err.message : 'Gagal menghapus data.');
    }
  };

  const handleQuickRollback = async (txId: string) => {
    try {
      await api.rollbackTransaction(txId);
      await fetchStateIfChanged({ force: true });
      showPopup('rollback', 'Transaksi dibatalkan dan data berhasil dikembalikan seperti semula.');
    } catch (err) {
      showPopup('error', err instanceof Error ? err.message : 'Gagal melakukan rollback data.');
    }
  };

  const handleLoginSuccess = async (user: AuthSession) => {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
    api.resetSyncCache();
    setAuthUser(user);
    if (!isMasterRole(user.role) && MASTER_ONLY_TABS.has(activeTab)) {
      setActiveTab('dashboard');
    }

    setEntryLoading({ active: true, mode: 'entering', stage: 1, user });
    await new Promise((r) => setTimeout(r, 220));
    setEntryLoading({ active: true, mode: 'entering', stage: 2, user });
    await fetchStateIfChanged({ force: true });
    setEntryLoading({ active: true, mode: 'entering', stage: 3, user });
    await new Promise((r) => setTimeout(r, 260));
    setEntryLoading({ active: true, mode: 'entering', stage: 4, user });
    await new Promise((r) => setTimeout(r, 260));
    setEntryLoading((prev) => ({ ...prev, active: false }));
  };

  const handleLogout = useCallback(() => {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    api.resetSyncCache();
    setAuthUser(null);
    setDb(null);
    setEntryLoading((prev) => ({ ...prev, active: false }));
  }, []);

  useEffect(() => {
    api.setUnauthorizedHandler(handleLogout);
    return () => api.setUnauthorizedHandler(null);
  }, [handleLogout]);

  const unpaidCount = orderSummaries.filter((o) => o.remainingAmount > 0).length;
  const unpaidSupplierCount = purchaseSummaries.filter((p) => p.remainingDebt > 0).length;
  const lowActiveStockCount =
    fifo?.inventoryList.filter(
      (i) => i.status !== 'AMAN' && (i.totalInQty > 0 || i.totalOutQty > 0)
    ).length || 0;

  const navGroups: NavGroup[] = [
    {
      id: 'penjualan',
      label: 'Penjualan & Tagihan',
      icon: <ShoppingBag className="w-4 h-4" />,
      children: [
        { key: 'orders', label: 'Pesanan Customer (PO/PR)' },
        { key: 'payments_tagihan', label: 'Tagihan & Invoice', badge: unpaidCount || undefined },
        { key: 'payments_riwayat', label: 'Pembayaran & Kwitansi' },
      ],
    },
    {
      id: 'gudang',
      label: 'Gudang & Pembelian',
      icon: <Truck className="w-4 h-4" />,
      children: [
        {
          key: 'purchases_belanja',
          label: 'Belanja Stok & Utang',
          badge: unpaidSupplierCount || undefined,
        },
        { key: 'purchases_bayar', label: 'Riwayat Bayar Supplier' },
        {
          key: 'inventory',
          label: 'Stok Gudang (FIFO)',
          badge: lowActiveStockCount || undefined,
        },
        { key: 'opname', label: 'Stok Opname (SO)' },
      ],
    },
    ...(canViewFinance
      ? [
          {
            id: 'keuangan',
            label: 'Keuangan & Laporan',
            icon: <Wallet className="w-4 h-4" />,
            children: [
              { key: 'settings_paymentMethods', label: 'Saldo Awal & Payment' },
              { key: 'expenses', label: 'Pengeluaran Toko' },
              { key: 'cashflow', label: 'Arus Kas (Cash Flow)' },
              { key: 'balance', label: 'Neraca Simple' },
              { key: 'export', label: 'Download Laporan' },
            ],
          },
        ]
      : []),
    {
      id: 'pengaturan',
      label: 'Pengaturan & Master',
      icon: <Settings className="w-4 h-4" />,
      children: [
        { key: 'catalog', label: 'Katalog Barang' },
        { key: 'settings_customers', label: 'Customer & Departemen' },
        { key: 'settings_customerPrices', label: 'Harga Jual Per Customer' },
        { key: 'settings_suppliers', label: 'Master Supplier' },
        { key: 'settings_units', label: 'Master Satuan' },
        { key: 'settings_pics', label: 'Master PIC' },
        ...(canViewFinance ? [{ key: 'settings_users', label: 'Akun Login (Master)' }] : []),
        { key: 'settings_profile', label: 'Profil & Logo Toko' },
        ...(canViewFinance
          ? [{ key: 'settings_transactions', label: 'Transaksi & Rollback' }]
          : []),
      ],
    },
  ];

  const navigateTo = useCallback(
    (tabKey: string) => {
      if (!canViewFinance && MASTER_ONLY_TABS.has(tabKey)) {
        setActiveTab('dashboard');
        setSidebarOpen(false);
        return;
      }
      setActiveTab(tabKey);
      setSidebarOpen(false);
      const parent = navGroups.find((g) => g.children.some((c) => c.key === tabKey));
      if (parent) {
        setExpandedGroups((prev) => ({ ...prev, [parent.id]: true }));
      }
    },
    [canViewFinance]
  );

  const toggleGroup = (groupId: string) => {
    setExpandedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  if (entryLoading.active || (booting && authUser)) {
    return (
      <EntryLoadingScreen
        profile={db?.profile || publicProfile}
        userName={entryLoading.user?.fullName || authUser?.fullName}
        userRole={entryLoading.user?.role || authUser?.role}
        stage={entryLoading.stage}
        mode={entryLoading.mode}
      />
    );
  }

  if (!authUser) {
    return (
      <LoginPage
        profile={publicProfile || db?.profile || null}
        onLoginSuccess={handleLoginSuccess}
      />
    );
  }

  if (error || !db || !fifo || !balanceSheet) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-4">
        <div className="bg-white border border-[#FECACA] rounded-2xl p-6 max-w-md text-center space-y-3 shadow-sm">
          <AlertCircle className="w-10 h-10 text-[#DC2626] mx-auto" />
          <h2 className="text-lg font-bold text-[#0F172A]">Koneksi Server Terputus</h2>
          <p className="text-sm text-[#64748B]">{error || 'Tidak dapat memuat database.'}</p>
          <button
            onClick={() => fetchStateIfChanged({ force: true })}
            className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#059669] hover:bg-[#047857] text-white cursor-pointer transition"
          >
            Coba Lagi
          </button>
        </div>
      </div>
    );
  }

  const settingsSection: SettingsSection | null = activeTab.startsWith('settings_')
    ? (activeTab.replace('settings_', '') as SettingsSection)
    : null;

  return (
    <div className="min-h-screen w-full flex bg-[#F8FAFC] text-[#0F172A]">
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-[#0F172A]/50 backdrop-blur-[2px] z-[35] lg:hidden"
        />
      )}

      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-72 shrink-0 bg-[#0C1117] text-[#E2E8F0] border-r border-white/[0.07] flex flex-col transition-transform duration-200 no-print ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="px-5 py-5 border-b border-white/[0.07] flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={db.profile.logoUrl || '/store-logo-default.svg'}
              alt={db.profile.storeName}
              className="w-10 h-10 rounded-xl object-contain bg-white/[0.06] border border-white/[0.1] p-0.5 shrink-0"
            />
            <div className="min-w-0">
              <h1 className="text-base font-bold text-white tracking-tight leading-tight truncate">
                {db.profile.storeName}
              </h1>
              <p className="text-[11px] text-[#94A3B8] mt-0.5 font-mono">
                segarledger<span className="text-[#10B981]">.</span>
              </p>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-white/[0.06]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1.5">
          <button
            onClick={() => navigateTo('dashboard')}
            className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition cursor-pointer ${
              activeTab === 'dashboard'
                ? 'bg-white text-[#0F172A] shadow-sm'
                : 'text-[#CBD5E1] hover:bg-white/[0.06] hover:text-white'
            }`}
          >
            <LayoutDashboard
              className={`w-4 h-4 ${activeTab === 'dashboard' ? 'text-[#059669]' : 'text-[#94A3B8]'}`}
            />
            <span>Dashboard</span>
          </button>

          <div className="my-2 border-t border-white/[0.07]" />

          {navGroups.map((group) => {
            const isOpen = !!expandedGroups[group.id];
            const hasActiveChild = group.children.some((c) => c.key === activeTab);
            const totalBadge = group.children.reduce((s, c) => s + (c.badge || 0), 0);

            return (
              <div key={group.id} className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition cursor-pointer ${
                    hasActiveChild && !isOpen
                      ? 'bg-white/[0.08] text-white'
                      : 'text-[#CBD5E1] hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <span className={hasActiveChild ? 'text-[#10B981]' : 'text-[#64748B]'}>
                      {group.icon}
                    </span>
                    <span className="truncate">{group.label}</span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {!isOpen && totalBadge > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-[#F59E0B]/20 text-[#FCD34D] text-[10px] font-bold">
                        {totalBadge}
                      </span>
                    )}
                    <ChevronDown
                      className={`w-4 h-4 text-[#64748B] transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-[#CBD5E1]' : ''
                      }`}
                    />
                  </span>
                </button>

                {isOpen && (
                  <div className="ml-5 pl-3 border-l border-white/[0.08] space-y-0.5 py-1">
                    {group.children.map((child) => {
                      const active = activeTab === child.key;
                      return (
                        <button
                          key={child.key}
                          onClick={() => navigateTo(child.key)}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-[13px] transition cursor-pointer ${
                            active
                              ? 'bg-[#10B981]/15 text-[#34D399] font-semibold border border-[#10B981]/25'
                              : 'text-[#94A3B8] hover:text-white hover:bg-white/[0.05] font-medium'
                          }`}
                        >
                          <span className="truncate">{child.label}</span>
                          {child.badge !== undefined && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                                active
                                  ? 'bg-[#10B981] text-white'
                                  : 'bg-[#F59E0B]/20 text-[#FCD34D]'
                              }`}
                            >
                              {child.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/[0.07] bg-white/[0.02] flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <p className="font-bold text-white truncate">{authUser.fullName}</p>
            <p
              className={`truncate mt-0.5 font-mono text-[11px] font-semibold ${
                canViewFinance ? 'text-[#34D399]' : 'text-[#94A3B8]'
              }`}
            >
              {authUser.role}
            </p>
          </div>
          <button
            onClick={handleLogout}
            className="p-2 rounded-lg text-[#94A3B8] hover:text-white hover:bg-white/[0.08] transition cursor-pointer shrink-0"
            title="Keluar (Logout)"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="lg:hidden sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-[#E2E8F0] px-4 py-3 flex items-center justify-between no-print">
          <button
            onClick={() => setSidebarOpen(true)}
            className="p-2 rounded-xl border border-[#CBD5E1] text-[#0F172A] hover:bg-[#F8FAFC]"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-bold text-[#0F172A] text-base tracking-tight">
            segarledger<span className="text-[#059669]">.</span>
          </span>
          <button
            type="button"
            disabled={syncChecking}
            onClick={handleManualSyncCheck}
            className="p-2 rounded-xl border border-[#CBD5E1] text-[#059669] hover:bg-[#ECFDF5]"
            title="Cek Sinkronisasi"
          >
            <RefreshCw className={`w-4 h-4 ${syncChecking ? 'animate-spin' : ''}`} />
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-20 max-w-[1440px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardPage
              db={db}
              orderSummaries={orderSummaries}
              inventoryList={fifo.inventoryList}
              balanceSheet={balanceSheet}
              opnameBreakdownById={fifo.opnameBreakdownById}
              opnameItemImpactByKey={fifo.opnameItemImpactByKey}
              canViewFinance={canViewFinance}
              onNavigate={navigateTo}
            />
          )}

          {activeTab === 'orders' && (
            <OrdersPage
              db={db}
              orderSummaries={orderSummaries}
              inventoryByProduct={fifo.inventoryByProduct}
              canViewFinance={canViewFinance}
              onCreateOrder={(o: Partial<SalesOrder>) =>
                handleCreate(
                  'orders',
                  o as Record<string, unknown>,
                  'Pesanan baru berhasil disimpan',
                  true
                )
              }
              onUpdateOrder={(id, o: Partial<SalesOrder>) =>
                handleUpdate(
                  'orders',
                  id,
                  o as Record<string, unknown>,
                  'Pesanan berhasil diperbarui',
                  true
                )
              }
              onDeleteOrder={(id) =>
                handleDelete('orders', id, 'Pesanan & pembayaran terkait dihapus')
              }
              onOpenInvoice={(s) => setInvoiceTarget(s)}
              onQuickPay={(s) => {
                setPreselectedOrderId(s.order.id);
                navigateTo('payments_tagihan');
              }}
            />
          )}

          {(activeTab === 'payments_tagihan' || activeTab === 'payments_riwayat') && (
            <PaymentsPage
              viewMode={activeTab === 'payments_tagihan' ? 'tagihan' : 'riwayat'}
              db={db}
              orderSummaries={orderSummaries}
              preselectedOrderId={preselectedOrderId}
              onClearPreselected={() => setPreselectedOrderId(null)}
              onCreatePayment={(p: Partial<PaymentRecord>) =>
                handleCreate(
                  'payments',
                  p as Record<string, unknown>,
                  'Pembayaran berhasil dicatat'
                )
              }
              onUpdatePayment={(id, p: Partial<PaymentRecord>) =>
                handleUpdate(
                  'payments',
                  id,
                  p as Record<string, unknown>,
                  'Pembayaran diperbarui'
                )
              }
              onDeletePayment={(id) => handleDelete('payments', id, 'Pembayaran dihapus')}
              onOpenInvoice={(s) => setInvoiceTarget(s)}
              onOpenKwitansi={(payment, summary) => setKwitansiTarget({ payment, summary })}
            />
          )}

          {(activeTab === 'purchases_belanja' || activeTab === 'purchases_bayar') && (
            <PurchasesPage
              viewMode={activeTab === 'purchases_belanja' ? 'belanja' : 'bayar_supplier'}
              db={db}
              purchaseSummaries={purchaseSummaries}
              onCreatePurchase={async (p: Partial<StockPurchase>, payImmediately?: boolean) => {
                try {
                  const created = await api.createItem<StockPurchase>(
                    'purchases',
                    p as Record<string, unknown>
                  );
                  const purchaseTxId = api.getLastTxId();
                  let createdSp: SupplierPaymentRecord | null = null;
                  if (payImmediately && created.totalAmount > 0) {
                    const ym = todayISO().slice(0, 7).replace('-', '');
                    const spCount = (db.supplierPayments || []).length + 1;
                    createdSp = await api.createItem<SupplierPaymentRecord>('supplierPayments', {
                      voucherNumber: `BYR-SUP-${ym}-${String(spCount).padStart(3, '0')}`,
                      purchaseId: created.id,
                      invoiceNumber: created.invoiceNumber,
                      supplierName: created.supplierName,
                      paymentDate: created.purchaseDate,
                      amount: created.totalAmount,
                      paymentMethod: created.paymentMethod,
                      pic: created.pic,
                      notes: `Pelunasan langsung nota ${created.invoiceNumber}`,
                    });
                  }
                  setDb((prev) => {
                    if (!prev) return prev;
                    let next = patchCreateInState(prev, 'purchases', created);
                    if (createdSp) next = patchCreateInState(next, 'supplierPayments', createdSp);
                    return next;
                  });
                  showPopup(
                    'create',
                    payImmediately
                      ? 'Belanja stok & pelunasan supplier berhasil disimpan'
                      : 'Belanja stok dicatat (masuk daftar Utang Supplier)',
                    { undoTxId: purchaseTxId }
                  );
                } catch (err) {
                  showPopup(
                    'error',
                    err instanceof Error ? err.message : 'Gagal menyimpan belanja stok.'
                  );
                }
              }}
              onUpdatePurchase={(id, p: Partial<StockPurchase>) =>
                handleUpdate(
                  'purchases',
                  id,
                  p as Record<string, unknown>,
                  'Belanja stok diperbarui'
                )
              }
              onDeletePurchase={(id) =>
                handleDelete('purchases', id, 'Belanja stok & pembayaran terkait dihapus')
              }
              onCreateSupplierPayment={(sp: Partial<SupplierPaymentRecord>) =>
                handleCreate(
                  'supplierPayments',
                  sp as Record<string, unknown>,
                  'Pembayaran ke supplier berhasil dicatat'
                )
              }
              onUpdateSupplierPayment={(id, sp: Partial<SupplierPaymentRecord>) =>
                handleUpdate(
                  'supplierPayments',
                  id,
                  sp as Record<string, unknown>,
                  'Pembayaran supplier diperbarui'
                )
              }
              onDeleteSupplierPayment={(id) =>
                handleDelete('supplierPayments', id, 'Pembayaran supplier dihapus')
              }
            />
          )}

          {activeTab === 'inventory' && (
            <InventoryPage
              inventoryList={fifo.inventoryList}
              totalFifoValue={fifo.totalFifoInventoryValue}
              onNavigate={(t) =>
                navigateTo(t === 'purchases' ? 'purchases_belanja' : t)
              }
            />
          )}

          {activeTab === 'opname' && (
            <OpnamePage
              db={db}
              inventoryByProduct={fifo.inventoryByProduct}
              opnameValueImpactById={fifo.opnameValueImpactById}
              opnameBreakdownById={fifo.opnameBreakdownById}
              opnameItemImpactByKey={fifo.opnameItemImpactByKey}
              totalOpnameLoss={fifo.totalOpnameLoss}
              totalOpnameGain={fifo.totalOpnameGain}
              onCreateOpname={(o: Partial<StockOpname>) =>
                handleCreate(
                  'opnames',
                  o as Record<string, unknown>,
                  'Stok opname berhasil disimpan'
                )
              }
              onUpdateOpname={(id, o: Partial<StockOpname>) =>
                handleUpdate(
                  'opnames',
                  id,
                  o as Record<string, unknown>,
                  'Stok opname diperbarui'
                )
              }
              onDeleteOpname={(id) => handleDelete('opnames', id, 'Stok opname dihapus')}
            />
          )}

          {canViewFinance && activeTab === 'expenses' && (
            <ExpensesPage
              db={db}
              onCreateExpense={(e: Partial<StoreExpense>) =>
                handleCreate(
                  'expenses',
                  e as Record<string, unknown>,
                  'Pengeluaran toko berhasil dicatat'
                )
              }
              onUpdateExpense={(id, e: Partial<StoreExpense>) =>
                handleUpdate(
                  'expenses',
                  id,
                  e as Record<string, unknown>,
                  'Pengeluaran diperbarui'
                )
              }
              onDeleteExpense={(id) => handleDelete('expenses', id, 'Pengeluaran dihapus')}
            />
          )}

          {canViewFinance && activeTab === 'cashflow' && <CashFlowPage db={db} />}

          {canViewFinance && activeTab === 'balance' && <BalanceSheetPage db={db} />}

          {canViewFinance && activeTab === 'export' && (
            <ExportPage
              db={db}
              orderSummaries={orderSummaries}
              purchaseSummaries={purchaseSummaries}
              inventoryList={fifo.inventoryList}
              opnameItemImpactByKey={fifo.opnameItemImpactByKey}
            />
          )}

          {activeTab === 'catalog' && (
            <CatalogPage
              db={db}
              onCreateProduct={async (p: Partial<Product>, customerPriceEdits) => {
                try {
                  const created = await api.createItem<Product>(
                    'products',
                    p as Record<string, unknown>
                  );
                  const prodTxId = api.getLastTxId();
                  const createdPrices: unknown[] = [];
                  if (customerPriceEdits && customerPriceEdits.length > 0) {
                    for (const cp of customerPriceEdits) {
                      if (cp.deleted) continue;
                      const saved = await api.createItem('customerPrices', {
                        customerName: cp.customerName,
                        productId: created.id,
                        productName: created.name,
                        category: created.category,
                        unit: cp.unit || created.unit,
                        sellPrice: cp.sellPrice,
                      });
                      createdPrices.push(saved);
                    }
                  }
                  setDb((prev) => {
                    if (!prev) return prev;
                    let next = patchCreateInState(prev, 'products', created);
                    for (const cp of createdPrices) {
                      next = patchCreateInState(next, 'customerPrices', cp);
                    }
                    return next;
                  });
                  showPopup(
                    'create',
                    'Barang & harga jual per customer ditambahkan ke katalog',
                    { undoTxId: prodTxId }
                  );
                } catch (err) {
                  showPopup(
                    'error',
                    err instanceof Error ? err.message : 'Gagal menambah barang ke katalog.'
                  );
                }
              }}
              onUpdateProduct={async (id, p: Partial<Product>, customerPriceEdits) => {
                try {
                  const updated = await api.updateItem<Product>(
                    'products',
                    id,
                    p as Record<string, unknown>
                  );
                  const prodTxId = api.getLastTxId();
                  const patches: Array<
                    | { kind: 'create'; item: unknown }
                    | { kind: 'update'; id: string; item: unknown }
                    | { kind: 'delete'; id: string }
                  > = [];

                  if (customerPriceEdits && customerPriceEdits.length > 0) {
                    for (const cp of customerPriceEdits) {
                      if (cp.deleted) {
                        if (cp.existingId) {
                          await api.deleteItem('customerPrices', cp.existingId);
                          patches.push({ kind: 'delete', id: cp.existingId });
                        }
                      } else if (cp.existingId) {
                        const saved = await api.updateItem('customerPrices', cp.existingId, {
                          customerName: cp.customerName,
                          productId: updated.id,
                          productName: updated.name,
                          category: updated.category,
                          unit: cp.unit || updated.unit,
                          sellPrice: cp.sellPrice,
                        });
                        patches.push({ kind: 'update', id: cp.existingId, item: saved });
                      } else {
                        const saved = await api.createItem('customerPrices', {
                          customerName: cp.customerName,
                          productId: updated.id,
                          productName: updated.name,
                          category: updated.category,
                          unit: cp.unit || updated.unit,
                          sellPrice: cp.sellPrice,
                        });
                        patches.push({ kind: 'create', item: saved });
                      }
                    }
                  }

                  setDb((prev) => {
                    if (!prev) return prev;
                    let next = patchUpdateInState(prev, 'products', id, updated);
                    for (const patch of patches) {
                      if (patch.kind === 'create') {
                        next = patchCreateInState(next, 'customerPrices', patch.item);
                      } else if (patch.kind === 'update') {
                        next = patchUpdateInState(next, 'customerPrices', patch.id, patch.item);
                      } else {
                        next = patchDeleteInState(next, 'customerPrices', patch.id);
                      }
                    }
                    return next;
                  });
                  showPopup(
                    'update',
                    'Katalog barang & harga jual per customer diperbarui',
                    { undoTxId: prodTxId }
                  );
                } catch (err) {
                  showPopup(
                    'error',
                    err instanceof Error ? err.message : 'Gagal memperbarui katalog barang.'
                  );
                }
              }}
              onDeleteProduct={(id) =>
                handleDelete('products', id, 'Barang dihapus dari katalog')
              }
            />
          )}

          {settingsSection &&
            (canViewFinance ||
              (settingsSection !== 'paymentMethods' &&
                settingsSection !== 'users' &&
                settingsSection !== 'transactions')) && (
            <SettingsPage
              activeSection={settingsSection}
              db={db}
              isMaster={canViewFinance}
              onCreate={(col, data) => handleCreate(col, data)}
              onUpdate={(col, id, data) => handleUpdate(col, id, data)}
              onDelete={(col, id) => handleDelete(col, id)}
              onUpdateProfile={async (profile: Partial<StoreProfile>) => {
                try {
                  const saved = await api.updateProfile(profile);
                  const txId = api.getLastTxId();
                  setDb((prev) => (prev ? patchProfileInState(prev, saved) : prev));
                  setPublicProfile(saved);
                  showPopup('update', 'Profil toko berhasil disimpan', { undoTxId: txId });
                } catch (err) {
                  showPopup(
                    'error',
                    err instanceof Error ? err.message : 'Gagal menyimpan profil toko.'
                  );
                }
              }}
              onResetDemo={async () => {
                try {
                  const fresh = await api.resetDatabase();
                  const txId = api.getLastTxId();
                  setDb(fresh);
                  setPublicProfile(fresh.profile);
                  showPopup(
                    'delete',
                    'Database dikosongkan. Anda bisa memulihkannya kapan saja lewat Rollback.',
                    { title: 'Database Dikosongkan', undoTxId: txId }
                  );
                } catch (err) {
                  showPopup(
                    'error',
                    err instanceof Error ? err.message : 'Gagal mereset database.'
                  );
                }
              }}
              onAfterRollback={async (msg, type = 'ok') => {
                await fetchStateIfChanged({ force: true });
                showPopup(type === 'ok' ? 'rollback' : 'error', msg);
              }}
            />
          )}
        </main>

        <DaysheetCopyright fixed withSidebarOffset />
      </div>

      <InvoiceModal
        open={!!invoiceTarget}
        onClose={() => setInvoiceTarget(null)}
        summary={invoiceTarget}
        profile={db.profile}
        customerAddress={
          invoiceTarget
            ? db.customers.find((c) => c.name === invoiceTarget.order.customerName)?.address
            : undefined
        }
      />
      <KwitansiModal
        open={!!kwitansiTarget}
        onClose={() => setKwitansiTarget(null)}
        payment={kwitansiTarget?.payment || null}
        orderSummary={kwitansiTarget?.summary}
        profile={db.profile}
      />

      <CrudFeedbackPopup
        popup={popup}
        onClose={() => setPopup(null)}
        onRollback={handleQuickRollback}
      />
    </div>
  );
}

export default App;
