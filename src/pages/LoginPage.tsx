import React, { useState } from 'react';
import { Eye, EyeOff, ArrowRight, Lock, User, AlertCircle } from 'lucide-react';
import { api } from '../api';
import type { StoreProfile } from '../../shared/types';

export interface AuthSession {
  id: string;
  username: string;
  fullName: string;
  role: string;
}

export function DaysheetCopyright({
  fixed = false,
  withSidebarOffset = false,
}: {
  fixed?: boolean;
  withSidebarOffset?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-center gap-2.5 text-[#6C665E] select-none bg-[#F5F2EC]/95 backdrop-blur-xs border-t border-[#E2DCD2] px-4 py-2.5 text-[11px] sm:text-xs no-print ${
        fixed
          ? `fixed bottom-0 right-0 z-30 ${withSidebarOffset ? 'left-0 lg:left-72' : 'left-0'}`
          : ''
      }`}
    >
      <img
        src="/daysheet-logo-black.png"
        alt="DaySheet"
        className="h-4 sm:h-[18px] w-auto object-contain opacity-90"
      />
      <span className="text-[#CFC8BC]">|</span>
      <span className="font-medium">
        © {new Date().getFullYear()} Copyright by{' '}
        <strong className="text-[#181715] font-semibold">daysheet.id</strong>
      </span>
    </div>
  );
}

export function LoginPage({
  profile,
  onLoginSuccess,
}: {
  profile: StoreProfile | null;
  onLoginSuccess: (user: AuthSession) => void;
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const storeName = profile?.storeName || 'SegarLedger ERP';
  const storeTagline =
    profile?.tagline || 'Sistem Manajemen Gudang Sayur, Buah, FIFO & Keuangan';
  const storeLogo = profile?.logoUrl || '/store-logo-default.svg';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.login(username, password);
      onLoginSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login gagal. Coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F5F2EC] text-[#181715] pb-12">
      {/* Mobile Compact Header — Langsung tampil rapi tanpa dorong form ke bawah */}
      <div className="lg:hidden bg-[#181715] text-[#F5F2EC] px-5 py-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={storeLogo}
            alt={storeName}
            className="w-9 h-9 rounded-xl object-contain bg-white/10 border border-white/15 p-0.5 shrink-0"
          />
          <div className="min-w-0">
            <p className="text-sm font-bold text-white truncate leading-tight">{storeName}</p>
            <p className="text-[11px] text-[#9A9489] font-mono">
              segarledger<span className="text-[#86B896]">.</span>
            </p>
          </div>
        </div>
        <span className="font-mono text-[10px] text-[#86B896] bg-[#24221F] border border-[#2E2B27] px-2.5 py-1 rounded-full shrink-0">
          v2.0
        </span>
      </div>

      {/* Desktop Left Editorial Dark Band — Hidden on mobile so Login Form is immediately front-and-center */}
      <div className="hidden lg:flex lg:w-[46%] bg-[#181715] text-[#F5F2EC] p-12 xl:p-14 flex-col justify-between relative overflow-hidden">
        <div className="flex items-center gap-3.5">
          <img
            src={storeLogo}
            alt={storeName}
            className="w-11 h-11 rounded-xl object-contain bg-white/10 border border-white/15 p-1 shrink-0"
          />
          <div>
            <p className="text-base font-bold tracking-tight leading-tight text-white">
              {storeName}
            </p>
            <p className="text-[11px] text-[#9A9489] mt-0.5 font-mono">
              segarledger<span className="text-[#86B896]">.</span> workspace
            </p>
          </div>
        </div>

        <div className="space-y-6">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#86B896]">
            Sistem Operasional Gudang & Keuangan
          </p>
          <h1 className="text-4xl xl:text-[42px] font-bold tracking-tight leading-[1.12] text-[#F5F2EC]">
            Kontrol penuh stok sayur, buah, tagihan PR, hingga neraca seimbang.
          </h1>
          <p className="text-sm text-[#A8A298] max-w-md leading-relaxed">
            {storeTagline}. Dirancang khusus untuk pencatatan harian gudang, valuasi stok FIFO,
            pelunasan utang supplier, dan laporan follow-up PDF & Excel.
          </p>

          <div className="grid grid-cols-2 gap-3 pt-4 border-t border-[#2A2824] max-w-md">
            <div className="p-3.5 rounded-xl bg-[#211F1C] border border-[#2E2B27]">
              <p className="font-mono text-[11px] text-[#86B896]">01 / PENJUALAN</p>
              <p className="text-xs font-semibold text-[#EFECE6] mt-1">
                PO/PR, Invoice & Kwitansi B&W
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#211F1C] border border-[#2E2B27]">
              <p className="font-mono text-[11px] text-[#86B896]">02 / GUDANG</p>
              <p className="text-xs font-semibold text-[#EFECE6] mt-1">
                Stok FIFO, SO & Utang Supplier
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#211F1C] border border-[#2E2B27]">
              <p className="font-mono text-[11px] text-[#86B896]">03 / KEUANGAN</p>
              <p className="text-xs font-semibold text-[#EFECE6] mt-1">
                Saldo Payment, Arus Kas & Neraca
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#211F1C] border border-[#2E2B27]">
              <p className="font-mono text-[11px] text-[#86B896]">04 / FOLLOW-UP</p>
              <p className="text-xs font-semibold text-[#EFECE6] mt-1">
                Export PDF, Excel & Rekap PR
              </p>
            </div>
          </div>
        </div>

        <div className="text-xs text-[#8A8379] flex items-center justify-between gap-4 pt-6 border-t border-[#2A2824]">
          <span className="truncate">{profile?.address || 'Pasar Induk Distribusi Segar'}</span>
          <span className="font-mono shrink-0 text-[#9A9489]">v2.0</span>
        </div>
      </div>

      {/* Right / Mobile Main Login Form Area */}
      <div className="flex-1 flex flex-col justify-center p-4 sm:p-8 lg:p-14">
        <div className="w-full max-w-md mx-auto">
          <div className="bg-white rounded-3xl border border-[#E2DCD2] p-6 sm:p-9 shadow-sm space-y-5">
            <div className="flex items-center gap-3.5 pb-4 border-b border-[#ECE7DE]">
              <img
                src={storeLogo}
                alt={storeName}
                className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl object-contain border border-[#E2DCD2] bg-[#F9F7F3] p-1 shrink-0"
              />
              <div className="min-w-0">
                <h2 className="text-lg sm:text-xl font-bold text-[#181715] tracking-tight">
                  Masuk ke Sistem
                </h2>
                <p className="text-xs text-[#6C665E] mt-0.5 truncate">{storeName}</p>
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-[#FCECEC] border border-[#F2C9C9] text-[#9E2A2B] text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#47423B] mb-1.5">
                  Username
                </label>
                <div className="relative flex items-center">
                  <User className="w-4 h-4 text-[#8A8379] absolute left-3.5 pointer-events-none" />
                  <input
                    required
                    autoFocus
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Masukkan username..."
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-[#DCD5C9] bg-[#F9F7F3] focus:bg-white focus:outline-none focus:border-[#181715] focus:ring-2 focus:ring-[#181715]/10 transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#47423B] mb-1.5">
                  Password
                </label>
                <div className="relative flex items-center">
                  <Lock className="w-4 h-4 text-[#8A8379] absolute left-3.5 pointer-events-none" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password..."
                    className="w-full pl-10 pr-10 py-2.5 text-sm rounded-xl border border-[#DCD5C9] bg-[#F9F7F3] focus:bg-white focus:outline-none focus:border-[#181715] focus:ring-2 focus:ring-[#181715]/10 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-3 text-[#8A8379] hover:text-[#181715] cursor-pointer"
                    title={showPass ? 'Sembunyikan' : 'Lihat password'}
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#181715] text-white text-sm font-semibold hover:bg-[#2F2C28] disabled:opacity-50 transition cursor-pointer"
              >
                {loading ? 'Memverifikasi...' : 'Masuk Dashboard'}
                {!loading && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Fixed Bottom Copyright with Transparent Black DaySheet PNG Logo */}
      <DaysheetCopyright fixed />
    </div>
  );
}
