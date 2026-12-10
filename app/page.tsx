'use client';

import Link from 'next/link';
import {
  ArrowRight,
  Mic,
  Brain,
  FileText,
  BarChart3,
  Clock,
  ShieldCheck,
  GraduationCap,
  Briefcase,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export default function Home() {
  const { user, userData, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && user) {
      if (userData?.accountStatus === 'pending') {
        router.replace('/pending');
      } else if (userData?.role === 'lecturer') {
        router.replace('/lecturer');
      } else {
        router.replace('/dashboard');
      }
    }
  }, [user, userData, loading, router]);

  if (loading || user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF9F7]">
        <div className="w-8 h-8 border-2 border-[#1D4ED8] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen bg-[#FAF9F7] text-[#111318]">
      {/* Hero Section */}
      <section className="border-b border-[#E6E4DF]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-20 lg:py-24">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#EFF4FF] border border-[#DBEAFE] text-[#1D4ED8] text-xs font-semibold mb-6">
                <Mic className="w-3.5 h-3.5" />
                Simulasi Wawancara Suara Real-Time
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-[54px] font-display font-bold tracking-tight text-[#111318] leading-[1.08] mb-5">
                Latih jawaban wawancara secara terukur bersama AI
              </h1>

              <p className="text-base sm:text-lg text-[#5B616E] leading-relaxed max-w-xl mb-8">
                Intervox membantu kandidat berlatih wawancara kerja dengan audio dua arah, batas durasi sesi yang jelas, evaluasi metode STAR, dan validasi langsung oleh dosen pembimbing.
              </p>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mb-10">
                <Link
                  href="/auth"
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 bg-[#1D4ED8] text-white font-semibold rounded-xl hover:bg-[#1E40AF] transition-colors text-sm sm:text-base"
                >
                  Mulai Latihan Sekarang
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/auth"
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 bg-white border border-[#E6E4DF] text-[#111318] font-semibold rounded-xl hover:bg-[#F3F2EE] transition-colors text-sm sm:text-base"
                >
                  <Clock className="w-4 h-4 text-[#5B616E]" />
                  Coba Mode Tes 2 Menit
                </Link>
              </div>

              <div className="grid grid-cols-3 gap-4 pt-6 border-t border-[#E6E4DF] max-w-lg">
                <div>
                  <p className="text-xs font-medium text-[#5B616E]">Mode Durasi</p>
                  <p className="text-lg sm:text-xl font-display font-bold text-[#111318] tabular-nums mt-0.5">
                    2 - 15 Menit
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-[#5B616E]">Rubrik Skor</p>
                  <p className="text-lg sm:text-xl font-display font-bold text-[#111318] tabular-nums mt-0.5">
                    5 Dimensi
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-[#5B616E]">Metode</p>
                  <p className="text-lg sm:text-xl font-display font-bold text-[#111318] mt-0.5">
                    STAR + Ekspresi
                  </p>
                </div>
              </div>
            </div>

            {/* Studio Preview Card */}
            <div className="lg:col-span-5">
              <div className="bg-[#0B0E14] text-[#F1F3F5] rounded-2xl border border-[#222938] p-5 sm:p-6 shadow-sm">
                <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#222938]">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#9BA3B4]">Pratinjau Studio</p>
                    <p className="text-sm font-semibold text-white truncate">Software Engineer • Standar</p>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className="px-2.5 py-1 rounded-md bg-[#131822] border border-[#222938] font-mono text-xs font-semibold text-white tabular-nums">
                      01:42
                    </span>
                    <span className="px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-medium">
                      Aktif
                    </span>
                  </div>
                </div>

                <div className="my-5 p-4 rounded-xl bg-[#131822] border border-[#222938]">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="text-xs font-semibold text-[#93C5FD] whitespace-nowrap">
                      AI • Pertanyaan 2/5
                    </span>
                    <span className="text-[11px] text-[#9BA3B4] whitespace-nowrap">
                      Mic Terkunci Saat AI Bicara
                    </span>
                  </div>
                  <p className="text-sm text-[#E2E8F0] leading-relaxed mb-4">
                    Ceritakan satu masalah teknis paling sulit yang pernah Anda selesaikan di proyek kuliah atau kerja, dan bagaimana Anda mengukur hasilnya.
                  </p>
                  <div className="flex items-end gap-1 h-6" aria-hidden="true">
                    {[28, 60, 44, 82, 52, 90, 38, 70, 56, 40, 74, 48, 32, 62, 40].map((h, idx) => (
                      <span
                        key={idx}
                        className="flex-1 rounded-sm bg-[#3B82F6]/70"
                        style={{ height: `${h}%` }}
                      />
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-[#9BA3B4]">
                    <span>Ringkasan Rubrik Otomatis</span>
                    <span className="font-mono text-[#E2E8F0] tabular-nums">Evaluasi Langsung</span>
                  </div>
                  {[
                    { label: 'Komunikasi & Struktur STAR', val: 84 },
                    { label: 'Kedalaman Teknis', val: 80 },
                    { label: 'Ekspresi & Fokus Kamera', val: 88 },
                  ].map((row) => (
                    <div key={row.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#CBD5E1]">{row.label}</span>
                        <span className="font-mono text-white tabular-nums">{row.val}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#1C2331] overflow-hidden">
                        <div className="h-full bg-[#3B82F6] rounded-full" style={{ width: `${row.val}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Workflow Section */}
      <section className="py-16 sm:py-20 bg-white border-b border-[#E6E4DF]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="max-w-xl mb-10 sm:mb-12">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#1D4ED8] mb-2">
              Alur Penggunaan
            </p>
            <h2 className="text-2xl sm:text-3xl font-display font-bold text-[#111318]">
              Tiga langkah dari persiapan ke laporan tervalidasi
            </h2>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {[
              {
                step: '01',
                title: 'Atur Posisi, CV & Durasi',
                desc: 'Pilih target posisi, unggah CV jika diperlukan, dan tentukan batas waktu wawancara mulai dari mode demo 2 menit hingga simulasi penuh 15 menit.',
              },
              {
                step: '02',
                title: 'Jawab di Studio Suara Terkendali',
                desc: 'Izinkan mikrofon dan kamera. AI mengatur giliran bicara tanpa bocor suara serta memandu jumlah pertanyaan sesuai sisa waktu.',
              },
              {
                step: '03',
                title: 'Terima Analisis STAR & Validasi Dosen',
                desc: 'Setiap sesi menghasilkan skor komunikasi, teknis, pemecahan masalah, kecocokan budaya, ekspresi wajah, serta catatan validasi pakar.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="p-6 rounded-2xl bg-[#FAF9F7] border border-[#E6E4DF] flex flex-col justify-between"
              >
                <div>
                  <span className="inline-block font-mono text-xs font-semibold text-[#1D4ED8] bg-[#EFF4FF] border border-[#DBEAFE] px-2.5 py-1 rounded-md mb-4">
                    LANGKAH {item.step}
                  </span>
                  <h3 className="text-lg font-display font-bold text-[#111318] mb-2">{item.title}</h3>
                  <p className="text-sm text-[#5B616E] leading-relaxed">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Capabilities Section */}
      <section className="py-16 sm:py-20 border-b border-[#E6E4DF]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10 sm:mb-12">
            <div className="max-w-xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#1D4ED8] mb-2">
                Kapabilitas Inti
              </p>
              <h2 className="text-2xl sm:text-3xl font-display font-bold text-[#111318]">
                Dirancang untuk akurasi transkrip dan kejernihan evaluasi
              </h2>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-6">
            {[
              {
                icon: Mic,
                title: 'Audio Dua Arah Anti-Gema',
                description:
                  'Pemrosesan mikrofon 16kHz mengunci input saat AI berbicara sehingga suara interviewer tidak masuk kembali sebagai jawaban kandidat.',
              },
              {
                icon: Clock,
                title: 'Manajemen Waktu & Jumlah Pertanyaan',
                description:
                  'Timer mundur langsung di layar studio memastikan AI tahu kapan harus menggali jawaban, merangkum, dan menutup sesi tepat waktu.',
              },
              {
                icon: FileText,
                title: 'Konteks CV & Bank Soal Terstruktur',
                description:
                  'Pewawancara menyesuaikan pertanyaan dengan kategori modul, deskripsi peran, atau dokumen CV PDF yang diunggah saat persiapan.',
              },
              {
                icon: ShieldCheck,
                title: 'Validasi Dosen & Laporan Siap Cetak',
                description:
                  'Dosen pembimbing dapat meninjau perbandingan skor AI dengan nilai manual per dimensi sebelum laporan diterbitkan ke mahasiswa.',
              },
              {
                icon: Brain,
                title: 'Pemetaan Metode STAR Otomatis',
                description:
                  'Jawaban kandidat dipetakan menjadi komponen Situation, Task, Action, dan Result agar bagian yang masih lemah langsung terlihat.',
              },
              {
                icon: BarChart3,
                title: 'Deteksi Ekspresi Non-Verbal',
                description:
                  'Kamera menganalisis ekspresi dominan dan indikator rasa gugup di peramban untuk melengkapi penilaian komunikasi lisan.',
              },
            ].map((feature) => (
              <div
                key={feature.title}
                className="p-6 bg-white rounded-2xl border border-[#E6E4DF] flex items-start gap-4"
              >
                <div className="w-10 h-10 rounded-xl bg-[#EFF4FF] border border-[#DBEAFE] text-[#1D4ED8] flex items-center justify-center flex-shrink-0">
                  <feature.icon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-display font-bold text-[#111318] mb-1.5">{feature.title}</h3>
                  <p className="text-sm text-[#5B616E] leading-relaxed">{feature.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Audience Section */}
      <section className="py-16 sm:py-20 bg-white border-b border-[#E6E4DF]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="max-w-xl mb-10">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#1D4ED8] mb-2">
              Peran Pengguna
            </p>
            <h2 className="text-2xl sm:text-3xl font-display font-bold text-[#111318]">
              Satu platform untuk latihan kandidat hingga evaluasi akademik
            </h2>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {[
              {
                icon: GraduationCap,
                title: 'Mahasiswa & Lulusan Baru',
                desc: 'Berlatih menyusun jawaban terstruktur menggunakan metode STAR sebelum menghadapi rekrutmen nyata.',
              },
              {
                icon: Briefcase,
                title: 'Dosen Pembimbing & Penguji',
                desc: 'Kelola bank soal, pantau riwayat simulasi mahasiswa, dan beri penilaian banding pada tiap dimensi evaluasi.',
              },
              {
                icon: TrendingUp,
                title: 'Kandidat Berpengalaman',
                desc: 'Uji kesiapan wawancara teknis atau perpindahan karier dengan batas waktu ketat sesuai standar industri.',
              },
            ].map((item) => (
              <div
                key={item.title}
                className="p-6 rounded-2xl bg-[#FAF9F7] border border-[#E6E4DF]"
              >
                <div className="w-10 h-10 rounded-xl bg-white border border-[#E6E4DF] text-[#111318] flex items-center justify-center mb-4">
                  <item.icon className="w-5 h-5" />
                </div>
                <h3 className="text-base font-display font-bold text-[#111318] mb-2">{item.title}</h3>
                <p className="text-sm text-[#5B616E] leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA Band */}
      <section className="py-16 sm:py-20 bg-[#111318] text-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="max-w-xl">
            <h2 className="text-2xl sm:text-3xl font-display font-bold text-white mb-2">
              Siap mencoba simulasi wawancara terstruktur?
            </h2>
            <p className="text-sm sm:text-base text-[#9BA3B4]">
              Masuk dengan akun terdaftar atau buat akun baru untuk mencoba mode tes cepat 2 menit maupun simulasi penuh.
            </p>
          </div>
          <Link
            href="/auth"
            className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-semibold rounded-xl transition-colors text-sm sm:text-base flex-shrink-0 w-full md:w-auto"
          >
            Masuk / Daftar Sekarang
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-8 bg-[#FAF9F7] border-t border-[#E6E4DF]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#5B616E]">
          <span>© {new Date().getFullYear()} Intervox. Platform Simulasi & Evaluasi Wawancara Kerja AI.</span>
          <div className="flex items-center gap-4">
            <Link href="/auth" className="hover:text-[#111318] transition-colors">
              Masuk
            </Link>
            <Link href="/dashboard" className="hover:text-[#111318] transition-colors">
              Dashboard
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
