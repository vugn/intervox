export type InterviewModeId = 'demo' | 'short' | 'standard' | 'full';

export interface InterviewDurationPreset {
  id: InterviewModeId;
  label: string;
  shortLabel: string;
  badge: string;
  durationMinutes: number;
  durationSeconds: number;
  targetQuestions: number;
  wrapUpWarningSeconds: number;
  description: string;
}

export const INTERVIEW_DURATION_PRESETS: InterviewDurationPreset[] = [
  {
    id: 'demo',
    label: 'Tes Cepat (Demo)',
    shortLabel: '2 Menit',
    badge: 'Demo Penguji',
    durationMinutes: 2,
    durationSeconds: 120,
    targetQuestions: 2,
    wrapUpWarningSeconds: 30,
    description:
      'Simulasi singkat 2 pertanyaan untuk uji coba cepat, preview alur wawancara, atau demo ke dosen penguji.',
  },
  {
    id: 'short',
    label: 'Latihan Singkat',
    shortLabel: '5 Menit',
    badge: 'Kilat',
    durationMinutes: 5,
    durationSeconds: 300,
    targetQuestions: 3,
    wrapUpWarningSeconds: 45,
    description:
      'Sesi terarah 3 pertanyaan inti dengan evaluasi lengkap tanpa memakan banyak waktu.',
  },
  {
    id: 'standard',
    label: 'Standar Akademik',
    shortLabel: '10 Menit',
    badge: 'Rekomendasi',
    durationMinutes: 10,
    durationSeconds: 600,
    targetQuestions: 5,
    wrapUpWarningSeconds: 60,
    description:
      'Durasi seimbang 5 pertanyaan mendalam mencakup pembukaan, inti teknis/behavioral, dan penutup.',
  },
  {
    id: 'full',
    label: 'Simulasi Penuh',
    shortLabel: '15 Menit',
    badge: 'Lengkap',
    durationMinutes: 15,
    durationSeconds: 900,
    targetQuestions: 7,
    wrapUpWarningSeconds: 90,
    description:
      'Latihan komprehensif 7 pertanyaan untuk menguji ketahanan argumen, metode STAR, dan konsistensi.',
  },
];

export function getInterviewPreset(mode?: string | null): InterviewDurationPreset {
  const found = INTERVIEW_DURATION_PRESETS.find((preset) => preset.id === mode);
  return found || INTERVIEW_DURATION_PRESETS.find((preset) => preset.id === 'standard')!;
}

export const CLOSING_SESSION_PATTERN =
  /(sesi wawancara (ini )?(telah |sudah )?(berakhir|selesai)|wawancara (kita |ini )?(telah |sudah )?(berakhir|selesai)|klik tombol akhiri sesi|silakan akhiri sesi|interview (session )?(is now |has )?(complete|completed|concluded|over|ended)|concludes (our|this) interview|click (the )?end session)/i;

export function isClosingInterviewMessage(text: string): boolean {
  if (!text || typeof text !== 'string') return false;
  return CLOSING_SESSION_PATTERN.test(text);
}
