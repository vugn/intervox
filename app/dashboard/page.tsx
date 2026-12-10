'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { listSessionsByUser } from '@/lib/data-service';
import Link from 'next/link';
import {
  FileText,
  Clock,
  CheckCircle,
  BarChart2,
  ArrowRight,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import AdminDashboard from './admin-dashboard';

function getSessionStatusMeta(status: string) {
  switch (status) {
    case 'completed':
      return {
        label: 'Selesai',
        cls: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
      };
    case 'pending-verification':
      return {
        label: 'Menunggu Validasi',
        cls: 'bg-amber-50 text-amber-800 border border-amber-200',
      };
    case 'analyzing':
      return {
        label: 'Sedang Dianalisis',
        cls: 'bg-[#EFF4FF] text-[#1D4ED8] border border-[#DBEAFE]',
      };
    case 'pending_analysis':
      return {
        label: 'Perlu Analisis',
        cls: 'bg-amber-50 text-amber-800 border border-amber-200',
      };
    default:
      return {
        label: status === 'active' ? 'Berlangsung' : status || 'Selesai',
        cls: 'bg-[#F3F2EE] text-[#5B616E] border border-[#E6E4DF]',
      };
  }
}

export default function Dashboard() {
  const { user, userData, loading: authLoading } = useAuth();
  const [sessions, setSessions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');

  const fetchSessions = useCallback(async () => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setFetchError('');
    try {
      const sessionsData = await listSessionsByUser(user.id);
      setSessions(sessionsData as any[]);
    } catch (error: any) {
      console.error('Error fetching sessions:', error);
      setFetchError(error?.message || 'Gagal memuat riwayat sesi wawancara.');
    } finally {
      setLoading(false);
    }
  }, [user, authLoading]);

  useEffect(() => {
    void fetchSessions();
  }, [fetchSessions]);

  if (authLoading || loading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 min-h-[60vh]">
        <div className="w-8 h-8 border-2 border-[#E6E4DF] border-t-[#1D4ED8] rounded-full animate-spin" />
        <p className="mt-3 text-sm text-[#5B616E]">
          {authLoading ? 'Memverifikasi akun...' : 'Memuat data dashboard...'}
        </p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex-1 flex items-center justify-center p-4">
        <div className="bg-white p-8 rounded-2xl border border-[#E6E4DF] text-center max-w-md w-full">
          <h2 className="text-xl font-display font-bold text-[#111318] mb-2">
            Autentikasi Diperlukan
          </h2>
          <p className="text-sm text-[#5B616E] mb-6">
            Silakan masuk untuk melihat riwayat simulasi wawancara dan laporan evaluasi Anda.
          </p>
          <Link
            href="/auth"
            className="inline-flex items-center justify-center min-h-[44px] bg-[#1D4ED8] text-white px-6 rounded-xl text-sm font-semibold hover:bg-[#1E40AF] transition-colors"
          >
            Masuk ke Akun
          </Link>
        </div>
      </div>
    );
  }

  if (userData?.role === 'lecturer') {
    if (typeof window !== 'undefined') {
      window.location.replace('/lecturer');
    }
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 min-h-[60vh]">
        <div className="w-8 h-8 border-2 border-[#E6E4DF] border-t-[#1D4ED8] rounded-full animate-spin" />
        <p className="mt-3 text-sm text-[#5B616E]">Mengalihkan ke Dashboard Dosen...</p>
      </div>
    );
  }

  if (userData?.role === 'administrator' || userData?.role === 'dean') {
    return <AdminDashboard />;
  }

  const scoredSessions = sessions.filter((s) => typeof s.score === 'number' && s.score > 0);
  const averageScore =
    scoredSessions.length > 0
      ? Math.round(scoredSessions.reduce((acc, s) => acc + (s.score || 0), 0) / scoredSessions.length)
      : null;
  const completedCount = sessions.filter((s) =>
    ['completed', 'pending-verification', 'analyzing', 'pending_analysis'].includes(s.status),
  ).length;

  const displayName =
    userData?.displayName ||
    userData?.fullName ||
    user?.user_metadata?.full_name ||
    'Kandidat';

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 w-full">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#1D4ED8] mb-1">
            Ringkasan Latihan
          </p>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-[#111318] tracking-tight">
            Halo, {displayName}
          </h1>
          <p className="text-sm text-[#5B616E] mt-1">
            Pantau riwayat simulasi, skor evaluasi STAR, dan lanjutkan latihan wawancara Anda.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
          <Link
            href="/interview/setup?mode=demo"
            className="flex-1 md:flex-initial inline-flex items-center justify-center gap-2 min-h-[44px] px-4 bg-white border border-[#E6E4DF] text-[#111318] rounded-xl text-sm font-semibold hover:bg-[#F3F2EE] transition-colors"
          >
            <Clock className="w-4 h-4 text-[#5B616E]" />
            Tes Cepat (2 Menit)
          </Link>
          <Link
            href="/interview/setup"
            className="flex-1 md:flex-initial inline-flex items-center justify-center gap-2 min-h-[44px] px-5 bg-[#1D4ED8] text-white rounded-xl text-sm font-semibold hover:bg-[#1E40AF] transition-colors"
          >
            Interview Baru
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5 mb-8">
        <div className="bg-white p-5 rounded-2xl border border-[#E6E4DF] flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center bg-[#EFF4FF] border border-[#DBEAFE] text-[#1D4ED8] flex-shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-[#5B616E]">Total Sesi</p>
            <p className="text-2xl sm:text-3xl font-display font-bold text-[#111318] tabular-nums mt-0.5">
              {sessions.length}
            </p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#E6E4DF] flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center bg-emerald-50 border border-emerald-200 text-emerald-700 flex-shrink-0">
            <CheckCircle className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-[#5B616E]">Sesi Terlaksana</p>
            <p className="text-2xl sm:text-3xl font-display font-bold text-[#111318] tabular-nums mt-0.5">
              {completedCount}
            </p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#E6E4DF] flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center bg-[#F3F2EE] border border-[#E6E4DF] text-[#111318] flex-shrink-0">
            <BarChart2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-[#5B616E]">Rata-rata Skor</p>
            <p className="text-2xl sm:text-3xl font-display font-bold text-[#111318] tabular-nums mt-0.5">
              {averageScore !== null ? averageScore : '-'}
            </p>
          </div>
        </div>
      </div>

      {/* Fetch Error Banner */}
      {fetchError && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-5 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-red-900">Gagal memuat riwayat wawancara</h2>
              <p className="text-xs text-red-700 mt-0.5">{fetchError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void fetchSessions()}
            className="min-h-[40px] px-4 rounded-xl bg-white border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-100 transition-colors inline-flex items-center gap-1.5 self-start sm:self-center"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Muat Ulang
          </button>
        </div>
      )}

      {/* Sessions Table / Cards */}
      <div className="bg-white rounded-2xl border border-[#E6E4DF] overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-[#E6E4DF] flex items-center justify-between gap-4">
          <h2 className="text-base sm:text-lg font-display font-bold text-[#111318]">
            Riwayat Wawancara
          </h2>
          {sessions.length > 0 && (
            <span className="text-xs font-medium text-[#5B616E] tabular-nums">
              {sessions.length} sesi tercatat
            </span>
          )}
        </div>

        {!fetchError && sessions.length === 0 ? (
          <div className="p-10 sm:p-12 text-center">
            <div className="w-12 h-12 bg-[#FAF9F7] border border-[#E6E4DF] text-[#5B616E] rounded-xl flex items-center justify-center mx-auto mb-4">
              <Clock className="w-6 h-6" />
            </div>
            <h3 className="text-base font-display font-bold text-[#111318] mb-1.5">
              Belum ada sesi wawancara
            </h3>
            <p className="text-sm text-[#5B616E] max-w-md mx-auto mb-6">
              Mulai simulasi pertama Anda atau coba mode tes cepat 2 menit untuk melihat alur pertanyaan AI dan hasil analisisnya.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <Link
                href="/interview/setup"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] bg-[#1D4ED8] text-white px-5 rounded-xl text-sm font-semibold hover:bg-[#1E40AF] transition-colors w-full sm:w-auto"
              >
                Mulai Interview Pertama
              </Link>
              <Link
                href="/interview/setup?mode=demo"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] bg-white border border-[#E6E4DF] text-[#111318] px-5 rounded-xl text-sm font-semibold hover:bg-[#F3F2EE] transition-colors w-full sm:w-auto"
              >
                Coba Tes Cepat 2 Menit
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FAF9F7] text-[#5B616E] text-xs uppercase tracking-wider border-b border-[#E6E4DF]">
                    <th className="px-6 py-3.5 font-semibold">Posisi</th>
                    <th className="px-6 py-3.5 font-semibold">Bahasa</th>
                    <th className="px-6 py-3.5 font-semibold">Skor</th>
                    <th className="px-6 py-3.5 font-semibold">Tanggal</th>
                    <th className="px-6 py-3.5 font-semibold">Status</th>
                    <th className="px-6 py-3.5 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E4DF]">
                  {sessions.map((session) => {
                    const statusMeta = getSessionStatusMeta(session.status);
                    return (
                      <tr
                        key={session.id}
                        className="hover:bg-[#FAF9F7] transition-colors"
                      >
                        <td className="px-6 py-4">
                          <div className="font-semibold text-sm text-[#111318]">{session.jobRole}</div>
                          {session.company && (
                            <div className="text-xs text-[#5B616E] mt-0.5">{session.company}</div>
                          )}
                        </td>
                        <td className="px-6 py-4 text-sm text-[#5B616E]">{session.language || '-'}</td>
                        <td className="px-6 py-4">
                          {session.score ? (
                            <span className="inline-flex items-center justify-center min-w-[40px] h-8 px-2.5 rounded-lg font-mono font-semibold text-sm bg-[#EFF4FF] text-[#1D4ED8] border border-[#DBEAFE] tabular-nums">
                              {session.score}
                            </span>
                          ) : (
                            <span className="text-[#848B98] text-xs">Belum dinilai</span>
                          )}
                        </td>
                        <td className="px-6 py-4 text-sm text-[#5B616E] tabular-nums">
                          {new Date(session.createdAt).toLocaleDateString('id-ID')}
                        </td>
                        <td className="px-6 py-4">
                          <span className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium ${statusMeta.cls}`}>
                            {statusMeta.label}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <Link
                            href={`/dashboard/report/${session.id}`}
                            className="inline-flex items-center gap-1 text-[#1D4ED8] font-semibold hover:text-[#1E40AF] text-sm transition-colors"
                          >
                            Lihat Laporan
                            <ArrowRight className="w-3.5 h-3.5" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#E6E4DF]">
              {sessions.map((session) => {
                const statusMeta = getSessionStatusMeta(session.status);
                return (
                  <div key={session.id} className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-sm text-[#111318] truncate">
                          {session.jobRole}
                        </p>
                        {session.company && (
                          <p className="text-xs text-[#5B616E] mt-0.5 truncate">{session.company}</p>
                        )}
                        <div className="flex items-center gap-2 mt-2 flex-wrap">
                          <span className="text-xs text-[#5B616E] tabular-nums">
                            {new Date(session.createdAt).toLocaleDateString('id-ID')}
                          </span>
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${statusMeta.cls}`}>
                            {statusMeta.label}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 flex-shrink-0">
                        {session.score ? (
                          <span className="min-w-[38px] h-9 px-2 rounded-lg flex items-center justify-center font-mono font-semibold text-sm bg-[#EFF4FF] text-[#1D4ED8] border border-[#DBEAFE] tabular-nums">
                            {session.score}
                          </span>
                        ) : null}
                        <Link
                          href={`/dashboard/report/${session.id}`}
                          className="min-h-[40px] px-3 rounded-lg border border-[#E6E4DF] inline-flex items-center gap-1 text-[#1D4ED8] font-semibold text-xs hover:bg-[#FAF9F7]"
                        >
                          Laporan
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
