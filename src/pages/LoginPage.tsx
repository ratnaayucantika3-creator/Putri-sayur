import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  ArrowRight,
  Lock,
  User,
  AlertCircle,
  ShieldCheck,
  Boxes,
  Truck,
  Tags,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import { api } from '../api';
import type { StoreProfile } from '../../shared/types';

export interface AuthSession {
  id: string;
  username: string;
  fullName: string;
  role: string;
  token?: string;
}

export function DaysheetCopyright({
  fixed = false,
  withSidebarOffset = false,
}: {
  fixed?: boolean;
  withSidebarOffset?: boolean;
}) {
  return (
    <footer
      className={`${
        fixed
          ? `fixed bottom-0 right-0 z-30 ${withSidebarOffset ? 'left-0 lg:left-72' : 'left-0'}`
          : 'relative w-full'
      } h-11 overflow-hidden flex items-center justify-center select-none bg-white/92 backdrop-blur-md border-t border-[#E2E8F0] px-4 no-print`}
    >
      <a
        href="https://daysheet.id"
        target="_blank"
        rel="noopener noreferrer"
        title="Kunjungi daysheet.id"
        className="group inline-flex items-center justify-center gap-2.5 px-3 py-1 rounded-full border border-transparent hover:border-[#E2E8F0] hover:bg-[#F8FAFC] transition-all duration-200 max-w-full cursor-pointer"
      >
        <img
          src="/daysheet-loading-logo.png"
          alt="DaySheet"
          className="h-[22px] sm:h-[24px] w-auto object-contain shrink-0 group-hover:scale-[1.03] transition-transform duration-200"
        />
        <span className="h-3.5 w-px bg-[#CBD5E1] shrink-0" />
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] sm:text-xs text-[#64748B] font-medium tracking-[-0.01em]">
          <span className="font-mono text-[10.5px] sm:text-[11px] text-[#94A3B8]">
            © {new Date().getFullYear()}
          </span>
          <span>Copyright by</span>
          <span className="inline-flex items-baseline font-extrabold tracking-tight text-[12px] sm:text-[13px] group-hover:underline decoration-[#059669]/40 underline-offset-2">
            <span className="daysheet-copyright-day">Day</span>
            <span className="daysheet-copyright-sheet">Sheet.id</span>
          </span>
          <ExternalLink className="w-3 h-3 text-[#94A3B8] group-hover:text-[#059669] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-200 shrink-0" />
        </span>
      </a>
    </footer>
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
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);

  const storeName = profile?.storeName || '';
  const storeTagline = profile?.tagline || '';
  const storeLogo = profile?.logoUrl || '/store-logo-default.svg';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.login(username.trim(), password);
      onLoginSuccess({ ...res.user, token: res.token });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login gagal. Periksa username & password.');
      setShakeKey((k) => k + 1);
      setLoading(false);
    }
  };

  const features = [
    {
      icon: Truck,
      tag: '01 / ORDER & SJ',
      title: 'Pesanan, Ceklis & Surat Jalan',
      desc: 'Ceklis kesiapan per item, split kloter, & potong stok saat kirim.',
    },
    {
      icon: Boxes,
      tag: '02 / GUDANG FIFO',
      title: 'Stok FIFO & Opname (+/- Rp)',
      desc: 'Valuasi batch otomatis, alert stok menipis, & hitung rugi/surplus SO.',
    },
    {
      icon: Tags,
      tag: '03 / HARGA CUSTOMER',
      title: 'Harga Khusus per Konsumen',
      desc: '1 harga beli per barang dengan daftar harga jual otomatis tiap customer.',
    },
    {
      icon: ShieldCheck,
      tag: '04 / AUDIT & KEAMANAN',
      title: 'Transaksi ACID & Rollback',
      desc: 'Enkripsi password, kontrol akses role, & pemulihan transaksi 1-klik.',
    },
  ];

  return (
    <div className="min-h-screen w-full overflow-x-clip flex flex-col lg:flex-row bg-[#F8FAFC] text-[#0F172A]">
      <div className="lg:hidden relative overflow-hidden bg-[#0B0F14] text-white px-5 py-4 flex items-center justify-between gap-3 border-b border-white/10">
        <div
          className="pointer-events-none absolute -right-12 -top-12 w-40 h-40 rounded-full opacity-20 blur-2xl"
          style={{ background: 'radial-gradient(circle, #10B981 0%, transparent 70%)' }}
        />
        <div className="relative flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-white/[0.06] border border-white/10 p-1.5 flex items-center justify-center shrink-0">
            <img
              src={storeLogo}
              alt={storeName || 'Logo'}
              className="w-full h-full object-contain"
            />
          </div>
          <div className="min-w-0">
            {storeName && (
              <p className="text-sm font-bold text-white truncate leading-tight">{storeName}</p>
            )}
            <p className="text-xs text-[#94A3B8] font-mono">
              segarledger<span className="text-[#10B981]">.</span> workspace
            </p>
          </div>
        </div>
      </div>

      <div className="hidden lg:flex lg:w-[48%] xl:w-[50%] bg-[#090D12] text-white p-10 xl:p-14 flex-col justify-between relative overflow-hidden border-r border-white/[0.06]">
        <div
          className="pointer-events-none absolute -top-36 -left-24 w-[480px] h-[480px] rounded-full opacity-[0.16] blur-[110px]"
          style={{ background: 'radial-gradient(circle, #10B981 0%, transparent 70%)' }}
        />
        <div
          className="pointer-events-none absolute -bottom-40 -right-24 w-[460px] h-[460px] rounded-full opacity-[0.12] blur-[120px]"
          style={{ background: 'radial-gradient(circle, #38BDF8 0%, transparent 70%)' }}
        />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.05]"
          style={{
            backgroundImage: 'radial-gradient(#CBD5E1 1px, transparent 1px)',
            backgroundSize: '28px 28px',
          }}
        />

        <div className="relative flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-white/[0.06] border border-white/[0.1] p-2 flex items-center justify-center shrink-0">
            <img
              src={storeLogo}
              alt={storeName || 'Logo'}
              className="w-full h-full object-contain"
            />
          </div>
          <div className="min-w-0">
            {storeName && (
              <p className="text-base font-bold tracking-tight leading-tight text-white truncate">
                {storeName}
              </p>
            )}
            <p className="text-xs text-[#94A3B8] mt-0.5 font-mono">
              segarledger<span className="text-[#10B981]">.</span> workspace
            </p>
          </div>
        </div>

        <div className="relative space-y-7 my-auto py-8">
          <div className="space-y-3.5">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.05] border border-white/[0.1] font-mono text-[10.5px] uppercase tracking-[0.2em] text-[#CBD5E1]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] shadow-[0_0_8px_#10B981]" />
              Sistem Operasional Gudang & Distribusi
            </span>
            <h1 className="text-4xl xl:text-[42px] font-bold tracking-tight leading-[1.12] text-white">
              Satu kendali dari pesanan customer hingga neraca seimbang.
            </h1>
            {storeTagline && (
              <p className="text-sm text-[#94A3B8] max-w-lg leading-relaxed pt-1">
                {storeTagline}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3.5 max-w-xl">
            {features.map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.tag}
                  className="group p-4 rounded-2xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.08] hover:border-[#10B981]/35 transition-all duration-200"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] tracking-wider text-[#94A3B8] group-hover:text-[#34D399] transition-colors">
                      {f.tag}
                    </span>
                    <div className="w-7 h-7 rounded-lg bg-[#10B981]/12 border border-[#10B981]/25 flex items-center justify-center text-[#34D399]">
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                  </div>
                  <p className="text-xs font-semibold text-white mt-2.5">{f.title}</p>
                  <p className="text-[11px] text-[#94A3B8] leading-relaxed mt-1">{f.desc}</p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="relative text-xs text-[#64748B] flex flex-wrap items-center justify-between gap-3 pt-5 border-t border-white/[0.08]">
          <span className="truncate flex-1 min-w-[140px]">{profile?.address || ''}</span>
          <a
            href="https://daysheet.id"
            target="_blank"
            rel="noopener noreferrer"
            title="Kunjungi daysheet.id"
            className="group inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.08] hover:border-[#34D399]/35 transition-all duration-200 shrink-0 cursor-pointer"
          >
            <img
              src="/daysheet-loading-logo.png"
              alt="DaySheet"
              className="h-[22px] w-auto object-contain shrink-0 drop-shadow-[0_0_8px_rgba(88,176,250,0.35)] group-hover:scale-[1.03] transition-transform duration-200"
            />
            <span className="h-3.5 w-px bg-white/15 shrink-0" />
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] text-[#94A3B8] font-medium">
              <span className="font-mono text-[10.5px] text-[#64748B]">
                © {new Date().getFullYear()}
              </span>
              <span>Copyright by</span>
              <span className="inline-flex items-baseline font-extrabold tracking-tight text-xs group-hover:underline decoration-[#2DD4BF]/50 underline-offset-2">
                <span className="daysheet-day-shiny">Day</span>
                <span className="daysheet-sheet-shiny">Sheet.id</span>
              </span>
              <ExternalLink className="w-3 h-3 text-[#64748B] group-hover:text-[#34D399] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-200 shrink-0" />
            </span>
          </a>
        </div>
      </div>

      <div className="flex-1 flex flex-col justify-center p-4 sm:p-8 lg:p-12 relative overflow-hidden">
        <div className="relative w-full max-w-[430px] mx-auto animate-fade-up">
          <div
            key={shakeKey}
            className={`relative overflow-hidden bg-white rounded-3xl border border-[#E2E8F0] shadow-[0_20px_50px_rgba(15,23,42,0.06)] ${
              error ? 'animate-shake' : ''
            }`}
          >
            <div className="h-[3px] w-full bg-gradient-to-r from-[#059669] via-[#10B981] to-[#34D399]" />

            <div className="p-6 sm:p-9 space-y-6">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <h2 className="text-2xl font-bold text-[#0F172A] tracking-tight">
                    Masuk ke Workspace
                  </h2>
                  <p className="text-xs text-[#64748B] leading-relaxed">
                    Gunakan akun terdaftar untuk mengakses operasional gudang & laporan.
                  </p>
                </div>

                <div className="w-12 h-12 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-1.5 flex items-center justify-center shrink-0">
                  <img
                    src={storeLogo}
                    alt={storeName || 'Logo'}
                    className="w-full h-full object-contain"
                  />
                </div>
              </div>

              {error && (
                <div className="p-3.5 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] text-xs font-semibold flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#334155]">Username</label>
                  <div className="relative group flex items-center">
                    <User className="w-4 h-4 text-[#94A3B8] group-focus-within:text-[#059669] absolute left-3.5 transition-colors pointer-events-none" />
                    <input
                      required
                      autoFocus
                      autoComplete="username"
                      disabled={loading}
                      value={username}
                      onChange={(e) => {
                        setUsername(e.target.value);
                        if (error) setError('');
                      }}
                      placeholder="Masukkan username..."
                      className="w-full pl-10 pr-3.5 py-3 text-sm rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] text-[#0F172A] placeholder:text-[#94A3B8] focus:bg-white focus:outline-none focus:border-[#059669] focus:ring-4 focus:ring-[#059669]/12 transition disabled:opacity-60"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-[#334155]">Password</label>
                    {capsLockOn && (
                      <span className="text-[10px] font-semibold text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] px-2 py-0.5 rounded-full">
                        Caps Lock Aktif
                      </span>
                    )}
                  </div>
                  <div className="relative group flex items-center">
                    <Lock className="w-4 h-4 text-[#94A3B8] group-focus-within:text-[#059669] absolute left-3.5 transition-colors pointer-events-none" />
                    <input
                      type={showPass ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      disabled={loading}
                      value={password}
                      onKeyUp={(e) => setCapsLockOn(e.getModifierState('CapsLock'))}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (error) setError('');
                      }}
                      placeholder="Masukkan password..."
                      className="w-full pl-10 pr-11 py-3 text-sm rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] text-[#0F172A] placeholder:text-[#94A3B8] focus:bg-white focus:outline-none focus:border-[#059669] focus:ring-4 focus:ring-[#059669]/12 transition disabled:opacity-60"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute right-3 p-1.5 rounded-lg text-[#94A3B8] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition cursor-pointer"
                      tabIndex={-1}
                      title={showPass ? 'Sembunyikan password' : 'Tampilkan password'}
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full mt-2 inline-flex items-center justify-center gap-2.5 px-5 py-3 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-sm font-semibold active:scale-[0.99] transition-all duration-150 disabled:opacity-60 cursor-pointer shadow-[0_4px_14px_rgba(5,150,105,0.25)] hover:shadow-[0_6px_18px_rgba(5,150,105,0.34)]"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Memverifikasi Akun...</span>
                    </>
                  ) : (
                    <>
                      <span>Masuk ke Sistem</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>

              <div className="pt-4 border-t border-[#F1F5F9] flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#059669]" />
                  Akses Terproteksi Role Master & Admin
                </span>
                <span className="font-mono text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#F1F5F9] text-[#475569]">
                  ACID
                </span>
              </div>
            </div>
          </div>

          <div className="lg:hidden mt-6 flex justify-center">
            <a
              href="https://daysheet.id"
              target="_blank"
              rel="noopener noreferrer"
              title="Kunjungi daysheet.id"
              className="group inline-flex items-center justify-center gap-2.5 px-3.5 py-1.5 rounded-full bg-white border border-[#E2E8F0] shadow-xs hover:border-[#CBD5E1] transition-all duration-200 cursor-pointer"
            >
              <img
                src="/daysheet-loading-logo.png"
                alt="DaySheet"
                className="h-[22px] w-auto object-contain shrink-0"
              />
              <span className="h-3.5 w-px bg-[#CBD5E1] shrink-0" />
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] text-[#64748B] font-medium">
                <span className="font-mono text-[10.5px] text-[#94A3B8]">
                  © {new Date().getFullYear()}
                </span>
                <span>Copyright by</span>
                <span className="inline-flex items-baseline font-extrabold tracking-tight text-xs">
                  <span className="daysheet-copyright-day">Day</span>
                  <span className="daysheet-copyright-sheet">Sheet.id</span>
                </span>
                <ExternalLink className="w-3 h-3 text-[#94A3B8] group-hover:text-[#059669] transition-colors shrink-0" />
              </span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
