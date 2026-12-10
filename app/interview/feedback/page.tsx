'use client';

import { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/hooks/use-auth';
import { saveUserFeedback, updateSession } from '@/lib/data-service';
import { Star, ThumbsUp, Loader2, ArrowRight, MessageSquare, Clock } from 'lucide-react';

function StarRating({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  label: string;
}) {
  return (
    <div>
      <label className="block text-sm font-medium text-[#111318] mb-2">{label}</label>
      <div className="flex gap-1.5">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            onClick={() => onChange(star)}
            aria-label={`Nilai ${star} dari 5`}
            className={`min-w-[40px] min-h-[40px] rounded-lg border transition-colors flex items-center justify-center ${
              star <= value
                ? 'text-amber-500 bg-amber-50 border-amber-200'
                : 'text-[#848B98] bg-[#FAF9F7] border-[#E6E4DF] hover:text-amber-500'
            }`}
          >
            <Star className={`w-4 h-4 ${star <= value ? 'fill-current' : ''}`} />
          </button>
        ))}
      </div>
      {value > 0 && (
        <p className="text-xs text-[#5B616E] mt-1.5">
          {value === 1
            ? 'Sangat Buruk'
            : value === 2
              ? 'Buruk'
              : value === 3
                ? 'Cukup'
                : value === 4
                  ? 'Baik'
                  : 'Sangat Baik'}
        </p>
      )}
    </div>
  );
}

function FeedbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();

  const sessionId = searchParams.get('sessionId');
  const role = searchParams.get('role') || 'Posisi';
  const endedByTimeout = searchParams.get('ended') === 'timeout';

  const [formData, setFormData] = useState({
    selfScore: 0,
    confidenceLevel: '',
    difficultyRating: 0,
    whatWentWell: '',
    whatToImprove: '',
    platformRating: 0,
    platformFeedback: '',
    wouldUseAgain: '',
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [ratingError, setRatingError] = useState('');

  const nextReportUrl = sessionId
    ? `/dashboard/report/${sessionId}?autoAnalyze=1`
    : '/dashboard';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRatingError('');
    if (formData.platformRating < 1) {
      setRatingError('Mohon berikan rating platform (1–5 bintang) sebelum melanjutkan.');
      return;
    }
    setIsSubmitting(true);

    if (sessionId && user) {
      try {
        const selfAssessmentPayload = {
          selfScore: formData.selfScore,
          confidenceLevel: formData.confidenceLevel,
          difficultyRating: formData.difficultyRating,
          whatWentWell: formData.whatWentWell,
          whatToImprove: formData.whatToImprove,
          platformRating: formData.platformRating,
          platformFeedback: formData.platformFeedback,
          wouldUseAgain: formData.wouldUseAgain,
          submittedAt: new Date().toISOString(),
        };

        await updateSession(sessionId, {
          selfAssessment: selfAssessmentPayload,
        });

        await saveUserFeedback({
          userId: user.id,
          sessionId,
          rating: formData.platformRating,
          comments: formData.platformFeedback || formData.whatToImprove || '',
        });
      } catch (err) {
        console.error('Error saving feedback:', err);
      }
    }

    router.push(nextReportUrl);
  };

  const inputClass =
    'w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#E6E4DF] bg-white focus:border-[#1D4ED8] focus:outline-none transition-colors text-sm text-[#111318] placeholder:text-[#848B98]';

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-12 w-full">
      <div className="mb-8">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold mb-4">
          {endedByTimeout ? <Clock className="w-3.5 h-3.5" /> : <ThumbsUp className="w-3.5 h-3.5" />}
          {endedByTimeout ? 'Batas Waktu Selesai' : 'Sesi Tersimpan'}
        </div>
        <h1 className="text-2xl sm:text-3xl font-display font-bold text-[#111318] tracking-tight mb-2">
          Sesi Wawancara Selesai
        </h1>
        <p className="text-sm sm:text-base text-[#5B616E] leading-relaxed">
          Anda telah menyelesaikan simulasi wawancara untuk posisi{' '}
          <strong className="text-[#111318]">{role}</strong>. Lengkapi refleksi singkat di bawah ini sebelum melihat analisis AI.
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-[#E6E4DF] overflow-hidden">
        <form onSubmit={handleSubmit} className="p-5 sm:p-8 space-y-7">
          {/* Self Performance */}
          <section>
            <h2 className="text-xs font-semibold text-[#5B616E] uppercase tracking-wider mb-5 flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#1D4ED8]" /> Penilaian Diri Sendiri
            </h2>
            <div className="space-y-5">
              <StarRating
                value={formData.selfScore}
                onChange={(v) => setFormData({ ...formData, selfScore: v })}
                label="Seberapa baik Anda menjawab pertanyaan tadi? *"
              />
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-[#111318]">
                  Tingkat kepercayaan diri selama wawancara <span className="text-red-600">*</span>
                </label>
                <select
                  required
                  value={formData.confidenceLevel}
                  onChange={(e) => setFormData({ ...formData, confidenceLevel: e.target.value })}
                  className={inputClass}
                >
                  <option value="">Pilih tingkat kepercayaan diri</option>
                  <option value="Sangat Gugup">Sangat Gugup</option>
                  <option value="Agak Gugup">Agak Gugup</option>
                  <option value="Cukup Percaya Diri">Cukup Percaya Diri</option>
                  <option value="Percaya Diri">Percaya Diri</option>
                  <option value="Sangat Percaya Diri">Sangat Percaya Diri</option>
                </select>
              </div>
              <StarRating
                value={formData.difficultyRating}
                onChange={(v) => setFormData({ ...formData, difficultyRating: v })}
                label="Seberapa menantang pertanyaan yang diajukan?"
              />
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-[#111318]">
                  Hal yang dirasa sudah berjalan baik
                </label>
                <textarea
                  value={formData.whatWentWell}
                  onChange={(e) => setFormData({ ...formData, whatWentWell: e.target.value })}
                  rows={3}
                  className={`${inputClass} resize-none`}
                  placeholder="misal: Struktur jawaban untuk pengalaman proyek sudah runtut..."
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-[#111318]">
                  Hal yang masih perlu ditingkatkan
                </label>
                <textarea
                  value={formData.whatToImprove}
                  onChange={(e) => setFormData({ ...formData, whatToImprove: e.target.value })}
                  rows={3}
                  className={`${inputClass} resize-none`}
                  placeholder="misal: Perlu memperjelas angka capaian pada bagian Result..."
                />
              </div>
            </div>
          </section>

          <hr className="border-[#E6E4DF]" />

          {/* Platform Feedback */}
          <section>
            <h2 className="text-xs font-semibold text-[#5B616E] uppercase tracking-wider mb-5">
              Evaluasi Pengalaman Studio Intervox
            </h2>
            <div className="space-y-5">
              <StarRating
                value={formData.platformRating}
                onChange={(v) => setFormData({ ...formData, platformRating: v })}
                label="Seberapa puas Anda dengan sesi simulasi tadi? *"
              />
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-[#111318]">
                  Apakah Anda akan berlatih lagi dengan Intervox?
                </label>
                <div className="flex gap-2.5 flex-wrap">
                  {['Ya, pasti!', 'Mungkin', 'Tidak'].map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setFormData({ ...formData, wouldUseAgain: opt })}
                      className={`min-h-[40px] px-4 rounded-xl text-sm font-medium border transition-colors ${
                        formData.wouldUseAgain === opt
                          ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                          : 'bg-[#FAF9F7] text-[#111318] border-[#E6E4DF] hover:border-[#D0CEC7]'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-[#111318]">
                  Saran atau masukan (opsional)
                </label>
                <textarea
                  value={formData.platformFeedback}
                  onChange={(e) => setFormData({ ...formData, platformFeedback: e.target.value })}
                  rows={3}
                  className={`${inputClass} resize-none`}
                  placeholder="Masukan terkait kualitas suara, kecepatan AI, atau fitur lain..."
                />
              </div>
            </div>
          </section>

          {ratingError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
              {ratingError}
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="submit"
              disabled={
                isSubmitting ||
                formData.selfScore === 0 ||
                !formData.confidenceLevel ||
                formData.platformRating === 0
              }
              className="w-full min-h-[48px] bg-[#1D4ED8] text-white px-5 rounded-xl font-semibold text-sm hover:bg-[#1E40AF] transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ArrowRight className="w-4 h-4" />
              )}
              {isSubmitting ? 'Menyimpan...' : 'Simpan & Buka Laporan Analisis'}
            </button>

            <button
              type="button"
              onClick={() => router.push(nextReportUrl)}
              className="w-full min-h-[42px] text-sm font-medium text-[#5B616E] hover:text-[#111318] transition-colors"
            >
              Lewati dan langsung proses analisis AI
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function FeedbackPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-screen text-sm text-[#5B616E]">
          Memuat...
        </div>
      }
    >
      <FeedbackContent />
    </Suspense>
  );
}
