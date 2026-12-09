'use client';

import { useAuth } from '@/hooks/use-auth';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { XCircle, Loader2, LogOut } from 'lucide-react';

export default function RejectedVerificationPage() {
  const { user, userData, loading, logout } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading) {
      if (!user) {
        router.replace('/');
      } else if (userData?.accountStatus === 'approved') {
        router.replace('/dashboard');
      } else if (userData?.accountStatus === 'pending') {
        router.replace('/pending');
      }
    }
  }, [user, userData, loading, router]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
      </div>
    );
  }

  if (!user || userData?.accountStatus !== 'rejected') return null;

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-4">
      <div className="bg-white max-w-md w-full rounded-2xl shadow-sm border border-slate-200 p-8 text-center">
        <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-6">
          <XCircle className="w-8 h-8 text-red-600" />
        </div>

        <h1 className="text-2xl font-bold text-slate-900 mb-2">Pendaftaran Akun Ditolak</h1>

        <p className="text-slate-600 mb-6 leading-relaxed">
          Maaf, <strong>{userData.fullName || user.email}</strong>. Pengajuan akses akun Anda di Intervox belum disetujui oleh Administrator.
        </p>

        <div className="bg-slate-50 rounded-xl p-4 mb-8 text-left border border-slate-100 text-sm text-slate-600">
          Silakan hubungi Administrator Program Studi atau Dosen Pembimbing apabila Anda merasa ini merupakan kekeliruan.
        </div>

        <button
          type="button"
          onClick={async () => {
            await logout();
            window.location.href = '/';
          }}
          className="w-full flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 text-white py-3 px-4 rounded-xl font-medium transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Keluar (Logout)
        </button>
      </div>
    </div>
  );
}
