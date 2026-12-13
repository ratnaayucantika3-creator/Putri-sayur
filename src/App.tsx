import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  ShoppingBag,
  Truck,
  Wallet,
  Settings,
  Menu,
  X,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  LogOut,
} from 'lucide-react';
import { api, type CollectionKey } from './api';
import type {
  DatabaseState,
  OrderPaymentSummary,
  PaymentRecord,
  Product,
  SalesOrder,
  StockOpname,
  StockPurchase,
  StoreExpense,
  StoreProfile,
  SupplierPaymentRecord,
} from '../shared/types';
import {
  computeBalanceSheet,
  computeFifoInventory,
  computeOrderSummaries,
  computePurchaseSummaries,
} from '../shared/financeEngine';
import { todayISO } from '../shared/formatters';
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
import { LoginPage, DaysheetCopyright, type AuthSession } from './pages/LoginPage';

const AUTH_STORAGE_KEY = 'segarledger_auth_user';

interface NavGroup {
  id: string;
  label: string;
  icon: React.ReactNode;
  children: { key: string; label: string; badge?: number }[];
}

export function App() {
  const [authUser, setAuthUser] = useState<AuthSession | null>(() => {
    try {
      const saved = localStorage.getItem(AUTH_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as AuthSession) : null;
    } catch {
      return null;
    }
  });
  const [db, setDb] = useState<DatabaseState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Accordion state untuk menu sidebar dengan tanda panah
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
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string; undoTxId?: string } | null>(null);

  const showToast = useCallback((text: string, type: 'ok' | 'err' = 'ok', undoTxId?: string) => {
    setToast({ text, type, undoTxId });
    setTimeout(() => setToast(null), undoTxId ? 8000 : 3400);
  }, []);

  const refreshState = useCallback(async () => {
    try {
      const data = await api.getState();
      setDb(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data dari server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshState();
  }, [refreshState]);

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

  const wrapMutation = async (fn: () => Promise<unknown>, successMsg: string) => {
    try {
      const res = await fn();
      await refreshState();
      const undoTxId =
        res && typeof res === 'object' && 'txId' in res && typeof (res as { txId?: unknown }).txId === 'string'
          ? (res as { txId: string }).txId
          : undefined;
      showToast(successMsg, 'ok', undoTxId);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Terjadi kesalahan.', 'err');
    }
  };

  const handleQuickRollback = async (txId: string) => {
    try {
      await api.rollbackTransaction(txId);
      await refreshState();
      showToast('Data berhasil dikembalikan (Rollback)', 'ok');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal rollback data.', 'err');
    }
  };

  const handleCreate = (
    col: CollectionKey,
    data: Record<string, unknown>,
    msg = 'Data berhasil ditambahkan'
  ) => wrapMutation(() => api.createItem(col, data), msg);
  const handleUpdate = (
    col: CollectionKey,
    id: string,
    data: Record<string, unknown>,
    msg = 'Perubahan berhasil disimpan'
  ) => wrapMutation(() => api.updateItem(col, id, data), msg);
  const handleDelete = (col: CollectionKey, id: string, msg = 'Data berhasil dihapus') =>
    wrapMutation(() => api.deleteItem(col, id), msg);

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
    {
      id: 'keuangan',
      label: 'Keuangan & Laporan',
      icon: <Wallet className="w-4 h-4" />,
      children: [
        { key: 'settings_paymentMethods', label: 'Saldo Awal & Payment' },
        { key: 'expenses', label: 'Pengeluaran Toko' },
        { key: 'cashflow', label: 'Arus Kas (Cash Flow)' },
        { key: 'balance', label: 'Neraca Simple' },
        { key: 'export', label: 'Download Follow-Up' },
      ],
    },
    {
      id: 'pengaturan',
      label: 'Pengaturan & Master',
      icon: <Settings className="w-4 h-4" />,
      children: [
        { key: 'catalog', label: 'Katalog Sayur & Buah' },
        { key: 'settings_customers', label: 'Customer & Departemen' },
        { key: 'settings_suppliers', label: 'Master Supplier' },
        { key: 'settings_units', label: 'Master Satuan' },
        { key: 'settings_pics', label: 'Master PIC' },
        { key: 'settings_users', label: 'Akun Login' },
        { key: 'settings_profile', label: 'Profil & Logo Toko' },
        { key: 'settings_transactions', label: 'Transaksi & Rollback' },
      ],
    },
  ];

  // Auto-expand parent group when navigating programmatically
  const navigateTo = useCallback((tabKey: string) => {
    setActiveTab(tabKey);
    setSidebarOpen(false);
    const parent = navGroups.find((g) => g.children.some((c) => c.key === tabKey));
    if (parent) {
      setExpandedGroups((prev) => ({ ...prev, [parent.id]: true }));
    }
  }, []);

  const toggleGroup = (groupId: string) => {
    setExpandedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  if (!authUser) {
    return (
      <LoginPage
        profile={db?.profile || null}
        onLoginSuccess={(user) => {
          localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
          setAuthUser(user);
        }}
      />
    );
  }

  const handleLogout = () => {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    setAuthUser(null);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F2EC]">
        <div className="text-center space-y-2">
          <p className="text-xl font-bold tracking-tight text-[#181715]">segarledger.</p>
          <p className="text-xs text-[#6C665E]">Memuat data gudang & keuangan...</p>
        </div>
      </div>
    );
  }

  if (error || !db || !fifo || !balanceSheet) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F2EC] p-4">
        <div className="bg-white border border-[#F2C9C9] rounded-2xl p-6 max-w-md text-center space-y-3">
          <AlertCircle className="w-10 h-10 text-[#9E2A2B] mx-auto" />
          <h2 className="text-lg font-bold text-[#181715]">Koneksi Server Terputus</h2>
          <p className="text-sm text-[#6C665E]">{error || 'Tidak dapat memuat database.'}</p>
          <button
            onClick={refreshState}
            className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#181715] text-white cursor-pointer"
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
    <div className="min-h-screen flex bg-[#F5F2EC] text-[#181715]">
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-[#181715]/50 z-30 lg:hidden"
        />
      )}

      {/* Left Sidebar — Foldline Deep Espresso Editorial */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-72 bg-[#181715] text-[#EFECE6] flex flex-col transition-transform duration-200 no-print ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Store Logo + Brand Header */}
        <div className="px-5 py-5 border-b border-[#2A2824] flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={db.profile.logoUrl || '/store-logo-default.svg'}
              alt={db.profile.storeName}
              className="w-10 h-10 rounded-xl object-contain bg-white/10 border border-white/15 p-0.5 shrink-0"
            />
            <div className="min-w-0">
              <h1 className="text-base font-bold text-[#F5F2EC] tracking-tight leading-tight truncate">
                {db.profile.storeName}
              </h1>
              <p className="text-[11px] text-[#9A9489] mt-0.5 font-mono">
                segarledger<span className="text-[#86B896]">.</span>
              </p>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-[#9A9489] hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation with Expandable Arrow Dropdowns */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1.5">
          {/* Top-level Dashboard */}
          <button
            onClick={() => navigateTo('dashboard')}
            className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition cursor-pointer ${
              activeTab === 'dashboard'
                ? 'bg-[#F5F2EC] text-[#181715]'
                : 'text-[#D4CEC3] hover:bg-[#24221F] hover:text-white'
            }`}
          >
            <LayoutDashboard className="w-4 h-4" />
            <span>Dashboard</span>
          </button>

          <div className="my-2 border-t border-[#2A2824]" />

          {/* Accordion Groups with Rotating Chevron Arrows */}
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
                      ? 'bg-[#262420] text-[#F5F2EC]'
                      : 'text-[#D4CEC3] hover:bg-[#24221F] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <span className={hasActiveChild ? 'text-[#86B896]' : 'text-[#9A9489]'}>
                      {group.icon}
                    </span>
                    <span className="truncate">{group.label}</span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {!isOpen && totalBadge > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-[#9A4D1A]/40 text-[#F4C29B] text-[10px] font-bold">
                        {totalBadge}
                      </span>
                    )}
                    <ChevronDown
                      className={`w-4 h-4 text-[#9A9489] transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-[#F5F2EC]' : ''
                      }`}
                    />
                  </span>
                </button>

                {isOpen && (
                  <div className="ml-5 pl-3 border-l border-[#2E2B27] space-y-0.5 py-1">
                    {group.children.map((child) => {
                      const active = activeTab === child.key;
                      return (
                        <button
                          key={child.key}
                          onClick={() => navigateTo(child.key)}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-[13px] transition cursor-pointer ${
                            active
                              ? 'bg-[#F5F2EC] text-[#181715] font-bold'
                              : 'text-[#B8B1A6] hover:text-white hover:bg-[#24221F] font-medium'
                          }`}
                        >
                          <span className="truncate">{child.label}</span>
                          {child.badge !== undefined && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                                active
                                  ? 'bg-[#181715] text-[#F5F2EC]'
                                  : 'bg-[#9A4D1A]/35 text-[#F4C29B]'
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

        {/* Footer User & Logout */}
        <div className="p-4 border-t border-[#2A2824] flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <p className="font-bold text-[#F5F2EC] truncate">{authUser.fullName}</p>
            <p className="text-[#9A9489] truncate mt-0.5">{authUser.role}</p>
          </div>
          <button
            onClick={handleLogout}
            className="p-2 rounded-lg text-[#9A9489] hover:text-white hover:bg-[#2A2824] transition cursor-pointer shrink-0"
            title="Keluar (Logout)"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="lg:hidden sticky top-0 z-20 bg-white border-b border-[#E2DCD2] px-4 py-3 flex items-center justify-between no-print">
          <button
            onClick={() => setSidebarOpen(true)}
            className="p-2 rounded-xl border border-[#DCD5C9] text-[#181715]"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-bold text-[#181715] text-base tracking-tight">
            segarledger<span className="text-[#2C553A]">.</span>
          </span>
          <span className="w-9" />
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-20 max-w-[1440px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardPage
              db={db}
              orderSummaries={orderSummaries}
              inventoryList={fifo.inventoryList}
              balanceSheet={balanceSheet}
              onNavigate={navigateTo}
            />
          )}

          {activeTab === 'orders' && (
            <OrdersPage
              db={db}
              orderSummaries={orderSummaries}
              onCreateOrder={(o: Partial<SalesOrder>) =>
                handleCreate(
                  'orders',
                  o as Record<string, unknown>,
                  'Pesanan baru berhasil disimpan'
                )
              }
              onUpdateOrder={(id, o: Partial<SalesOrder>) =>
                handleUpdate(
                  'orders',
                  id,
                  o as Record<string, unknown>,
                  'Pesanan berhasil diperbarui'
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
                await wrapMutation(
                  async () => {
                    const created = await api.createItem<StockPurchase>(
                      'purchases',
                      p as Record<string, unknown>
                    );
                    if (payImmediately && created.totalAmount > 0) {
                      const ym = todayISO().slice(0, 7).replace('-', '');
                      const spCount = (db.supplierPayments || []).length + 1;
                      await api.createItem<SupplierPaymentRecord>('supplierPayments', {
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
                  },
                  payImmediately
                    ? 'Belanja stok & pelunasan supplier berhasil disimpan'
                    : 'Belanja stok dicatat (masuk daftar Utang Supplier)'
                );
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

          {activeTab === 'expenses' && (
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

          {activeTab === 'cashflow' && <CashFlowPage db={db} />}

          {activeTab === 'balance' && <BalanceSheetPage db={db} />}

          {activeTab === 'export' && (
            <ExportPage
              db={db}
              orderSummaries={orderSummaries}
              purchaseSummaries={purchaseSummaries}
              inventoryList={fifo.inventoryList}
            />
          )}

          {activeTab === 'catalog' && (
            <CatalogPage
              db={db}
              onCreateProduct={(p: Partial<Product>) =>
                handleCreate(
                  'products',
                  p as Record<string, unknown>,
                  'Barang ditambahkan ke katalog'
                )
              }
              onUpdateProduct={(id, p: Partial<Product>) =>
                handleUpdate(
                  'products',
                  id,
                  p as Record<string, unknown>,
                  'Katalog barang diperbarui'
                )
              }
              onDeleteProduct={(id) =>
                handleDelete('products', id, 'Barang dihapus dari katalog')
              }
            />
          )}

          {settingsSection && (
            <SettingsPage
              activeSection={settingsSection}
              db={db}
              onCreate={(col, data) => handleCreate(col, data)}
              onUpdate={(col, id, data) => handleUpdate(col, id, data)}
              onDelete={(col, id) => handleDelete(col, id)}
              onUpdateProfile={(profile: Partial<StoreProfile>) =>
                wrapMutation(() => api.updateProfile(profile), 'Profil toko disimpan')
              }
              onResetDemo={() =>
                wrapMutation(() => api.resetDatabase(), 'Database dikosongkan (bisa di-rollback di menu Transaksi)')
              }
              onAfterRollback={async (msg, type = 'ok') => {
                await refreshState();
                showToast(msg, type);
              }}
            />
          )}
        </main>

        {/* Fixed Bottom Copyright Footer with Transparent Black DaySheet PNG Logo */}
        <DaysheetCopyright fixed withSidebarOffset />
      </div>

      {/* Global Print Modals */}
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

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg text-sm font-semibold no-print ${
            toast.type === 'ok'
              ? 'bg-[#181715] text-white border border-[#2C553A]'
              : 'bg-[#9E2A2B] text-white'
          }`}
        >
          {toast.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-[#A3D9B1] shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.text}</span>
          {toast.undoTxId && (
            <button
              type="button"
              onClick={() => handleQuickRollback(toast.undoTxId!)}
              className="ml-1 px-2.5 py-1 text-xs font-bold rounded-lg bg-[#2C553A] text-white hover:bg-[#3A6F4C] cursor-pointer"
            >
              Rollback
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default App;
