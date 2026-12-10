'use client';

import { useCallback, useEffect, useState } from 'react';
import { listAllUsers, listAllSessions } from '@/lib/data-service';
import Link from 'next/link';
import {
  Users,
  FileText,
  Settings,
  UserCheck,
  ShieldCheck,
  Activity,
  ArrowRight,
  FolderKanban,
  HelpCircle,
  Scale,
  GraduationCap,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';

export default function AdminDashboard() {
  const { userData } = useAuth();
  const [stats, setStats] = useState({
    totalUsers: 0,
    pendingUsers: 0,
    totalSessions: 0,
    completedSessions: 0,
    pendingVerifications: 0,
  });
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');

  const loadStats = useCallback(async () => {
    setLoading(true);
    setFetchError('');
    try {
      const [users, sessions] = await Promise.all([listAllUsers(), listAllSessions()]);

      setStats({
        totalUsers: (users as any[]).length,
        pendingUsers: (users as any[]).filter((u) => u.accountStatus === 'pending').length,
        totalSessions: (sessions as any[]).length,
        completedSessions: (sessions as any[]).filter((s) =>
          ['completed', 'analyzing', 'pending_analysis'].includes(s.status),
        ).length,
        pendingVerifications: (sessions as any[]).filter(
          (s) => s.status === 'pending-verification',
        ).length,
      });
    } catch (error: any) {
      console.error('Failed to load admin stats:', error);
      setFetchError(error?.message || 'Gagal memuat ringkasan statistik sistem.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const isDean = userData?.role === 'dean';

  const quickActions = isDean
    ? [
        {
          href: '/reports',
          icon: FileText,
          title: 'Laporan Akademik',
          desc: 'Akses seluruh laporan evaluasi performa mahasiswa, perbandingan skor, dan ringkasan modul.',
          cta: 'Lihat Laporan',
        },
      ]
    : [
        {
          href: '/admin/users',
          icon: ShieldCheck,
          title: 'Verifikasi Pengguna',
          desc: 'Tinjau pendaftaran akun baru, setujui akses mahasiswa/dosen, dan kelola status pengguna.',
          cta: 'Kelola Pengguna',
        },
        {
          href: '/admin/categories',
          icon: FolderKanban,
          title: 'Kategori Wawancara',
          desc: 'Atur kategori bidang, tipe simulasi, dan pengelompokan modul wawancara.',
          cta: 'Kelola Kategori',
        },
        {
          href: '/admin/questions',
          icon: HelpCircle,
          title: 'Bank Soal Admin',
          desc: 'Tambahkan dan kurasi daftar pertanyaan standar yang digunakan pewawancara AI.',
          cta: 'Buka Bank Soal',
        },
        {
          href: '/admin/scoring',
          icon: Scale,
          title: 'Panduan & Kriteria Skor',
          desc: 'Konfigurasi bobot rubrik penilaian untuk tiap kategori wawancara.',
          cta: 'Atur Rubrik',
        },
        {
          href: '/admin/lecturers',
          icon: GraduationCap,
          title: 'Manajemen Dosen',
          desc: 'Kelola akun dosen pembimbing yang bertugas memvalidasi laporan wawancara.',
          cta: 'Lihat Dosen',
        },
        {
          href: '/admin/settings',
          icon: Settings,
          title: 'Pengaturan Sistem',
          desc: 'Perbarui tanda tangan digital, QR code dokumen, dan konfigurasi cetak laporan.',
          cta: 'Buka Pengaturan',
        },
        {
          href: '/reports',
          icon: FileText,
          title: 'Laporan Akademik',
          desc: 'Akses laporan analitik mahasiswa, validasi skor pakar, dan ekspor data.',
          cta: 'Lihat Laporan',
        },
      ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 w-full">
      <div className="mb-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#1D4ED8] mb-1">
          {isDean ? 'Panel Pimpinan' : 'Panel Administrasi'}
        </p>
        <h1 className="text-2xl sm:text-3xl font-display font-bold text-[#111318] tracking-tight">
          {isDean ? 'Dashboard Dekan' : 'Dashboard Administrator'}
        </h1>
        <p className="text-sm text-[#5B616E] mt-1">
          Ringkasan aktivitas platform, verifikasi akun, dan navigasi manajemen sistem.
        </p>
      </div>

      {fetchError && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-5 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-red-900">Gagal memuat data</h2>
              <p className="text-xs text-red-700 mt-0.5">{fetchError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadStats()}
            className="min-h-[40px] px-4 rounded-xl bg-white border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-100 transition-colors inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Muat Ulang
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center py-16">
          <div className="w-8 h-8 border-2 border-[#E6E4DF] border-t-[#1D4ED8] rounded-full animate-spin" />
          <p className="mt-3 text-sm text-[#5B616E]">Memuat statistik sistem...</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-10">
            {[
              {
                label: 'Total Pengguna',
                value: stats.totalUsers,
                icon: Users,
                iconCls: 'bg-[#EFF4FF] border-[#DBEAFE] text-[#1D4ED8]',
              },
              {
                label: 'Akun Pending',
                value: stats.pendingUsers,
                icon: UserCheck,
                iconCls: 'bg-amber-50 border-amber-200 text-amber-700',
              },
              {
                label: 'Total Sesi',
                value: stats.totalSessions,
                icon: Activity,
                iconCls: 'bg-[#F3F2EE] border-[#E6E4DF] text-[#111318]',
              },
              {
                label: 'Sesi Selesai',
                value: stats.completedSessions,
                icon: FileText,
                iconCls: 'bg-emerald-50 border-emerald-200 text-emerald-700',
              },
              {
                label: 'Perlu Validasi',
                value: stats.pendingVerifications,
                icon: ShieldCheck,
                iconCls: 'bg-rose-50 border-rose-200 text-rose-700',
              },
            ].map((card) => (
              <div
                key={card.label}
                className="bg-white p-5 rounded-2xl border border-[#E6E4DF] flex items-center gap-3.5"
              >
                <div
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center flex-shrink-0 ${card.iconCls}`}
                >
                  <card.icon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#5B616E] truncate">{card.label}</p>
                  <p className="text-2xl font-display font-bold text-[#111318] tabular-nums mt-0.5">
                    {card.value}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="mb-4">
            <h2 className="text-lg font-display font-bold text-[#111318]">Akses Cepat</h2>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {quickActions.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="group bg-white border border-[#E6E4DF] rounded-2xl p-6 hover:border-[#D0CEC7] transition-colors flex flex-col justify-between"
              >
                <div>
                  <div className="w-10 h-10 rounded-xl bg-[#EFF4FF] border border-[#DBEAFE] text-[#1D4ED8] flex items-center justify-center mb-4">
                    <item.icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-display font-bold text-[#111318] mb-1.5">
                    {item.title}
                  </h3>
                  <p className="text-sm text-[#5B616E] leading-relaxed mb-5">{item.desc}</p>
                </div>
                <span className="text-sm font-semibold text-[#1D4ED8] inline-flex items-center gap-1.5">
                  {item.cta}
                  <ArrowRight className="w-4 h-4" />
                </span>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
