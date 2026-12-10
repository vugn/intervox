'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { listAllSessions, listAllUsers } from '@/lib/data-service';
import Link from 'next/link';
import {
  Users,
  FileText,
  BarChart2,
  ChevronRight,
  FileSpreadsheet,
  Search,
  ChevronLeft,
  ShieldCheck,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';

type FilterMode = 'all' | 'pending' | 'active';

export default function LecturerDashboard() {
  const { user, userData, loading: authLoading } = useAuth();
  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [currentPage, setCurrentPage] = useState(1);

  const fetchData = useCallback(async () => {
    if (authLoading) return;
    if (!user || userData?.role !== 'lecturer') {
      setLoading(false);
      return;
    }

    setLoading(true);
    setFetchError('');
    try {
      const [allSessions, allUsers] = await Promise.all([listAllSessions(), listAllUsers()]);

      const studentMap = new Map<string, any>();
      const studentUsers = (allUsers as any[]).filter((u) => u.role === 'student');

      studentUsers.forEach((student) => {
        studentMap.set(student.id, {
          ...student,
          sessions: [],
          totalSessions: 0,
          averageScore: 0,
          pendingVerifications: 0,
          latestPendingSessionId: null as string | null,
        });
      });

      (allSessions as any[]).forEach((session) => {
        if (studentMap.has(session.userId)) {
          const studentData = studentMap.get(session.userId);
          studentData.sessions.push(session);
          studentData.totalSessions++;
          if (session.status === 'pending-verification') {
            studentData.pendingVerifications++;
            if (!studentData.latestPendingSessionId) {
              studentData.latestPendingSessionId = session.id;
            }
          }
        }
      });

      const studentList = Array.from(studentMap.values())
        .map((student) => {
          const sessionsWithScore = student.sessions.filter(
            (s: any) => typeof s.score === 'number' && s.score > 0,
          );
          if (sessionsWithScore.length > 0) {
            student.averageScore = Math.round(
              sessionsWithScore.reduce((acc: number, s: any) => acc + (s.score || 0), 0) /
                sessionsWithScore.length,
            );
          }
          return student;
        })
        .sort(
          (a, b) =>
            b.pendingVerifications - a.pendingVerifications || b.totalSessions - a.totalSessions,
        );

      setStudents(studentList);
    } catch (error: any) {
      console.error('Error fetching lecturer data:', error);
      setFetchError(error?.message || 'Gagal memuat daftar mahasiswa dan sesi bimbingan.');
    } finally {
      setLoading(false);
    }
  }, [user, userData, authLoading]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  if (authLoading || loading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 min-h-[60vh]">
        <div className="w-8 h-8 border-2 border-[#E6E4DF] border-t-[#1D4ED8] rounded-full animate-spin" />
        <p className="mt-3 text-sm text-[#5B616E]">Memuat data mahasiswa...</p>
      </div>
    );
  }

  if (!user || userData?.role !== 'lecturer') {
    return (
      <div className="flex-1 flex items-center justify-center p-4">
        <div className="bg-white p-8 rounded-2xl border border-[#E6E4DF] text-center max-w-md w-full">
          <h2 className="text-xl font-display font-bold text-[#111318] mb-2">Akses Ditolak</h2>
          <p className="text-sm text-[#5B616E] mb-6">
            Halaman ini khusus untuk Dosen Pembimbing.
          </p>
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center min-h-[44px] bg-[#1D4ED8] text-white px-6 rounded-xl text-sm font-semibold hover:bg-[#1E40AF] transition-colors"
          >
            Ke Dashboard Utama
          </Link>
        </div>
      </div>
    );
  }

  const activeStudents = students.filter((s) => s.totalSessions > 0);
  const totalSimulations = students.reduce((acc, s) => acc + s.totalSessions, 0);
  const totalPendingStudents = students.filter((s) => s.pendingVerifications > 0).length;
  const totalPendingSessions = students.reduce((acc, s) => acc + s.pendingVerifications, 0);

  const filteredStudents = students.filter((s) => {
    const q = search.toLowerCase();
    const matchesSearch =
      (s.fullName || '').toLowerCase().includes(q) ||
      (s.email || '').toLowerCase().includes(q);
    if (!matchesSearch) return false;
    if (filterMode === 'pending') return s.pendingVerifications > 0;
    if (filterMode === 'active') return s.totalSessions > 0;
    return true;
  });

  const itemsPerPage = 10;
  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / itemsPerPage));
  const paginatedStudents = filteredStudents.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage,
  );

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 w-full">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#1D4ED8] mb-1">
            Panel Dosen Pembimbing
          </p>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-[#111318] tracking-tight">
            Evaluasi & Validasi Mahasiswa
          </h1>
          <p className="text-sm text-[#5B616E] mt-1">
            Pantau simulasi wawancara, kelola bank soal, dan validasi hasil evaluasi pakar.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5 w-full md:w-auto">
          <Link
            href="/lecturer/questions"
            className="flex-1 md:flex-initial inline-flex items-center justify-center gap-2 min-h-[44px] bg-[#1D4ED8] text-white px-4 rounded-xl text-sm font-semibold hover:bg-[#1E40AF] transition-colors"
          >
            <FileText className="w-4 h-4" /> Kelola Bank Soal
          </Link>
          <Link
            href="/reports"
            className="flex-1 md:flex-initial inline-flex items-center justify-center gap-2 min-h-[44px] bg-white border border-[#E6E4DF] text-[#111318] px-4 rounded-xl text-sm font-semibold hover:bg-[#F3F2EE] transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#5B616E]" /> Laporan Dosen
          </Link>
        </div>
      </div>

      {fetchError && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-5 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-red-900">Gagal memuat data dosen</h2>
              <p className="text-xs text-red-700 mt-0.5">{fetchError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void fetchData()}
            className="min-h-[40px] px-4 rounded-xl bg-white border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-100 transition-colors inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Muat Ulang
          </button>
        </div>
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <div className="bg-white p-5 rounded-2xl border border-[#E6E4DF] flex items-center gap-4">
          <div className="w-10 h-10 rounded-xl bg-[#EFF4FF] border border-[#DBEAFE] flex items-center justify-center text-[#1D4ED8] flex-shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-[#5B616E]">Total Mahasiswa</p>
            <p className="text-2xl font-display font-bold text-[#111318] tabular-nums mt-0.5">
              {students.length}
            </p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#E6E4DF] flex items-center gap-4">
          <div className="w-10 h-10 rounded-xl bg-[#F3F2EE] border border-[#E6E4DF] flex items-center justify-center text-[#111318] flex-shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-[#5B616E]">Total Simulasi</p>
            <p className="text-2xl font-display font-bold text-[#111318] tabular-nums mt-0.5">
              {totalSimulations}
            </p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#E6E4DF] flex items-center gap-4">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 flex-shrink-0">
            <BarChart2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-[#5B616E]">Rata-rata Kelas</p>
            <p className="text-2xl font-display font-bold text-[#111318] tabular-nums mt-0.5">
              {activeStudents.length > 0
                ? Math.round(
                    activeStudents.reduce((acc, s) => acc + s.averageScore, 0) /
                      activeStudents.length,
                  )
                : '-'}
            </p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#E6E4DF] flex items-center gap-4">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 flex-shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-[#5B616E]">Sesi Perlu Validasi</p>
            <p className="text-2xl font-display font-bold text-[#111318] tabular-nums mt-0.5">
              {totalPendingSessions}
            </p>
          </div>
        </div>
      </div>

      {/* Students Directory */}
      <div className="bg-white rounded-2xl border border-[#E6E4DF] overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-[#E6E4DF] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setFilterMode('all');
                setCurrentPage(1);
              }}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold border transition-colors ${
                filterMode === 'all'
                  ? 'bg-[#111318] text-white border-[#111318]'
                  : 'bg-[#FAF9F7] text-[#5B616E] border-[#E6E4DF] hover:text-[#111318]'
              }`}
            >
              Semua ({students.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setFilterMode('pending');
                setCurrentPage(1);
              }}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold border transition-colors ${
                filterMode === 'pending'
                  ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                  : 'bg-[#FAF9F7] text-[#5B616E] border-[#E6E4DF] hover:text-[#111318]'
              }`}
            >
              Perlu Validasi ({totalPendingStudents})
            </button>
            <button
              type="button"
              onClick={() => {
                setFilterMode('active');
                setCurrentPage(1);
              }}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold border transition-colors ${
                filterMode === 'active'
                  ? 'bg-[#111318] text-white border-[#111318]'
                  : 'bg-[#FAF9F7] text-[#5B616E] border-[#E6E4DF] hover:text-[#111318]'
              }`}
            >
              Sudah Berlatih ({activeStudents.length})
            </button>
          </div>

          <div className="relative lg:max-w-xs w-full">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#848B98]" />
            <input
              type="text"
              placeholder="Cari nama atau email mahasiswa..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full min-h-[40px] pl-10 pr-4 bg-[#FAF9F7] border border-[#E6E4DF] rounded-xl text-sm text-[#111318] placeholder:text-[#848B98] focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#FAF9F7] text-[#5B616E] text-xs uppercase tracking-wider border-b border-[#E6E4DF]">
                <th className="px-6 py-3.5 font-semibold">Mahasiswa</th>
                <th className="px-6 py-3.5 font-semibold text-center">Total Sesi</th>
                <th className="px-6 py-3.5 font-semibold text-center">Rata-rata Skor</th>
                <th className="px-6 py-3.5 font-semibold text-center">Perlu Validasi</th>
                <th className="px-6 py-3.5 font-semibold">Sesi Terakhir</th>
                <th className="px-6 py-3.5 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E4DF]">
              {paginatedStudents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-sm text-[#5B616E]">
                    Tidak ada mahasiswa yang sesuai dengan pencarian atau filter ini.
                  </td>
                </tr>
              ) : (
                paginatedStudents.map((student) => (
                  <tr key={student.id} className="hover:bg-[#FAF9F7] transition-colors">
                    <td className="px-6 py-4">
                      <div className="font-semibold text-sm text-[#111318]">{student.fullName}</div>
                      <div className="text-xs text-[#5B616E] mt-0.5">{student.email}</div>
                    </td>
                    <td className="px-6 py-4 text-center">
                      <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-md text-xs font-medium bg-[#F3F2EE] text-[#111318] tabular-nums">
                        {student.totalSessions} sesi
                      </span>
                    </td>
                    <td className="px-6 py-4 text-center">
                      {student.totalSessions > 0 && student.averageScore > 0 ? (
                        <span className="inline-flex items-center justify-center min-w-[38px] h-8 px-2 rounded-lg font-mono font-semibold text-sm bg-[#EFF4FF] text-[#1D4ED8] border border-[#DBEAFE] tabular-nums">
                          {student.averageScore}
                        </span>
                      ) : (
                        <span className="text-[#848B98] text-xs">-</span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-center">
                      {student.pendingVerifications > 0 ? (
                        <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 tabular-nums">
                          {student.pendingVerifications} sesi
                        </span>
                      ) : (
                        <span className="text-[#848B98] text-xs">-</span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-[#5B616E] text-sm tabular-nums">
                      {student.totalSessions > 0
                        ? new Date(student.sessions[0].createdAt).toLocaleDateString('id-ID')
                        : '-'}
                    </td>
                    <td className="px-6 py-4 text-right">
                      {student.totalSessions > 0 ? (
                        <div className="inline-flex items-center justify-end gap-3">
                          {student.latestPendingSessionId && (
                            <Link
                              href={`/dashboard/report/${student.latestPendingSessionId}`}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 px-2.5 py-1.5 rounded-lg transition-colors"
                            >
                              Validasi Sesi
                            </Link>
                          )}
                          <Link
                            href={`/reports/score-evaluation?user=${student.id}`}
                            className="inline-flex items-center gap-1 text-[#1D4ED8] font-semibold hover:text-[#1E40AF] text-sm transition-colors"
                          >
                            Lihat <ChevronRight className="w-4 h-4" />
                          </Link>
                        </div>
                      ) : (
                        <span className="text-[#848B98] text-xs">Belum ada data</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-[#E6E4DF]">
          {paginatedStudents.length === 0 ? (
            <div className="p-6 text-center text-sm text-[#5B616E]">
              Tidak ada mahasiswa yang ditemukan.
            </div>
          ) : (
            paginatedStudents.map((student) => (
              <div key={student.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-[#111318] truncate">
                      {student.fullName}
                    </p>
                    <p className="text-xs text-[#5B616E] truncate">{student.email}</p>
                  </div>
                  {student.averageScore > 0 && (
                    <span className="min-w-[38px] h-8 px-2 rounded-lg font-mono font-semibold text-xs bg-[#EFF4FF] text-[#1D4ED8] border border-[#DBEAFE] flex items-center justify-center tabular-nums flex-shrink-0">
                      {student.averageScore}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2 py-1 rounded-md bg-[#F3F2EE] text-[#111318] font-medium tabular-nums">
                    {student.totalSessions} sesi
                  </span>
                  {student.pendingVerifications > 0 && (
                    <span className="px-2 py-1 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-semibold tabular-nums">
                      {student.pendingVerifications} perlu validasi
                    </span>
                  )}
                </div>

                {student.totalSessions > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {student.latestPendingSessionId && (
                      <Link
                        href={`/dashboard/report/${student.latestPendingSessionId}`}
                        className="flex-1 min-h-[40px] px-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold inline-flex items-center justify-center"
                      >
                        Validasi Sesi
                      </Link>
                    )}
                    <Link
                      href={`/reports/score-evaluation?user=${student.id}`}
                      className="flex-1 min-h-[40px] px-3 rounded-xl border border-[#E6E4DF] text-[#1D4ED8] text-xs font-semibold inline-flex items-center justify-center gap-1"
                    >
                      Lihat Progres
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Pagination */}
        <div className="p-4 border-t border-[#E6E4DF] bg-[#FAF9F7] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm text-[#5B616E]">
          <div className="tabular-nums">
            Menampilkan{' '}
            <span className="font-semibold text-[#111318]">
              {filteredStudents.length === 0 ? 0 : (currentPage - 1) * itemsPerPage + 1}
            </span>{' '}
            -{' '}
            <span className="font-semibold text-[#111318]">
              {Math.min(currentPage * itemsPerPage, filteredStudents.length)}
            </span>{' '}
            dari <span className="font-semibold text-[#111318]">{filteredStudents.length}</span>{' '}
            mahasiswa
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center border border-[#E6E4DF] rounded-xl bg-white hover:bg-[#F3F2EE] disabled:opacity-40 transition-colors"
              aria-label="Halaman sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 py-1.5 font-mono font-medium bg-white border border-[#E6E4DF] text-[#111318] rounded-lg tabular-nums">
              {currentPage} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center border border-[#E6E4DF] rounded-xl bg-white hover:bg-[#F3F2EE] disabled:opacity-40 transition-colors"
              aria-label="Halaman berikutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
