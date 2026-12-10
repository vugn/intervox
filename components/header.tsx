'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Mic, LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

export default function Header() {
  const { user, userData, logout } = useAuth();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const isStudioSession = pathname?.startsWith('/interview/session');

  useEffect(() => {
    if (!showLogoutModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isLoggingOut) {
        setShowLogoutModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showLogoutModal, isLoggingOut]);

  const baseLinks = [
    { href: '/dashboard', label: 'Dashboard' },
    { href: '/interview/setup', label: 'Interview Baru' },
    { href: '/reports', label: 'Laporan' },
    { href: '/profile', label: 'Profil' },
  ];

  let navLinks = baseLinks;
  if (userData?.role === 'administrator') {
    navLinks = [
      { href: '/dashboard', label: 'Dashboard' },
      { href: '/reports', label: 'Laporan' },
      { href: '/admin/users', label: 'Verifikasi' },
      { href: '/profile', label: 'Profil' },
    ];
  } else if (userData?.role === 'lecturer') {
    navLinks = [
      { href: '/lecturer', label: 'Dashboard Dosen' },
      { href: '/lecturer/questions', label: 'Bank Soal' },
      { href: '/reports', label: 'Laporan' },
      { href: '/profile', label: 'Profil' },
    ];
  } else if (userData?.role === 'dean') {
    navLinks = [
      { href: '/dashboard', label: 'Dashboard Dekan' },
      { href: '/reports', label: 'Laporan' },
      { href: '/profile', label: 'Profil' },
    ];
  }

  const getLogoHref = () => {
    if (!user) return '/';
    if (userData?.accountStatus === 'pending') return '/pending';
    if (userData?.role === 'lecturer') return '/lecturer';
    return '/dashboard';
  };

  return (
    <header
      className={`sticky top-0 z-50 w-full border-b backdrop-blur-md transition-colors print:hidden ${
        isStudioSession
          ? 'bg-[#0B0E14]/95 border-[#222938] text-[#F1F3F5]'
          : 'bg-[#FAF9F7]/95 border-[#E6E4DF] text-[#111318]'
      } ${pathname?.startsWith('/reports') ? '[.wf-mode_&]:hidden' : ''}`}
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <Link
          href={getLogoHref()}
          className="flex items-center gap-2.5 font-display font-bold text-lg tracking-tight flex-shrink-0"
        >
          <span
            className={`w-8 h-8 rounded-lg flex items-center justify-center ${
              isStudioSession
                ? 'bg-[#1D4ED8] text-white'
                : 'bg-[#111318] text-white'
            }`}
          >
            <Mic className="w-4 h-4" />
          </span>
          <span className={isStudioSession ? 'text-white' : 'text-[#111318]'}>
            Intervox
          </span>
        </Link>

        <nav className="hidden md:flex items-center gap-1 text-sm font-medium">
          {user &&
            navLinks.map((link) => {
              const active = pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`px-3 py-2 rounded-lg transition-colors ${
                    isStudioSession
                      ? active
                        ? 'bg-[#1E2534] text-white font-semibold'
                        : 'text-[#9BA3B4] hover:text-white hover:bg-[#131822]'
                      : active
                      ? 'bg-[#EFF4FF] text-[#1D4ED8] font-semibold'
                      : 'text-[#5B616E] hover:text-[#111318] hover:bg-[#F3F2EE]'
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
        </nav>

        <div className="hidden md:flex items-center gap-3">
          {user ? (
            <div className="flex items-center gap-2">
              <Link
                href="/profile"
                className={`flex items-center gap-2 px-2 py-1.5 rounded-lg transition-colors ${
                  isStudioSession ? 'hover:bg-[#131822]' : 'hover:bg-[#F3F2EE]'
                }`}
              >
                {user.user_metadata?.avatar_url ? (
                  <img
                    src={user.user_metadata.avatar_url}
                    alt={user.user_metadata?.full_name || 'User'}
                    className="w-7 h-7 rounded-full object-cover border border-[#E6E4DF]"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-[#EFF4FF] border border-[#DBEAFE] flex items-center justify-center text-[#1D4ED8] font-bold text-xs">
                    {(user.user_metadata?.full_name || user.email || 'U').charAt(0).toUpperCase()}
                  </div>
                )}
                <span
                  className={`text-sm font-medium max-w-[140px] truncate ${
                    isStudioSession ? 'text-[#E2E8F0]' : 'text-[#111318]'
                  }`}
                >
                  {user.user_metadata?.full_name || user.email?.split('@')[0]}
                </span>
              </Link>
              <button
                type="button"
                onClick={() => setShowLogoutModal(true)}
                className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg transition-colors ${
                  isStudioSession
                    ? 'text-[#9BA3B4] hover:text-red-400 hover:bg-[#131822]'
                    : 'text-[#5B616E] hover:text-red-600 hover:bg-red-50'
                }`}
                title="Keluar"
                aria-label="Keluar dari akun"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <Link
                href="/auth"
                className="px-3.5 py-2 text-sm font-medium text-[#5B616E] hover:text-[#111318] transition-colors"
              >
                Masuk
              </Link>
              <Link
                href="/auth"
                className="bg-[#1D4ED8] text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-[#1E40AF] transition-colors"
              >
                Daftar Akun
              </Link>
            </div>
          )}
          {user && !isStudioSession && (
            <Link
              href="/interview/setup"
              className="bg-[#1D4ED8] text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-[#1E40AF] transition-colors"
            >
              Mulai Interview
            </Link>
          )}
        </div>

        <button
          type="button"
          className={`md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg transition-colors ${
            isStudioSession
              ? 'text-[#CBD5E1] hover:bg-[#131822]'
              : 'text-[#5B616E] hover:bg-[#F3F2EE]'
          }`}
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label={mobileOpen ? 'Tutup menu' : 'Buka menu'}
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div
          className={`md:hidden border-t ${
            isStudioSession
              ? 'border-[#222938] bg-[#0B0E14]'
              : 'border-[#E6E4DF] bg-[#FFFFFF]'
          }`}
        >
          <nav className="max-w-6xl mx-auto px-4 py-3 space-y-1">
            {user &&
              navLinks.map((link) => {
                const active = pathname === link.href;
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={`min-h-[44px] flex items-center px-3.5 rounded-lg text-sm font-medium transition-colors ${
                      isStudioSession
                        ? active
                          ? 'bg-[#1E2534] text-white'
                          : 'text-[#CBD5E1] hover:bg-[#131822]'
                        : active
                        ? 'bg-[#EFF4FF] text-[#1D4ED8]'
                        : 'text-[#111318] hover:bg-[#F3F2EE]'
                    }`}
                    onClick={() => setMobileOpen(false)}
                  >
                    {link.label}
                  </Link>
                );
              })}
            <div
              className={`pt-3 mt-2 border-t ${
                isStudioSession ? 'border-[#222938]' : 'border-[#E6E4DF]'
              }`}
            >
              {user ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-3 py-1.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {user.user_metadata?.avatar_url ? (
                        <img
                          src={user.user_metadata.avatar_url}
                          alt="User"
                          className="w-8 h-8 rounded-full object-cover"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-[#EFF4FF] flex items-center justify-center text-[#1D4ED8] font-bold text-xs flex-shrink-0">
                          {(user.user_metadata?.full_name || user.email || 'U').charAt(0).toUpperCase()}
                        </div>
                      )}
                      <span
                        className={`text-sm font-medium truncate ${
                          isStudioSession ? 'text-[#E2E8F0]' : 'text-[#111318]'
                        }`}
                      >
                        {user.user_metadata?.full_name || user.email}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowLogoutModal(true);
                        setMobileOpen(false);
                      }}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#5B616E] hover:text-red-600 rounded-lg"
                      aria-label="Keluar dari akun"
                    >
                      <LogOut className="w-4 h-4" />
                    </button>
                  </div>
                  {!isStudioSession && (
                    <Link
                      href="/interview/setup"
                      onClick={() => setMobileOpen(false)}
                      className="min-h-[44px] flex items-center justify-center w-full bg-[#1D4ED8] text-white px-4 rounded-lg text-sm font-semibold hover:bg-[#1E40AF] transition-colors"
                    >
                      Mulai Interview
                    </Link>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <Link
                    href="/auth"
                    onClick={() => setMobileOpen(false)}
                    className="min-h-[44px] flex items-center justify-center w-full border border-[#E6E4DF] rounded-lg text-sm font-semibold text-[#111318] hover:bg-[#F3F2EE]"
                  >
                    Masuk
                  </Link>
                  <Link
                    href="/auth"
                    onClick={() => setMobileOpen(false)}
                    className="min-h-[44px] flex items-center justify-center w-full bg-[#1D4ED8] text-white rounded-lg text-sm font-semibold hover:bg-[#1E40AF]"
                  >
                    Daftar Akun
                  </Link>
                </div>
              )}
            </div>
          </nav>
        </div>
      )}

      {showLogoutModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
            onClick={() => {
              if (!isLoggingOut) setShowLogoutModal(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="logout-dialog-title"
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl max-w-sm w-full p-6 border border-[#E6E4DF] shadow-xl"
            >
              <div className="w-11 h-11 rounded-xl bg-red-50 border border-red-100 text-red-600 flex items-center justify-center mb-4">
                <LogOut className="w-5 h-5" />
              </div>
              <h3 id="logout-dialog-title" className="text-lg font-display font-bold text-[#111318] mb-1.5">
                Konfirmasi Keluar
              </h3>
              <p className="text-sm text-[#5B616E] mb-6 leading-relaxed">
                Apakah Anda yakin ingin keluar dari akun Intervox? Anda perlu masuk kembali untuk melanjutkan sesi atau melihat laporan.
              </p>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowLogoutModal(false)}
                  disabled={isLoggingOut}
                  className="flex-1 min-h-[44px] px-4 border border-[#E6E4DF] rounded-xl text-sm font-semibold text-[#111318] hover:bg-[#F3F2EE] transition-colors disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setIsLoggingOut(true);
                    await logout();
                  }}
                  disabled={isLoggingOut}
                  className="flex-1 min-h-[44px] px-4 bg-red-600 hover:bg-red-700 text-white rounded-xl text-sm font-semibold transition-colors disabled:opacity-70 flex items-center justify-center gap-2"
                >
                  {isLoggingOut ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      Keluar...
                    </>
                  ) : (
                    'Ya, Keluar'
                  )}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </header>
  );
}
