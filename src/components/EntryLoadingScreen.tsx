import React from 'react';
import type { StoreProfile } from '../../shared/types';

export function EntryLoadingScreen({
  profile,
  userName,
  userRole,
  stage = 1,
  mode = 'entering',
}: {
  profile: StoreProfile | null;
  userName?: string;
  userRole?: string;
  stage: number;
  mode?: 'boot' | 'entering';
}) {
  const storeName = profile?.storeName || '';

  const progress =
    stage >= 4 ? 100 : stage === 3 ? 88 : stage === 2 ? 60 : stage === 1 ? 30 : 14;

  const statusText =
    stage >= 4
      ? 'Workspace siap digunakan'
      : stage === 3
        ? 'Menyiapkan ruang kerja...'
        : stage === 2
          ? 'Sinkronisasi data sistem...'
          : mode === 'boot'
            ? 'Memverifikasi sesi aktif...'
            : 'Mengautentikasi kredensial...';

  const currentStep = stage >= 4 ? 4 : stage >= 3 ? 3 : stage >= 2 ? 2 : 1;

  return (
    <div className="fixed inset-0 z-[120] flex flex-col items-center justify-center bg-[#05080D] text-white p-6 overflow-hidden select-none">
      <div className="pointer-events-none absolute inset-0 loading-grid-bg opacity-65" />

      <div
        className="pointer-events-none absolute -top-36 -left-20 w-[560px] h-[560px] rounded-full blur-[120px] loading-aurora-a"
        style={{
          background:
            'radial-gradient(circle, rgba(88,176,250,0.42) 0%, rgba(56,189,248,0.12) 45%, transparent 72%)',
        }}
      />
      <div
        className="pointer-events-none absolute -bottom-40 -right-20 w-[600px] h-[600px] rounded-full blur-[130px] loading-aurora-b"
        style={{
          background:
            'radial-gradient(circle, rgba(0,150,136,0.42) 0%, rgba(20,184,166,0.12) 45%, transparent 72%)',
        }}
      />

      <div className="pointer-events-none absolute inset-5 sm:inset-8">
        <div className="absolute top-0 left-0 w-5 h-5 border-t border-l border-white/20 rounded-tl-sm" />
        <div className="absolute top-0 right-0 w-5 h-5 border-t border-r border-white/20 rounded-tr-sm" />
        <div className="absolute bottom-0 left-0 w-5 h-5 border-b border-l border-white/20 rounded-bl-sm" />
        <div className="absolute bottom-0 right-0 w-5 h-5 border-b border-r border-white/20 rounded-br-sm" />
      </div>

      <div className="relative w-full max-w-[420px] loading-monolith-in">
        <div
          className="pointer-events-none absolute -inset-[1px] rounded-[33px] opacity-80"
          style={{
            background:
              'linear-gradient(155deg, rgba(88,176,250,0.34) 0%, rgba(255,255,255,0.06) 35%, rgba(255,255,255,0.02) 65%, rgba(0,150,136,0.36) 100%)',
          }}
        />

        <div className="relative rounded-[32px] bg-[#090F17]/90 backdrop-blur-2xl px-8 py-10 sm:px-10 sm:py-11 shadow-[0_32px_90px_-16px_rgba(0,0,0,0.9),0_0_64px_-22px_rgba(88,176,250,0.28)] overflow-hidden">
          <div
            className="pointer-events-none absolute top-0 inset-x-10 h-[1px]"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, rgba(124,196,255,0.9) 35%, rgba(45,212,191,0.9) 65%, transparent 100%)',
            }}
          />

          <div
            className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-72 h-44 rounded-full blur-3xl opacity-35"
            style={{
              background:
                'radial-gradient(circle, rgba(88,176,250,0.5) 0%, rgba(0,150,136,0.35) 55%, transparent 80%)',
            }}
          />

          <div className="relative flex flex-col items-center text-center">
            <div className="relative w-52 h-44 sm:w-56 sm:h-48 flex items-center justify-center">
              <svg
                viewBox="0 0 220 220"
                className="pointer-events-none absolute inset-0 w-full h-full loading-orbit-cw"
              >
                <defs>
                  <linearGradient id="dsOrbitGradA" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#58B0FA" stopOpacity="0.85" />
                    <stop offset="50%" stopColor="#26C6DA" stopOpacity="0.18" />
                    <stop offset="100%" stopColor="#009688" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <circle
                  cx="110"
                  cy="110"
                  r="94"
                  fill="none"
                  stroke="rgba(255,255,255,0.06)"
                  strokeWidth="1"
                />
                <circle
                  cx="110"
                  cy="110"
                  r="94"
                  fill="none"
                  stroke="url(#dsOrbitGradA)"
                  strokeWidth="1.5"
                  strokeDasharray="125 466"
                  strokeLinecap="round"
                />
                <circle cx="110" cy="16" r="2.6" fill="#7CC4FF" />
              </svg>

              <svg
                viewBox="0 0 220 220"
                className="pointer-events-none absolute inset-0 w-full h-full loading-orbit-ccw"
              >
                <defs>
                  <linearGradient id="dsOrbitGradB" x1="100%" y1="100%" x2="0%" y2="0%">
                    <stop offset="0%" stopColor="#2DD4BF" stopOpacity="0.8" />
                    <stop offset="50%" stopColor="#009688" stopOpacity="0.15" />
                    <stop offset="100%" stopColor="#58B0FA" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <circle
                  cx="110"
                  cy="110"
                  r="76"
                  fill="none"
                  stroke="rgba(255,255,255,0.045)"
                  strokeWidth="1"
                  strokeDasharray="3 7"
                />
                <circle
                  cx="110"
                  cy="110"
                  r="76"
                  fill="none"
                  stroke="url(#dsOrbitGradB)"
                  strokeWidth="1.4"
                  strokeDasharray="88 390"
                  strokeLinecap="round"
                />
                <circle cx="110" cy="186" r="2.2" fill="#2DD4BF" />
              </svg>

              <div className="relative w-36 h-20 sm:w-40 sm:h-22 flex items-center justify-center daysheet-logo-glow">
                <img
                  src="/daysheet-loading-logo.png"
                  alt="DaySheet"
                  className="w-full h-full object-contain"
                />
                <div className="pointer-events-none absolute inset-0 overflow-hidden daysheet-logo-sheen">
                  <div className="h-full w-16 bg-gradient-to-r from-transparent via-white/85 to-transparent daysheet-sheen-beam" />
                </div>
              </div>
            </div>

            <div className="mt-1 flex items-center justify-center gap-0.5 text-[26px] sm:text-[28px] font-extrabold tracking-tight leading-none">
              <span className="daysheet-day-shiny">Day</span>
              <span className="daysheet-sheet-shiny">Sheet.</span>
            </div>

            {storeName && (
              <div className="mt-3 flex flex-col items-center gap-2">
                <span className="w-12 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-[#94A3B8]">
                  {storeName}
                </p>
              </div>
            )}

            <div className="w-full mt-8 space-y-3">
              <div className="relative h-[6px] w-full rounded-full bg-white/[0.06] border border-white/[0.08] overflow-visible">
                <div
                  className="relative h-full rounded-full bg-gradient-to-r from-[#38BDF8] via-[#26C6DA] to-[#00A693] transition-all duration-700 ease-out shadow-[0_0_18px_rgba(88,176,250,0.6)]"
                  style={{ width: `${progress}%` }}
                >
                  <div className="absolute inset-0 rounded-full overflow-hidden">
                    <div className="h-full w-1/2 bg-gradient-to-r from-transparent via-white/75 to-transparent animate-shimmer" />
                  </div>
                  <span className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-2.5 h-2.5 rounded-full bg-white shadow-[0_0_12px_3px_rgba(124,196,255,0.95),0_0_24px_6px_rgba(45,212,191,0.65)]" />
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1.5 pt-0.5">
                {[1, 2, 3, 4].map((idx) => (
                  <span
                    key={idx}
                    className={`h-[2px] rounded-full transition-all duration-500 ${
                      currentStep >= idx
                        ? 'bg-gradient-to-r from-[#58B0FA] to-[#2DD4BF] shadow-[0_0_8px_rgba(45,212,191,0.75)]'
                        : 'bg-white/[0.08]'
                    }`}
                  />
                ))}
              </div>

              <div className="flex items-center justify-between text-[11.5px] pt-0.5">
                <span className="inline-flex items-center gap-2 text-[#94A3B8] font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#2DD4BF] animate-pulse shadow-[0_0_8px_#2DD4BF]" />
                  {statusText}
                </span>
                <span className="font-mono text-xs font-bold bg-gradient-to-r from-[#7CC4FF] to-[#2DD4BF] bg-clip-text text-transparent tabular-nums">
                  {progress}%
                </span>
              </div>
            </div>

            {userName && (
              <div className="mt-7 inline-flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] text-xs text-[#CBD5E1]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#2DD4BF] shadow-[0_0_10px_#2DD4BF]" />
                <span className="font-semibold text-white tracking-tight">{userName}</span>
                {userRole && (
                  <>
                    <span className="w-px h-3 bg-white/15" />
                    <span className="text-[10px] font-mono font-semibold uppercase tracking-wider bg-gradient-to-r from-[#7CC4FF] to-[#5EEAD4] bg-clip-text text-transparent">
                      {userRole}
                    </span>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="relative mt-7 flex items-center gap-2 text-[10.5px] tracking-[0.2em] uppercase text-white/35">
        <span className="font-mono">© {new Date().getFullYear()}</span>
        <span className="w-1 h-1 rounded-full bg-white/20" />
        <span className="font-bold tracking-[0.14em]">
          <span className="text-[#58B0FA]/80">DAY</span>
          <span className="text-[#2DD4BF]/80">SHEET.ID</span>
        </span>
      </div>
    </div>
  );
}
